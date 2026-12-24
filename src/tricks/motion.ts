import * as THREE from "three";
import type { BoneKey } from "../character/Character";
import {
  WRIST,
  applyRotations,
  centreOfMass,
  contactPositions,
  makeSkeleton,
  type Body,
  type Rotations,
  type Skeleton,
} from "./body";
import { conserve, pace } from "./spin";

/* Turns the authored poses of a trick into motion that obeys gravity.
 *
 * rig.ts samples the semantic channels and keeps the feet on the floor, but a
 * pose alone does not say how a body loads, leaves the floor and gives way when
 * it lands. This pass adds that, without changing what the trick does:
 *
 *   0. In the air the angular momentum is constant (see spin.ts).
 *   1. In the air the centre of mass follows a parabola under real gravity. The
 *      hips move around it, so tucking or kicking shifts the hips, not the mass.
 *   2. On the floor the centre of mass reaches the takeoff speed gradually and
 *      loses the landing speed gradually: the legs load before a jump and absorb
 *      the landing, and the trunk folds with them.
 *   3. Feet that carry weight lie flat, roll off over the toes, and stay where
 *      they are while the hips move (two-bone inverse kinematics). Planted hands
 *      lie flat too, with the wrist bent.
 *   4. The clip ends with a short recovery to an upright stance.
 */

export type Frame = {
  t: number;
  local: Rotations;
  hips: THREE.Vector3;
  /** Index of the flight this frame is in, -1 on the floor. */
  flight: number;
};
export type Flight = { t0: number; t1: number };
export type Plant = { hand: "handL" | "handR"; t0: number; t1: number };

const G = 9.81;
const DEG = Math.PI / 180;
const AX = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

/** Seconds appended after the action (at least) for standing up out of the landing. */
export const RECOVERY = 0.6;

/** How long the legs take to load before a takeoff and to absorb a landing
 * (seconds), and how far the centre of mass may sink meanwhile (metres). */
const LOAD = { both: 0.36, one: 0.26, depth: 0.27 };
const ABSORB = { both: 0.48, one: 0.38, depth: 0.32 };

/** Seconds a foot takes to swing away from, or in to, a spot on the floor. */
const TRAIL = 0.06;

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const smooth = (a: number, b: number, x: number) => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const smoother = (u: number) => u * u * u * (u * (6 * u - 15) + 10);
const rotX = (deg: number) => new THREE.Quaternion().setFromAxisAngle(AX, deg * DEG);

/** Displacement that starts at 0 with slope 1, peaks at PEAK when s = 0.29 and
 * eases back to 0 (quintic Hermite, its second part drawn out: a body gives way
 * fast and rises slowly). Ends at s = SPAN. */
export const giveWay = (s: number) => {
  const u = s < TURN ? s : TURN + (s - TURN) / SLOW;
  return u >= 1 ? 0 : u * (1 - u) ** 3 * (1 + 3 * u);
};
const TURN = 0.2901;
const SLOW = 1.6;
const SPAN = TURN + (1 - TURN) * SLOW;
const PEAK = 0.194;

type Leg = { up: BoneKey; lo: BoneKey; foot: BoneKey; toe: BoneKey };
const LEGS: Record<"L" | "R", Leg> = {
  L: { up: "leftUpLeg", lo: "leftLeg", foot: "leftFoot", toe: "leftToe" },
  R: { up: "rightUpLeg", lo: "rightLeg", foot: "rightFoot", toe: "rightToe" },
};
type Arm = { shoulder: BoneKey; up: BoneKey; lo: BoneKey; hand: BoneKey; sign: 1 | -1 };
const ARMS: Record<"handL" | "handR", Arm> = {
  handL: { shoulder: "leftShoulder", up: "leftArm", lo: "leftForeArm", hand: "leftHand", sign: 1 },
  handR: { shoulder: "rightShoulder", up: "rightArm", lo: "rightForeArm", hand: "rightHand", sign: -1 },
};

type FootState = { ankle: THREE.Vector3; q: THREE.Quaternion; ball: THREE.Vector3; low: number; flat: number; shift: THREE.Vector3 };
type HandState = { wrist: THREE.Vector3; hold: number; spot: THREE.Vector3 };
type Authored = {
  com: THREE.Vector3;
  L: FootState;
  R: FootState;
  handL: HandState;
  handR: HandState;
};

