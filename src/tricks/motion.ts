import * as THREE from "three";
import type { BoneKey } from "../character/Character";
import {
  WRIST,
  centreOfMass,
  contactPositions,
  makeSkeleton,
  type Body,
  type Effector,
  type Rotations,
  type Skeleton,
} from "./body";
import {
  ARMS,
  DEG,
  LEGS,
  UP,
  armKind,
  bendToes,
  clamp,
  flattened,
  keepWithinReach,
  place,
  placeFoot,
  reach,
  rotX,
  smooth,
  smoother,
  soleBelow,
  worldPos,
  worldQuat,
  type Arm,
} from "./ik";
import type { Pose } from "./pose";
import { heading, runUp, stepIn, type RunUp, type StepIn } from "./runup";
import { conserve, pace } from "./spin";

/* Turns the authored poses of a trick into motion that obeys gravity.
 *
 * rig.ts samples the semantic channels and keeps the feet on the floor, but a
 * pose alone does not say how a body loads, leaves the floor and gives way when
 * it lands. This pass adds that, without changing what the trick does:
 *
 *   0. In the air the angular momentum is constant (see spin.ts), and it comes
 *      from the run-up and the push off the floor (see runup.ts).
 *   1. In the air the centre of mass follows a parabola under real gravity. The
 *      hips move around it, so tucking or kicking shifts the hips, not the mass.
 *   2. On the floor the centre of mass reaches the takeoff speed gradually and
 *      loses the landing speed gradually: the legs load before a jump and absorb
 *      the landing, and the trunk folds with them. Where the body goes from the
 *      feet to the hands, and where it settles over the foot it landed on, it
 *      takes the way that needs the least force.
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
/** A place on the floor, [x, z] metres from where a foot or hand stood last. */
export type Spot = { from: Effector; by: [number, number] };
/** A hand on the floor. */
export type Plant = { hand: "handL" | "handR"; t0: number; t1: number; spot?: Spot };
/** A foot that comes down on a given spot. */
export type Step = { foot: "L" | "R"; t0: number; t1: number; spot: Spot };

const G = 9.81;
/** Seconds appended after the action (at least) for standing up out of the landing. */
export const RECOVERY = 0.6;

/** How long the legs take to load before a takeoff and to absorb a landing
 * (seconds), and how far the centre of mass may sink meanwhile (metres). */
const LOAD = { both: 0.36, one: 0.26, depth: 0.27 };
const ABSORB = { both: 0.48, one: 0.38, depth: 0.32 };

/** Seconds a foot takes to swing away from, or in to, a spot on the floor. */
const TRAIL = 0.06;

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

type FootState = { ankle: THREE.Vector3; q: THREE.Quaternion; ball: THREE.Vector3; low: number; flat: number; shift: THREE.Vector3 };
type HandState = { wrist: THREE.Vector3; shoulder: THREE.Vector3; hold: number; spot: THREE.Vector3 };
type Authored = {
  com: THREE.Vector3;
  L: FootState;
  R: FootState;
  handL: HandState;
  handR: HandState;
};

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
    shoulder: worldPos(skel[ARMS[side].up]),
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

/** How far a hand is set down towards right under its shoulder, where it carries
 * the body best, when the trick does not say. */
const UNDER = 0.5;

/** Where a spot is, given by the foot or hand that stood there last before time t. */
function placeOf(frames: Frame[], auth: Authored[], { from, by }: Spot, t: number): THREE.Vector3 {
  let k = Math.max(frames.findIndex((f) => f.t >= t - 1e-6) - 1, 0);
  const at = (a: Authored) => {
    if (from === "handL" || from === "handR") return a[from].hold > 0.99 ? a[from].spot.clone() : null;
    return a[from].low < 0.02 ? a[from].ball.clone().add(a[from].shift) : null;
  };
  while (k > 0 && !at(auth[k])) k--;
  return (at(auth[k]) ?? new THREE.Vector3()).add(new THREE.Vector3(by[0], 0, by[1]));
}