const worldPos = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
const worldQuat = (o: THREE.Object3D) => new THREE.Quaternion().setFromRotationMatrix(o.matrixWorld);

function place(skel: Skeleton, local: Rotations, hips: THREE.Vector3) {
  skel.hips.position.copy(hips);
  applyRotations(skel, local);
}

/**
 * Two-bone inverse kinematics: turns the upper bone and folds the joint so the
 * end reaches `target`, keeping the joint folding about the axis it already
 * folds about.
 */
function reach(
  skel: Skeleton,
  local: Rotations,
  chain: { up: BoneKey; lo: BoneKey; end: BoneKey },
  target: THREE.Vector3,
  kind: { l1: number; l2: number; along: THREE.Vector3; hinge: THREE.Vector3; maxFold: number },
) {
  const root = worldPos(skel[chain.up]);
  const d = target.clone().sub(root);
  const { l1, l2 } = kind;
  const longest = (l1 + l2) * 0.9995;
  const shortest = Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(kind.maxFold * DEG));
  const dist = d.length();
  const len = clamp(dist, shortest, longest);
  d.divideScalar(dist);
  const fold = Math.acos(clamp((len * len - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1));
  const lead = Math.atan2(l2 * Math.sin(fold), l1 + l2 * Math.cos(fold));
  const hinge = kind.hinge.clone().applyQuaternion(worldQuat(skel[chain.up]));
  hinge.addScaledVector(d, -hinge.dot(d)).normalize();
  const dir = d.clone().applyAxisAngle(hinge, -lead);
  // Basis that carries the bone's own direction and hinge onto the solved ones.
  const from = new THREE.Matrix4().makeBasis(kind.along, kind.hinge, kind.along.clone().cross(kind.hinge));
  const to = new THREE.Matrix4().makeBasis(dir, hinge, dir.clone().cross(hinge));
  const q = new THREE.Quaternion().setFromRotationMatrix(to.multiply(from.transpose()));
  local[chain.up].copy(worldQuat(skel[chain.up].parent!).invert().multiply(q));
  local[chain.lo].setFromAxisAngle(kind.hinge, fold);
}

const legKind = (body: Body) => ({
  l1: body.thigh,
  l2: body.shin,
  along: new THREE.Vector3(0, -1, 0),
  hinge: AX,
  maxFold: 142,
});
const armKind = (body: Body, sign: 1 | -1) => ({
  l1: body.upperArm,
  l2: body.forearm,
  along: new THREE.Vector3(sign, 0, 0),
  hinge: new THREE.Vector3(0, -sign, 0),
  maxFold: 145,
});

/** Puts a foot at a world position and orientation. */
function placeFoot(body: Body, skel: Skeleton, local: Rotations, leg: Leg, ankle: THREE.Vector3, q: THREE.Quaternion) {
  reach(skel, local, { up: leg.up, lo: leg.lo, end: leg.foot }, ankle, legKind(body));
  const shin = worldQuat(skel.hips).multiply(local[leg.up]).multiply(local[leg.lo]);
  local[leg.foot].copy(shin.invert().multiply(q));
}

/** Moves the hips no further from the planted ankles than the legs are long. */
function keepWithinReach(body: Body, hips: THREE.Vector3, q: THREE.Quaternion, held: { leg: Leg; target: THREE.Vector3 }[]) {
  const longest = (body.thigh + body.shin) * 0.998;
  for (let round = 0; round < 6; round++) {
    let moved = 0;
    for (const { leg, target } of held) {
      const joint = new THREE.Vector3(...body.joints[leg.up].offset).applyQuaternion(q).add(hips);
      const d = target.clone().sub(joint);
      const over = d.length() - longest;
      if (over <= 0) continue;
      hips.add(d.setLength(over));
      moved = Math.max(moved, over);
    }
    if (moved < 1e-4) return;
  }
}

/** Orientation of a foot turned the same way but lying flat on the floor. */
function flattened(q: THREE.Quaternion): THREE.Quaternion {
  const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  return new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(f.x, f.z));
}

/** Lowest point of the sole for a foot at this orientation, relative to its ankle. */
function soleBelow(body: Body, side: "L" | "R", q: THREE.Quaternion): number {
  return Math.min(...body.contacts[side].points.map((p) => new THREE.Vector3(...p).applyQuaternion(q).y));
}