/** Marks when each hand rests on the floor and where. */
function plantHands(frames: Frame[], auth: Authored[], plants: Plant[]) {
  for (const { hand, t0, t1, spot } of plants) {
    const at = new THREE.Vector3();
    if (spot) at.copy(placeOf(frames, auth, spot, t0));
    else {
      const during = auth.filter((_, i) => frames[i].t >= t0 - 1e-6 && frames[i].t <= t1 + 1e-6);
      for (const s of during) at.addScaledVector(s[hand].wrist.clone().lerp(s[hand].shoulder, UNDER), 1 / during.length);
    }
    at.setY(WRIST);
    frames.forEach(({ t }, i) => {
      const hold = t < t0 ? smooth(t0 - HAND_DOWN, t0, t) : 1 - smooth(t1, t1 + HAND_UP, t);
      const s = auth[i][hand];
      if (hold <= s.hold) return;
      s.hold = hold;
      s.spot.copy(at);
    });
  }
}

/** Brings the feet that come down on a given spot down at the time the trick
 * says, wherever the poses have them by then. */
function lowerSteps(frames: Frame[], auth: Authored[], steps: Step[]) {
  for (const { foot, t0, t1 } of steps) {
    const feet = auth.map((a) => a[foot]);
    const by = feet[frames.findIndex((f) => f.t >= t0 - 1e-6)].low;
    frames.forEach(({ t }, k) => {
      if (t > t1 + 1e-6) return;
      if (t >= t0 - 1e-6) feet[k].low = 0;
      else if (feet[k].low > 0.02) feet[k].low = Math.max(feet[k].low - by * (1 - smooth(0, REACH_TIME, t0 - t)), 0.021);
    });
  }
}

/** Moves those feet onto their spots. */
function placeSteps(frames: Frame[], auth: Authored[], steps: Step[]) {
  for (const { foot, t0, t1, spot } of steps) {
    const feet = auth.map((a) => a[foot]);
    let i = frames.findIndex((f) => f.t >= t0 - 1e-6);
    let j = i;
    while (i > 0 && feet[i - 1].low < 0.02) i--;
    while (j < frames.length - 1 && (frames[j + 1].t <= t1 || feet[j + 1].low < 0.03)) j++;
    const move = placeOf(frames, auth, spot, frames[i].t).sub(feet[i].ball).sub(feet[i].shift).setY(0);
    for (let k = i; k <= j; k++) feet[k].shift.add(move);
    makeUp(frames, feet, i, j, move, move);
  }
}