function readAuthored(body: Body, skel: Skeleton, f: Frame): Authored {
  place(skel, f.local, f.hips);
  const rel = contactPositions(body, skel);
  const foot = (side: "L" | "R"): FootState => ({
    ankle: worldPos(skel[LEGS[side].foot]),
    q: worldQuat(skel[LEGS[side].foot]),
    ball: new THREE.Vector3(rel[side].xz.x, 0, rel[side].xz.y),
    low: rel[side].y,
    flat: 0,
    shift: new THREE.Vector3(),
  });
  const hand = (side: "handL" | "handR"): HandState => ({
    wrist: worldPos(skel[ARMS[side].hand]),
    hold: 0,
    spot: new THREE.Vector3(),
  });
  return { com: centreOfMass(body, skel), L: foot("L"), R: foot("R"), handL: hand("handL"), handR: hand("handR") };
}

/** Seconds a free foot has to make up for the place it is about to be locked to. */
const REACH_TIME = 0.2;

/** Locks a foot to one spot while it is on the floor from frame i to j: where it
 * leaves from if a flight follows, otherwise where it came down. The way there
 * (or back) is made up while the foot is free. */
function lockFoot(frames: Frame[], feet: FootState[], i: number, j: number) {
  const landed = i > 0 && frames[i - 1].flight >= 0;
  const leaves = j < frames.length - 1 && frames[j + 1].flight >= 0;
  if (landed && leaves) return;
  const spot = feet[leaves ? j : i].ball.clone();
  for (let k = i; k <= j; k++) feet[k].shift.copy(spot).sub(feet[k].ball);
  makeUp(frames, feet, i, j, feet[i].shift.clone(), feet[j].shift.clone());
}

/** Eases a free foot into the shift it has at frame i and out of the one at frame j. */
function makeUp(frames: Frame[], feet: FootState[], i: number, j: number, into: THREE.Vector3, out: THREE.Vector3) {
  for (let k = i - 1; k >= 0 && frames[k].flight < 0 && feet[k].low > 0.02; k--) {
    feet[k].shift.addScaledVector(into, 1 - smooth(0, REACH_TIME, frames[i].t - frames[k].t));
  }
  for (let k = j + 1; k < frames.length && frames[k].flight < 0 && feet[k].low > 0.02; k++) {
    feet[k].shift.addScaledVector(out, 1 - smooth(0, REACH_TIME, frames[k].t - frames[j].t));
  }
}

/** How far apart two feet that carry the upright body together stand (metres). */
const STANCE = 0.34;

type Contact = { side: "L" | "R"; i: number; j: number };

/** Moves feet that stand closer than a natural stance apart, sideways: the one
 * that came down later, or both when they came down together. */
function widenStance(frames: Frame[], auth: Authored[], contacts: Contact[]) {
  const pairs = contacts
    .filter((c) => c.side === "L")
    .flatMap((l) => contacts.filter((c) => c.side === "R").map((r) => ({ l, r, i: Math.max(l.i, r.i), j: Math.min(l.j, r.j) })))
    .filter(({ i, j }) => j > i && frames[j].t - frames[i].t > 0.1)
    .sort((a, b) => a.i - b.i);
  for (const { l, r, i } of pairs) {
    if (UP.clone().applyQuaternion(frames[i].local.hips).y < 0.7) continue;
    const leftward = new THREE.Vector3(1, 0, 0).applyQuaternion(flattened(frames[i].local.hips));
    const at = (side: "L" | "R") => auth[i][side].ball.clone().add(auth[i][side].shift);
    const apart = at("L").sub(at("R"));
    const across = apart.dot(leftward);
    const along2 = apart.lengthSq() - across * across;
    const more = Math.sqrt(Math.max(STANCE * STANCE - along2, 0)) - across;
    if (across < 0 || more <= 0) continue;
    const share = Math.abs(l.i - r.i) < 4 ? 0.5 : l.i > r.i ? 1 : 0;
    for (const [c, by] of [[l, more * share], [r, -more * (1 - share)]] as const) {
      if (by === 0) continue;
      const move = leftward.clone().multiplyScalar(by);
      const feet = auth.map((a) => a[c.side]);
      for (let k = c.i; k <= c.j; k++) feet[k].shift.add(move);
      makeUp(frames, feet, c.i, c.j, move, move);
    }
  }
}

/** Locks planted feet to their spot and says how flat they lie: fully while
 * they carry weight, easing in after they land (ball first) and out before they
 * leave (over the toes), and up on the ball while the body spins on them. */
function plantFeet(frames: Frame[], auth: Authored[]) {
  const last = frames.length - 1;
  const contacts: Contact[] = [];
  for (const side of ["L", "R"] as const) {
    const down = (i: number, limit: number) => frames[i].flight < 0 && auth[i][side].low < limit;
    for (let i = 0; i <= last; i++) {
      if (!down(i, 0.02)) continue;
      let j = i;
      while (j < last && down(j + 1, 0.03)) j++;
      for (let k = i; k <= j; k++) {
        const { t } = frames[k];
        const easeIn = i === 0 ? 1 : smooth(0, 0.09, t - frames[i].t);
        const easeOut = j === last ? 1 : smooth(0, 0.13, frames[j].t - t);
        const a = Math.max(i, k - 3);
        const b = Math.min(j, k + 3);
        const turned = auth[a][side].q.angleTo(auth[b][side].q) / DEG / Math.max(frames[b].t - frames[a].t, 1e-3);
        const tilt = auth[k][side].q.angleTo(flattened(auth[k][side].q)) / DEG;
        const spin = 1 - 0.75 * smooth(150, 700, turned);
        auth[k][side].flat = easeIn * easeOut * spin * (1 - smooth(45, 75, tilt));
      }
      lockFoot(frames, auth.map((a) => a[side]), i, j);
      contacts.push({ side, i, j });
      i = j;
    }
  }
  widenStance(frames, auth, contacts);
}

/** Seconds a hand takes to reach down to the floor and to come off it. */
const HAND_DOWN = 0.12;
const HAND_UP = 0.1;

/** Marks when each hand rests on the floor and where. */
function plantHands(frames: Frame[], auth: Authored[], plants: Plant[]) {
  for (const { hand, t0, t1 } of plants) {
    const middle = frames.findIndex((f) => f.t >= (t0 + t1) / 2);
    const spot = auth[middle][hand].wrist.clone().setY(WRIST);
    frames.forEach(({ t }, i) => {
      const hold = t < t0 ? smooth(t0 - HAND_DOWN, t0, t) : 1 - smooth(t1, t1 + HAND_UP, t);
      const s = auth[i][hand];
      if (hold <= s.hold) return;
      s.hold = hold;
      s.spot.copy(spot);
    });
  }
}

/** Offset of the centre of mass from the authored path, per frame. */
function momentum(frames: Frame[], flights: Flight[], auth: Authored[]): { path: THREE.Vector3[]; sink: number[] } {
  const path = auth.map((a) => a.com.clone());
  const sink = frames.map(() => 0);
  const at = (t: number) => frames.findIndex((f) => Math.abs(f.t - t) < 1e-6);
  const speed = (i: number, j: number) =>
    auth[j].com
      .clone()
      .sub(auth[i].com)
      .divideScalar(Math.max(frames[j].t - frames[i].t, 1e-4));
  const both = (i: number) => Math.abs(auth[i].L.low - auth[i].R.low) < 0.06;
  // An arm gives way far less than a leg.
  const give = (i: number, depth: number) => (auth[i].handL.hold + auth[i].handR.hold > 0.5 ? depth * 0.3 : depth);

  for (const [n, f] of flights.entries()) {
    const i0 = at(f.t0);
    const i1 = at(f.t1);
    const T = f.t1 - f.t0;
    const from = auth[i0].com;
    const mean = auth[i1].com.clone().sub(from).divideScalar(T);
    for (let i = i0; i <= i1; i++) {
      const s = frames[i].t - f.t0;
      path[i].copy(from).addScaledVector(mean, s);
      path[i].y += (G * s * (T - s)) / 2;
    }
    const rise = new THREE.Vector3(0, (G * T) / 2, 0);

    // Before the takeoff: reach the takeoff speed instead of jumping to it.
    const off = mean.clone().add(rise).sub(speed(Math.max(i0 - 2, 0), i0));
    const since = n > 0 ? flights[n - 1].t1 : 0;
    const load = both(i0) ? LOAD.both : LOAD.one;
    const L0 = Math.min(load, (f.t0 - since) / SPAN, give(i0, LOAD.depth) / (PEAK * Math.max(off.y, 0.1)));
    for (let i = i0 - 1; i >= 0 && f.t0 - frames[i].t < L0 * SPAN; i--) {
      const d = L0 * giveWay((f.t0 - frames[i].t) / L0);
      path[i].addScaledVector(off, -d);
      sink[i] += off.y * d;
    }

    // After the landing: lose the landing speed instead of stopping dead.
    const end = Math.min(i1 + 2, frames.length - 1);
    const on = mean.clone().sub(rise).sub(speed(i1, end));
    const until = n + 1 < flights.length ? flights[n + 1].t0 : frames[frames.length - 1].t;
    const absorb = both(i1) ? ABSORB.both : ABSORB.one;
    const L1 = Math.min(absorb, (until - f.t1) / SPAN, give(i1, ABSORB.depth) / (PEAK * Math.max(-on.y, 0.1)));
    for (let i = i1 + 1; i < frames.length && frames[i].t - f.t1 < L1 * SPAN; i++) {
      const d = L1 * giveWay((frames[i].t - f.t1) / L1);
      path[i].addScaledVector(on, d);
      sink[i] -= on.y * d;
    }
  }
  return { path, sink };
}