/** Offset of the centre of mass from the authored path, per frame. */
function momentum(frames: Frame[], flights: Flight[], auth: Authored[], plants: Plant[]): { path: THREE.Vector3[]; sink: number[] } {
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
  const onHand = (t: number) => plants.some((p) => t > p.t0 - HAND_DOWN / 2 && t < p.t1 + HAND_UP / 2);
  const give = (i: number, depth: number) => (onHand(frames[i].t) ? depth * 0.3 : depth);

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

/** Seconds around the time on the hands in which the way of the body is evened
 * out, how smooth it gets (seconds) and how much the authored way still counts
 * while the hands carry the body. */
const EVEN = { around: 0.35, over: 0.1, loose: 0.02 };
/** How firmly the way of the body keeps its place at the ends: over the hands,
 * where the hips are led far, and after a landing. */
const FIRM = 1e6;
const SOFT = 1e3;
/** How much of its weight the body is without while it passes over the hands: it
 * goes up and over in an arc, and the arms do not have to push it all the way. */
const LIGHT = 0.8;

/** The frames around the time on the hands, up to the flights next to it. */
type Stretch = { a: number; b: number; t0: number; t1: number };

const lightness = ({ t0, t1 }: Stretch, t: number) => LIGHT * smooth(t0, t0 + 0.08, t) * (1 - smooth(t1 - 0.08, t1, t));

function onHands(frames: Frame[], plants: Plant[]): Stretch {
  const t0 = Math.min(...plants.map((p) => p.t0));
  const t1 = Math.max(...plants.map((p) => p.t1));
  let a = frames.findIndex((f) => f.t >= (t0 + t1) / 2);
  let b = a;
  while (a > 1 && frames[a - 1].flight < 0 && frames[a].t > t0 - EVEN.around) a--;
  while (b < frames.length - 2 && frames[b + 1].flight < 0 && frames[b].t < t1 + EVEN.around) b++;
  return { a, b, t0, t1 };
}

/** Going from the feet to a hand and off it again would jolt the centre of mass:
 * the poses turn about one point on the floor at a time, far faster than a body
 * travels. This finds the way with the least force that keeps to the authored one
 * on the feet before and after, and matches the speed of a flight on either side.
 * How far the hands carry the body follows from that, so everything after them
 * moves along. Changes `path` and returns how far each frame moved. */
function evenOut(frames: Frame[], path: THREE.Vector3[], { a, b, t0, t1 }: Stretch, move?: THREE.Vector3): THREE.Vector3[] {
  const own = path.map((p) => p.clone());
  const wish = frames.map(({ t }, k) => ({
    at: path[k],
    share: smooth(t0, t1, t),
    weight: 1 - (1 - EVEN.loose) * smooth(t0 - 0.08, t0, t) * (1 - smooth(t1, t1 + 0.08, t)),
    light: lightness({ a, b, t0, t1 }, t),
  }));
  fair(frames, path, a, b, wish, move ?? true, FIRM);
  return path.map((p, k) => p.clone().sub(own[k]).setY(0));
}

/** What the way of the body should be in a frame, how much that counts, and how
 * much of the move of everything after the stretch it takes part in. */
type Wish = { at: THREE.Vector3; weight: number; share: number; light?: number };

/** Changes the path between frames a and b to the one with the least force that
 * comes close to the wishes. The frames next to them hold the speed. With `free`,
 * everything from frame b on may move over the floor, by any distance or the
 * given one. */
function fair(frames: Frame[], path: THREE.Vector3[], a: number, b: number, wishes: Wish[], free: boolean | THREE.Vector3, ends: number) {
  // Unknown: where frames a to b are, and how far everything from b on moves.
  const n = b - a + 1;
  const unknown = (k: number) => (k < a ? [] : k <= b ? [k - a] : [n]);
  for (const axis of ["x", "y", "z"] as const) {
    const A = Array.from({ length: n + 1 }, () => new Float64Array(n + 2));
    /** Adds the square of (sum of coefficient times unknown - value) to the cost. */
    const ask = (terms: [number, number][], value: number, weight: number) => {
      for (const [i, p] of terms) {
        for (const [j, q] of terms) A[i][j] += weight * p * q;
        A[i][n + 1] += weight * p * value;
      }
    };
    for (let k = a; k <= b; k++) {
      const [h0, h1] = [frames[k].t - frames[k - 1].t, frames[k + 1].t - frames[k].t];
      const { at, weight, share, light = 0 } = wishes[k];
      ask([[k - a, 1], [n, -share]], at[axis], (weight * (h0 + h1)) / 2);
      // The force: second derivative over frames k - 1, k and k + 1.
      const c = [2 / (h0 * (h0 + h1)), -2 / (h0 * h1), 2 / (h1 * (h0 + h1))];
      const terms: [number, number][] = [];
      let value = axis === "y" ? -G * light : 0;
      for (const d of [-1, 0, 1]) {
        for (const i of unknown(k + d)) terms.push([i, c[d + 1]]);
        if (k + d < a || k + d > b) value -= c[d + 1] * path[k + d][axis];
      }
      ask(terms, value, (EVEN.over ** 4 * (h0 + h1)) / 2);
    }
    if (axis === "y" || !free) ask([[n, 1]], 0, 1e6);
    else if (free !== true) ask([[n, 1]], free[axis], 1e6);
    ask([[0, 1]], path[a][axis], ends);
    ask([[n - 1, 1], [n, -1]], path[b][axis], ends);
    const x = solve(A);
    for (let k = a; k < path.length; k++) path[k][axis] = k <= b ? x[k - a] : path[k][axis] + x[n];
  }
}

/** Solves a symmetric system whose rows end in the right side. Only neighbours
 * and the last unknown are coupled. */
function solve(A: Float64Array[]): number[] {
  const n = A.length;
  const rows = (k: number) => [k + 1, k + 2].filter((i) => i < n - 1).concat(k < n - 1 ? n - 1 : []);
  for (let k = 0; k < n; k++) {
    for (const i of rows(k)) {
      const f = A[i][k] / A[k][k];
      for (const j of [k, ...rows(k), n]) A[i][j] -= f * A[k][j];
    }
  }
  const x: number[] = [];
  for (let k = n - 1; k >= 0; k--) x[k] = (A[k][n] - rows(k).reduce((sum, j) => sum + A[k][j] * x[j], 0)) / A[k][k];
  return x;
}

/** Seconds a foot takes to stop a body that comes in with some steps. */
const STOP = 0.42;

/** The body comes in from behind the foot it plants, sinks a little and is
 * carried over it by its speed. */
function takeUp(frames: Frame[], path: THREE.Vector3[], sink: number[], { speed, direction, fall = -0.5 }: StepIn) {
  const [x, z] = heading(direction);
  const now = path[2].clone().sub(path[0]).divideScalar(frames[2].t - frames[0].t);
  const more = new THREE.Vector3(x * speed, 0, z * speed).sub(now).setY(0);
  frames.forEach(({ t }, i) => {
    const s = (t - frames[0].t) / STOP;
    const d = -fall * STOP * giveWay(s);
    path[i].addScaledVector(more, (-STOP / 3) * Math.max(1 - s, 0) ** 3).setY(path[i].y - d);
    sink[i] += d;
  });
}

/** The hips stay within reach of a foot that moves along with them less than this. */
const BOUND = 0.1;

/** Where a foot belongs, and how far it moves along with the hips. */
function footGoal(body: Body, side: "L" | "R", s: FootState) {
  const q = s.q.clone().slerp(flattened(s.q), s.flat);
  const pivot = new THREE.Vector3(...body.contacts[side].pivot);
  const ankle = pivot.clone().applyQuaternion(s.q).add(s.ankle).sub(pivot.applyQuaternion(q)).add(s.shift);
  ankle.y = s.low * (1 - s.flat) - soleBelow(body, side, q);
  return { side, q, ankle, free: smooth(0.02, 0.35, s.low) * 0.4 };
}

/** Furthest the body gives way for a hand or a foot (metres). */
const STOOP = 0.25;
/** An arm that carries the body stays almost straight: how short it may get (of
 * its length) and how much that counts. */
const STRUT = { shortest: 0.96, weight: 20 };
/** How much it counts that the body reaches a spot and that it keeps to the way
 * found before, and in how many rounds that is settled: over the hands and
 * after a landing. */
const HOLD_ON = { reach: 100, keep: 0.1, rounds: 12 };
const TOUCH_DOWN = { reach: 10, keep: 10, rounds: 6 };

/** Leads the body between frames a and b to where the hands and feet that stand
 * on the floor can reach their spots, early and gently instead of being pulled
 * there. Over the hands that starts before a foot is quite down. */
function leanOnto(body: Body, skel: Skeleton, frames: Frame[], auth: Authored[], path: THREE.Vector3[], a: number, b: number, over: Stretch | null) {
  const { reach: held, keep, rounds } = over ? HOLD_ON : TOUCH_DOWN;
  const arm = body.upperArm + body.forearm;
  const leg = body.thigh + body.shin;
  for (let round = 0; round < rounds; round++) {
    const wishes = path.map((p, k): Wish => {
      const wish = { at: p.clone(), weight: keep, share: 0, light: over ? lightness(over, frames[k].t) : 0 };
      if (k < a || k > b) return wish;
      const { local, hips } = frames[k];
      place(skel, local, hips);
      place(skel, local, hips.clone().add(p).sub(centreOfMass(body, skel)));
      const lead = (joint: BoneKey, spot: THREE.Vector3, longest: number, shortest = 0) => {
        const way = spot.clone().sub(worldPos(skel[joint]));
        const far = way.length();
        if (far > longest) wish.at.add(way.clone().setLength(Math.min(far - longest, STOOP)));
        if (far > longest - 0.02) wish.weight = held;
        else if (far < shortest) {
          // Too close: up, until the arm is long enough.
          wish.at.y += clamp(Math.sqrt(shortest ** 2 - way.x ** 2 - way.z ** 2) + way.y, 0, STOOP);
          wish.weight = Math.max(wish.weight, STRUT.weight);
        }
      };
      for (const side of ["handL", "handR"] as const) {
        const { hold, spot } = auth[k][side];
        if (hold > 0.99) lead(ARMS[side].up, spot, arm * 0.995, arm * STRUT.shortest);
      }
      for (const side of ["L", "R"] as const) {
        const { ankle, free } = footGoal(body, side, auth[k][side]);
        if (over ? free < BOUND : auth[k][side].low < 0.02) lead(LEGS[side].up, ankle, leg * 0.995);
      }
      return wish;
    });
    fair(frames, path, a, b, wishes, false, over ? FIRM : SOFT);
  }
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

/** Lowest a hand passes over the floor on its way (metres). */
const HOVER = 0.04;

/** Takes a hand to its spot on the floor, or keeps a free one above it. */
function guideHand(body: Body, skel: Skeleton, local: Rotations, arm: Arm, s: HandState) {
  const wrist = worldPos(skel[arm.hand]);
  const lowest = WRIST + HOVER * smooth(0, 0.1, 1 - s.hold);
  if (s.hold <= 0 && wrist.y >= lowest) return;
  const target = wrist.clone().lerp(s.spot, s.hold);
  target.y = Math.max(target.y, lowest);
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

type Options = {
  /** When a hand rests on the floor. */
  plants: Plant[];
  /** Feet that come down on a given spot. */
  steps: Step[];
  fps: number;
  /** Length of the clip (seconds). */
  end: number;
  /** The way in and the pose it leads to, when the frames start with the takeoff
   * out of a run-up or with the foot planted at the end of some steps. */
  lead: { spec: RunUp | StepIn; pose: Pose } | null;
};

/** Solves the whole clip in place for a body. Returns the frames of the run-up. */
export function solveMotion(body: Body, frames: Frame[], flights: Flight[], opts: Options): Frame[] {
  let before: Frame[] = [];
  const { lead } = opts;
  const push = lead && "off" in lead.spec ? lead.spec : null;
  for (const n of flights.keys()) {
    const from = frames.findIndex((f) => f.flight === n) - 1;
    let to = from + 1;
    while (frames[to].flight === n) to++;
    const air = frames.slice(from, to + 1);
    const kicks = leanAway(air);
    pace(body, air, kicks);
    if (n === 0 && lead && push) before = runUp(body, push, lead.pose, air, kicks, opts.fps);
    else conserve(body, air, kicks);
  }
  recover(body, frames, opts.fps, opts.end);
  const skel = makeSkeleton(body);
  const auth = frames.map((f) => readAuthored(body, skel, f));
  const { path, sink } = momentum(frames, flights, auth, opts.plants);
  if (lead && !push) takeUp(frames, path, sink, lead.spec);
  const stretch = opts.plants.length > 0 ? onHands(frames, opts.plants) : null;
  if (stretch) {
    const [step] = opts.steps;
    let move: THREE.Vector3 | undefined;
    if (step) {
      const k = frames.findIndex((f, n) => f.t >= step.t0 - 1e-6 && auth[n][step.foot].low < 0.02);
      move = placeOf(frames, auth, step.spot, stretch.t0).sub(auth[k][step.foot].ball).setY(0);
    }
    evenOut(frames, path, stretch, move).forEach((by, i) => {
      const { L, R, handL, handR } = auth[i];
      for (const at of [frames[i].hips, L.ankle, L.ball, R.ankle, R.ball, handL.wrist, handL.shoulder, handR.wrist, handR.shoulder]) at.add(by);
    });
  }
  lowerSteps(frames, auth, opts.steps);
  plantFeet(frames, auth);
  placeSteps(frames, auth, opts.steps);
  plantHands(frames, auth, opts.plants);
  const swing = carryTurn(frames, flights);
  frames.forEach(({ local }, i) => {
    if (swing[i]) local.hips.premultiply(swing[i]!);
    fold(local, sink[i]);
  });
  if (stretch) leanOnto(body, skel, frames, auth, path, stretch.a, stretch.b, stretch);
  for (const { t1 } of flights) {
    const a = frames.findIndex((f) => f.t >= t1 - 1e-6);
    let b = a;
    while (b < frames.length - 2 && frames[b + 1].flight < 0 && frames[b].t < t1 + ABSORB.both) b++;
    if (!stretch || stretch.a > b || stretch.b < a) leanOnto(body, skel, frames, auth, path, a, b, null);
  }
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
    place(skel, local, start);
    f.hips.add(path[i]).sub(centreOfMass(body, skel));

    // Where the feet and hands belong; free ones move along with the hips.
    const goals = (["L", "R"] as const).map((side) => footGoal(body, side, a[side]));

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
      place(skel, local, f.hips);
      for (const side of ["handL", "handR"] as const) guideHand(body, skel, local, ARMS[side], a[side]);
      place(skel, local, f.hips);
      f.hips.add(path[i]).sub(centreOfMass(body, skel));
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
        const held = goals.flatMap((g, k) => (g.free < BOUND ? [{ leg: LEGS[g.side], target: targets[k] }] : []));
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
  return lead && !push ? stepIn(body, lead.spec, lead.pose, frames, opts.fps) : before;
}