/** Seconds the body takes to build up its turning before a takeoff and to lose
 * it after a landing, and the furthest it is turned back or carried on (degrees). */
const WIND_UP = 0.22;
const RUN_OUT = 0.3;
const MAX_SWING = 32;

/** Extra turn of the trunk per frame: wound up against the turn before the
 * takeoff and carried on by it after the landing, while the feet stand still. */
function carryTurn(frames: Frame[], flights: Flight[]): (THREE.Quaternion | null)[] {
  const out: (THREE.Quaternion | null)[] = frames.map(() => null);
  const at = (t: number) => frames.findIndex((f) => Math.abs(f.t - t) < 1e-6);
  const speed = (i: number, j: number) => {
    const q = frames[j].local.hips.clone().multiply(frames[i].local.hips.clone().invert());
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    const angle = 2 * Math.acos(clamp(q.w, -1, 1));
    const axis = new THREE.Vector3(q.x, q.y, q.z);
    return axis.setLength(axis.length() < 1e-9 ? 0 : angle / (frames[j].t - frames[i].t));
  };
  const swing = (w: THREE.Vector3, L: number, s: number) => {
    const v = w.clone().multiplyScalar(L * giveWay(s));
    const limit = (MAX_SWING * DEG * giveWay(s)) / PEAK;
    if (v.length() > limit) v.setLength(limit);
    const angle = v.length();
    return new THREE.Quaternion().setFromAxisAngle(angle > 1e-9 ? v.divideScalar(angle) : UP, angle);
  };
  for (const [n, f] of flights.entries()) {
    const i0 = at(f.t0);
    const i1 = at(f.t1);
    const last = frames.length - 1;
    const wind = speed(i0, i0 + 2).sub(speed(Math.max(i0 - 2, 0), i0)).negate();
    const L0 = Math.min(WIND_UP, (f.t0 - (n > 0 ? flights[n - 1].t1 : 0)) / SPAN);
    for (let i = i0 - 1; i >= 0 && f.t0 - frames[i].t < L0 * SPAN; i--) {
      out[i] = swing(wind, L0, (f.t0 - frames[i].t) / L0);
    }
    const carry = speed(i1 - 2, i1).sub(speed(i1, Math.min(i1 + 2, last)));
    const L1 = Math.min(RUN_OUT, ((n + 1 < flights.length ? flights[n + 1].t0 : frames[last].t) - f.t1) / SPAN);
    for (let i = i1 + 1; i <= last && frames[i].t - f.t1 < L1 * SPAN; i++) {
      out[i] = swing(carry, L1, (frames[i].t - f.t1) / L1);
    }
  }
  return out;
}

/** Furthest the pelvis tips away from a kick (degrees), and the share of it the
 * spine takes back so that the head stays up. */
const LEAN = 32;
const SPINE_BACK = 0.35;

/** Seconds over which the lean builds up before a kick and fades after it. */
const LEAN_TIME = 0.11;

/** Tips the body away from a leg kicked up in the air while it is upright: a
 * leg only gets above the hips when the trunk leans back from it. The lean
 * starts from the takeoff on, well before the leg comes up, because nothing can
 * tip a flying body all at once. Returns how much of a kick each frame is. */
function leanAway(air: Frame[]): number[] {
  const t0 = air[0].t;
  const t1 = air[air.length - 1].t;
  const kicks: number[] = [];
  const away = air.map(({ local }) => {
    const upright = smooth(0.45, 0.8, UP.clone().applyQuaternion(local.hips).y);
    let strongest = 0;
    const sum = new THREE.Vector3();
    for (const leg of [LEGS.L, LEGS.R]) {
      const thigh = new THREE.Vector3(0, -1, 0).applyQuaternion(local[leg.up]);
      const raised = Math.acos(clamp(-thigh.y, -1, 1)) / DEG;
      const knee = (2 * Math.acos(clamp(Math.abs(local[leg.lo].w), 0, 1))) / DEG;
      const kick = smooth(60, 112, raised) * (1 - smooth(15, 85, knee)) * upright;
      strongest = Math.max(strongest, kick);
      thigh.applyQuaternion(local.hips).setY(0);
      if (thigh.lengthSq() > 1e-6) sum.add(thigh.normalize().cross(UP).multiplyScalar(kick));
    }
    kicks.push(strongest);
    return sum.clampLength(0, 1);
  });
  const weight = (i: number, j: number) => Math.exp(-(((air[i].t - air[j].t) / LEAN_TIME) ** 2));
  const eased = air.map((_, i) => {
    const sum = new THREE.Vector3();
    away.forEach((a, j) => sum.addScaledVector(a, weight(i, j)));
    return sum;
  });
  const most = Math.max(...eased.map((e) => e.length()), 1e-9);
  const peak = Math.max(...away.map((a) => a.length()));
  air.forEach(({ t, local }, i) => {
    const ramp = smooth(0, 0.2, t - t0) * smooth(0, 0.16, t1 - t);
    const lean = eased[i].multiplyScalar((LEAN * peak * ramp) / most);
    const angle = lean.length();
    if (angle < 1e-3) return;
    const axis = lean.divideScalar(angle);
    const own = axis.clone().applyQuaternion(local.hips.clone().invert());
    local.hips.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, angle * DEG));
    const back = new THREE.Quaternion().setFromAxisAngle(own, (-angle * SPINE_BACK * DEG) / 3);
    for (const k of ["spine", "spine1", "spine2"] as const) local[k].premultiply(back);
    kicks[i] *= smooth(0, 0.08, t1 - t);
  });
  return kicks;
}

/** Folds the trunk forward while the legs are loaded (sink in metres). */
function fold(local: Rotations, sink: number) {
  if (sink < 1e-4) return;
  const upright = smooth(0.35, 0.85, UP.clone().applyQuaternion(local.hips).y);
  const deg = sink * upright;
  local.hips.multiply(rotX(deg * 65));
  for (const k of ["spine", "spine1", "spine2"] as const) local[k].multiply(rotX(deg * 20));
  local.neck.multiply(rotX(-deg * 40));
  local.head.multiply(rotX(-deg * 40));
}

/** Bends the toes so they stay on the floor while the heel is up. */
function bendToes(local: Rotations, leg: Leg, q: THREE.Quaternion, low: number) {
  const drop = Math.asin(clamp(-new THREE.Vector3(0, 0, 1).applyQuaternion(q).y, -1, 1)) / DEG;
  local[leg.toe].copy(rotX(-clamp(drop, 0, 55) * (1 - smooth(0.01, 0.07, low))));
}

/** Takes a hand to its spot on the floor, or keeps a free one above it. */
function guideHand(body: Body, skel: Skeleton, local: Rotations, arm: Arm, s: HandState) {
  const wrist = worldPos(skel[arm.hand]);
  if (s.hold <= 0 && wrist.y >= WRIST) return;
  const target = wrist.clone().lerp(s.spot, s.hold);
  target.y = Math.max(target.y, WRIST);
  reach(skel, local, { up: arm.up, lo: arm.lo, end: arm.hand }, target, armKind(body, arm.sign));
}

/** Lays the palm on the floor under the wrist, the wrist bent back at most 95°. */
function layHand(skel: Skeleton, local: Rotations, arm: Arm, w: number) {
  if (w <= 0) return;
  const forearm = worldQuat(skel[arm.lo]);
  const palm = new THREE.Vector3(0, -1, 0).applyQuaternion(forearm);
  const down = new THREE.Vector3(0, -1, 0);
  const axis = palm.clone().cross(down);
  if (axis.length() < 1e-4) return;
  const angle = Math.min(palm.angleTo(down), 95 * DEG) * w;
  const bend = new THREE.Quaternion().setFromAxisAngle(axis.normalize(), angle);
  local[arm.hand].copy(forearm.clone().invert().multiply(bend).multiply(forearm));
}

/** Appends the recovery: the figure stands up over the feet it landed on. A
 * trick that ends with a leg held up keeps its last pose. */
function recover(body: Body, frames: Frame[], fps: number, until: number) {
  const end = frames[frames.length - 1];
  const skel = makeSkeleton(body);
  const a = readAuthored(body, skel, end);
  const n = Math.round((until - end.t) * fps);
  const hold = a.L.low > 0.05 || a.R.low > 0.05;
  const stand = {} as Rotations;
  for (const k of Object.keys(end.local) as BoneKey[]) stand[k] = hold ? end.local[k].clone() : new THREE.Quaternion();
  const goal = end.hips.clone();
  if (!hold) {
    stand.hips.copy(flattened(end.local.hips));
    for (const [side, arm] of [["leftArm", 1], ["rightArm", -1]] as const) {
      stand[side].setFromEuler(new THREE.Euler(-6 * DEG, 0, -80 * arm * DEG, "YXZ"));
    }
    stand.leftForeArm.setFromAxisAngle(UP, -18 * DEG);
    stand.rightForeArm.setFromAxisAngle(UP, 18 * DEG);
    // Legs almost straight, weight over the middle of the feet.
    const fwd = new THREE.Vector3(0, 0, 0.035).applyQuaternion(stand.hips);
    goal.copy(a.L.ankle).add(a.R.ankle).divideScalar(2).add(fwd);
    const width = new THREE.Vector2(a.L.ankle.x - a.R.ankle.x, a.L.ankle.z - a.R.ankle.z).length() / 2;
    const spread = Math.max(width - body.joints.leftUpLeg.offset[0], 0);
    goal.y = body.ankle + Math.sqrt((0.992 * (body.thigh + body.shin)) ** 2 - spread ** 2);
  }
  for (let i = 1; i <= n; i++) {
    const u = smoother(i / n);
    const local = {} as Rotations;
    for (const k of Object.keys(end.local) as BoneKey[]) local[k] = end.local[k].clone().slerp(stand[k], u);
    const hips = end.hips.clone().lerp(goal, u);
    if (!hold) {
      place(skel, local, hips);
      for (const side of ["L", "R"] as const) placeFoot(body, skel, local, LEGS[side], a[side].ankle, a[side].q);
    }
    frames.push({ t: end.t + ((until - end.t) * i) / n, local, hips, flight: -1 });
  }
}

/** Solves the whole clip in place for a body, up to `end` seconds. `plants` says when a hand rests on the floor. */
export function solveMotion(body: Body, frames: Frame[], flights: Flight[], opts: { plants: Plant[]; fps: number; end: number }) {
  for (const n of flights.keys()) {
    const from = frames.findIndex((f) => f.flight === n) - 1;
    let to = from + 1;
    while (frames[to].flight === n) to++;
    const air = frames.slice(from, to + 1);
    const kicks = leanAway(air);
    pace(body, air, kicks);
    conserve(body, air, kicks);
  }
  recover(body, frames, opts.fps, opts.end);
  const skel = makeSkeleton(body);
  const auth = frames.map((f) => readAuthored(body, skel, f));
  plantFeet(frames, auth);
  plantHands(frames, auth, opts.plants);
  const { path, sink } = momentum(frames, flights, auth);
  const swing = carryTurn(frames, flights);
  /** Where each foot that is on the floor right before or after a flight stands. */
  const left: Partial<Record<"L" | "R", THREE.Vector2>> = {};
  const landing = flights.map((_, n) => {
    const first = frames.findIndex((f) => f.flight === n);
    const a = auth[frames.findIndex((f, i) => i > first && f.flight !== n)];
    const spot = (s: FootState) =>
      s.low < 0.01 ? new THREE.Vector2(s.ball.x + s.shift.x, s.ball.z + s.shift.z) : undefined;
    return { L: spot(a.L), R: spot(a.R) };
  });

  for (const [i, f] of frames.entries()) {
    const a = auth[i];
    const start = f.hips.clone();
    const { local } = f;
    const airborne = f.flight >= 0;
    if (swing[i]) local.hips.premultiply(swing[i]!);
    fold(local, sink[i]);
    place(skel, local, start);
    f.hips.add(path[i]).sub(centreOfMass(body, skel));

    // Where the feet and hands belong; free ones move along with the hips.
    const goals = (["L", "R"] as const).map((side) => {
      const s = a[side];
      const q = s.q.clone().slerp(flattened(s.q), s.flat);
      const pivot = new THREE.Vector3(...body.contacts[side].pivot);
      const ankle = pivot.clone().applyQuaternion(s.q).add(s.ankle).sub(pivot.applyQuaternion(q)).add(s.shift);
      ankle.y = s.low * (1 - s.flat) - soleBelow(body, side, q);
      return { side, q, ankle, free: smooth(0.02, 0.35, s.low) * 0.4 };
    });

    if (airborne) {
      // A foot leaves the spot it pushed off, and comes to the spot it lands
      // on, without sweeping across the floor.
      place(skel, local, f.hips);
      const { t0, t1 } = flights[f.flight];
      const spots = contactPositions(body, skel);
      for (const side of ["L", "R"] as const) {
        const away = new THREE.Vector2();
        const [off, on] = [left[side], landing[f.flight][side]];
        if (off) away.addScaledVector(off.clone().sub(spots[side].xz), 1 - smooth(0, TRAIL, f.t - t0));
        if (on) away.addScaledVector(on.clone().sub(spots[side].xz), 1 - smooth(0, TRAIL, t1 - f.t));
        if (away.length() < 1e-4) continue;
        const foot = skel[LEGS[side].foot];
        const ankle = worldPos(foot).add(new THREE.Vector3(away.x, 0, away.y));
        placeFoot(body, skel, local, LEGS[side], ankle, worldQuat(foot));
      }
      // Only a foot that would dip through the floor is lifted clear of it.
      place(skel, local, f.hips);
      const rel = contactPositions(body, skel);
      for (const side of ["L", "R"] as const) {
        if (rel[side].y >= 0) continue;
        const foot = skel[LEGS[side].foot];
        placeFoot(body, skel, local, LEGS[side], worldPos(foot).setY(worldPos(foot).y - rel[side].y), worldQuat(foot));
      }
      for (const side of ["handL", "handR"] as const) guideHand(body, skel, local, ARMS[side], a[side]);
    } else {
      // The limbs carry mass, so placing them shifts the centre of mass: repeat.
      for (let pass = 0; pass < 4; pass++) {
        if (pass > 0) {
          place(skel, local, f.hips);
          f.hips.add(path[i]).sub(centreOfMass(body, skel));
        }
        const moved = f.hips.clone().sub(start);
        const targets = goals.map((g) => {
          const target = g.ankle.clone().addScaledVector(moved, g.free);
          target.y = Math.max(target.y, -soleBelow(body, g.side, g.q));
          return target;
        });
        // Feet win over the centre of mass: the hips stay within reach of them.
        const held = goals.flatMap((g, k) => (g.free < 0.1 ? [{ leg: LEGS[g.side], target: targets[k] }] : []));
        keepWithinReach(body, f.hips, local.hips, held);
        place(skel, local, f.hips);
        goals.forEach((g, k) => placeFoot(body, skel, local, LEGS[g.side], targets[k], g.q));
        for (const side of ["handL", "handR"] as const) guideHand(body, skel, local, ARMS[side], a[side]);
      }
    }

    place(skel, local, f.hips);
    const rel = contactPositions(body, skel);
    if (!airborne) {
      for (const side of ["L", "R"] as const) {
        left[side] = rel[side].y < 0.01 ? rel[side].xz : undefined;
      }
    }
    for (const side of ["L", "R"] as const) {
      bendToes(local, LEGS[side], worldQuat(skel[LEGS[side].foot]), rel[side].y);
    }
    for (const side of ["handL", "handR"] as const) layHand(skel, local, ARMS[side], a[side].hold);
  }
}
