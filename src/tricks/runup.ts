import * as THREE from "three";
import type { BoneKey } from "../character/Character";
import {
  BONES,
  centreOfMass,
  contactPositions,
  makeSkeleton,
  type Body,
  type Rotations,
  type Skeleton,
} from "./body";
import {
  DEG,
  LEGS,
  UP,
  bendToes,
  clamp,
  flattened,
  keepWithinReach,
  place,
  placeFoot,
  rotX,
  smooth,
  soleBelow,
  worldPos,
  worldQuat,
} from "./ik";
import type { Frame } from "./motion";
import { DEFAULTS, PoseTrack, type Pose } from "./pose";
import { angularMomentum, conserve } from "./spin";

/* The way into a trick: steps that gather speed, the last foot planted ahead of
 * the body, the legs and the trunk loaded, and the push that throws the body
 * into the flight.
 *
 * The flight says what the push has to deliver: the speed of the centre of mass
 * and the angular momentum at the takeoff. Everything here is worked out
 * backwards from that moment:
 *
 *   1. The height of the centre of mass sinks and comes up again, smoothly from
 *      the speed it lands with to the speed it takes off with. That gives the
 *      force of the floor.
 *   2. The angular momentum grows with that force, because the force acts at a
 *      lever arm: the floor turns the body only while it pushes it.
 *   3. The force has to pass the centre of mass at exactly that distance, which
 *      leaves one path for the centre of mass over the planted foot, one place
 *      for the foot and one speed to come in with.
 *   4. The run-up brings that speed: steps along a curve, each foot under the
 *      path of the body.
 */

export type Side = "L" | "R";
const LR: Side[] = ["L", "R"];

export type Step = {
  foot: Side;
  /** Seconds from this foot coming down to the next one coming down. */
  time: number;
  /** Seconds of it with no foot on the floor (a hop or a hurdle). */
  air?: number;
  /** Heading of the hips halfway through the step; the way the path goes by default. */
  yaw?: number;
  /** What the upper body does at that moment instead of swinging the arms. */
  pose?: Pose;
};

/** Steps from standing still to the moment the last foot is planted. */
export type StepIn = {
  steps: Step[];
  /** Speed (m/s) and direction (degrees, like headings) the body comes in with. */
  speed: number;
  direction: number;
  /** Degrees the path bends to the left on the way. */
  curve?: number;
  /** How fast the body comes down into the plant (m/s, negative). */
  fall?: number;
};

/** Steps and the push that throws the body into the air. */
export type RunUp = StepIn & {
  /** The foot or feet that push off. */
  off: Side | "both";
  /** Seconds the pushing foot is on the floor before the takeoff. */
  drive: number;
  /** How far below its height at the takeoff the body is when that foot comes down (metres). */
  low?: number;
  /** The pose as the pushing foot comes down, and where the body is loaded most. */
  plant: Pose;
  load: Pose;
  /** Half the distance between two pushing feet, and how far the left one is ahead (metres). */
  stance?: [number, number];
  /** Another trick that brings the body to the plant instead of the steps. */
  through?: Through;
};

/** The start of another trick up to its landing: how long it takes, and its frames. */
export type Through = { time: number; frames: (body: Body) => Frame[] };

const G = 9.81;
/** Seconds from standing still to the first step coming down. */
const STAND = 0.42;
/** When, in the push, the body is loaded most (share of its time). */
const LOADED = 0.42;
/** Seconds a jump from a stand pushes up after it has gone down, and how deep
 * below the takeoff the body goes for it (metres). */
const UPWARD = 0.25;
const SQUAT = 0.31;
/** Furthest the pushing foot may be from under the centre of mass at the takeoff (metres). */
const LEAN_OUT = 0.45;
/** Furthest the body goes past a foot before it leaves the floor (metres). */
const STRIDE = 0.42;
/** Half the distance between the feet of two steps (metres). */
const TRACK = 0.075;
/** Degrees the hips turn over a planted foot before it turns along. */
const PIVOT = 32;

type Vec2 = [number, number];
type Contact = { side: Side; t0: number; t1: number; spot: THREE.Vector2; yaw: number };

/** When the last foot of some steps is planted (seconds). */
export const arrival = (steps: Step[]) => STAND + steps.reduce((sum, s) => sum + s.time, 0);

export type Moments = { step: number; plant: number; load: number; off: number };

/** When the parts of a run-up happen (seconds). A jump from a stand is loaded
 * most where it stops going down. */
export function moments(spec: RunUp): Moments {
  const { steps, drive, through } = spec;
  const plant = through?.time ?? arrival(steps);
  const load = fromStand(spec) ? drive - 0.9 * UPWARD : LOADED * drive;
  return { step: STAND, plant, load: plant + load, off: plant + drive };
}

const fromStand = ({ steps, through }: RunUp) => steps.length === 0 && !through;

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
export const heading = (deg: number): Vec2 => [Math.sin(deg * DEG), Math.cos(deg * DEG)];
const rotY = (deg: number) => new THREE.Quaternion().setFromAxisAngle(UP, deg * DEG);

/** Position, speed and acceleration. */
type State = [number, number, number];

/** Quintic between two states (position, speed, acceleration) in T seconds. */
function quintic(a: State, b: State, T: number) {
  const [p0, v0, a0] = a;
  const d = b[0] - (p0 + v0 * T + (a0 * T * T) / 2);
  const dv = b[1] - (v0 + a0 * T);
  const da = b[2] - a0;
  const c3 = (10 * d - 4 * dv * T + (da * T * T) / 2) / T ** 3;
  const c4 = (-15 * d + 7 * dv * T - da * T * T) / T ** 4;
  const c5 = (6 * d - 3 * dv * T + (da * T * T) / 2) / T ** 5;
  return (t: number): State => [
    p0 + v0 * t + (a0 * t * t) / 2 + c3 * t ** 3 + c4 * t ** 4 + c5 * t ** 5,
    v0 + a0 * t + 3 * c3 * t * t + 4 * c4 * t ** 3 + 5 * c5 * t ** 4,
    a0 + 6 * c3 * t + 12 * c4 * t * t + 20 * c5 * t ** 3,
  ];
}

/**
 * The frames from standing still to the takeoff. `air` holds the frames of the
 * flight from the takeoff to the landing with the hips where the contacts put
 * them; its orientations are turned so that the angular momentum fits the push.
 */
export function runUp(body: Body, spec: RunUp, takeoff: Pose, air: Frame[], kicks: number[], fps: number): Frame[] {
  const when = moments(spec);
  const n = Math.round(spec.drive * fps);
  const dt = spec.drive / n;
  const skel = makeSkeleton(body);
  const track = keys(spec, when.plant, { tilt: takeoff.tilt ?? 0, ...spec.plant });
  track.at(when.load, { ...spec.plant, ...spec.load });
  track.at(when.off, takeoff);
  const com = (f: Frame) => {
    place(skel, f.local, f.hips);
    return centreOfMass(body, skel);
  };

  const T = air[air.length - 1].t - air[0].t;
  const end = com(air[0]);
  const landing = com(air[air.length - 1]);
  const still = fromStand(spec);
  const standing = standHeight(body, track.rotations(0));

  // Orientation and path depend on each other through the momentum: repeat.
  const authored = air.map((f) => ({ ...f.local, hips: f.local.hips.clone() }));
  const pushing = Array.from({ length: n + 1 }, (_, k) => track.rotations(when.plant + k * dt));
  const times = [...pushing.slice(0, n).map((_, k) => (k - n) * dt), ...air.map((f) => f.t - air[0].t)];
  soften([...pushing.slice(0, n), ...authored], times, UPPER, AVERAGE);
  Object.assign(pushing[n], { ...authored[0], hips: pushing[n].hips });
  const stance: Frame[] = pushing.map((own, k) => ({
    t: when.plant + k * dt,
    local: { ...own, hips: own.hips.clone() },
    hips: end.clone(),
    flight: -1,
  }));
  const wanted = stance.map((f) => f.local.hips.clone());
  let momentum = new THREE.Vector3();
  angularMomentum(body, air).forEach((h, k) => momentum.addScaledVector(h, (air[k + 1].t - air[k].t) / T));
  let push = null as unknown as Push;
  let path: Path = { at: [], spot: new THREE.Vector2(), speed: [0, 0] };
  let feet: Contact[] = [];
  const headingAt = (t: number) => track.value("heading", t);
  const rolls = leavingRolls(skel, authored[0]);

  for (let round = 0; round < 5; round++) {
    // What the push has to deliver.
    const speed = landing.clone().sub(end).divideScalar(T).add(new THREE.Vector3(0, (G * T) / 2, 0));
    push = pushOff(still ? standing : null, spec.fall ?? -0.7, spec.low ?? 0.27, end.y, speed.y, n, dt);
    path = overFoot(push, dt, momentum, end, speed, spec);
    feet = pushingFeet(spec, when, path.spot, headingAt);
    stance.forEach((f, k) => {
      const turned = f.local.hips.clone();
      f.local = { ...pushing[k], hips: turned };
      for (const side of LR) for (const bone of [LEGS[side].up, LEGS[side].lo, LEGS[side].foot] as const) f.local[bone] = pushing[k][bone].clone();
      const c = new THREE.Vector3(path.at[k][0], push.ys[k][0], path.at[k][1]);
      const free = freeLeg(spec);
      settleBody(body, skel, f, c, feet.map((x) => footOn(body, x, f.t, headingAt, rolls, when.off)), free, null);
    });
    blendLegs(air, authored, stance[n].local, feet);
    const all = [...stance.slice(0, n), ...air];
    if (round === 4) break;
    all.forEach((f, k) => {
      if (k < n) f.local.hips.copy(wanted[k]);
      else f.local.hips.copy(within(authored[k - n].hips, f.local.hips, drift((k - n) / (air.length - 1), kicks[k - n])));
    });
    momentum = conserve(body, all, all.map((f, k) => Math.max(kicks[k - n] ?? 0, 1.2 * (1 - smooth(0, POISE, Math.abs(f.t - when.off))))), [
      ...push.share.slice(0, n).map((s, k) => (s + push.share[k + 1]) / 2),
      ...air.slice(1).map(() => 1),
    ]);
    if (round === 3) soften(all.map((f) => f.local), times, ["hips"], STEADY);
    stance[n].local.hips.copy(air[0].local.hips);
    // The body leaves the floor when the legs are straight: no higher than they reach.
    end.y = Math.min(end.y, reachable(body, skel, stance[n], feet.map((x) => footOn(body, x, when.off, headingAt, rolls, when.off)), end));
  }

  air[0].local = stance[n].local;
  air[0].hips.copy(stance[n].hips);
  if (spec.through) return rolled(body, [...handOver(body, spec.through.frames(body), stance[0]), ...stance.slice(0, n)]);
  const { frames: before, last } = approach(body, spec, track, 1 / fps, {
    frame: stance[0],
    at: path.at[0],
    speed: path.speed,
    height: push.ys[0],
    feet,
  });
  if (last)
    stance.slice(0, n).forEach((f, k) => {
      const trail = trailing(body, last, f.t, headingAt);
      const c = new THREE.Vector3(path.at[k][0], push.ys[k][0], path.at[k][1]);
      if (trail) settleBody(body, skel, f, c, feet.map((x) => footOn(body, x, f.t, headingAt, rolls, when.off)), freeLeg(spec), trail);
    });
  return rolled(body, [...before, ...stance.slice(0, n)]);
}

/** Seconds around the takeoff over which the arms, the trunk and the head go
 * over from the push to the flight, and how much is averaged at the takeoff. */
const FOLLOW = 0.12;
const AVERAGE = 0.035;
/** The same for the hips, which the legs would whip round as they straighten. */
const STEADY = 0.02;
const UPPER = BONES.filter((k) => /spine|neck|head|shoulder|arm/i.test(k) && !/hand/i.test(k));

/** Takes the jerk out of some bones at the takeoff (time 0). */
function soften(poses: Rotations[], times: number[], bones: readonly BoneKey[], most: number) {
  const near = times.flatMap((t, i) => (Math.abs(t) < FOLLOW ? [i] : []));
  const smoothed = near.map((i) => {
    const width = most * (1 - smooth(0.3 * FOLLOW, FOLLOW, Math.abs(times[i]))) + 1e-4;
    const weights = times.map((t) => Math.exp(-(((t - times[i]) / width) ** 2) / 2));
    return bones.map((bone) => {
      const own = poses[i][bone];
      const sum = new THREE.Vector4(0, 0, 0, 0);
      poses.forEach((p, j) => {
        if (weights[j] < 1e-3) return;
        const q = p[bone];
        sum.addScaledVector(new THREE.Vector4(q.x, q.y, q.z, q.w), weights[j] * Math.sign(q.dot(own) || 1));
      });
      return new THREE.Quaternion(sum.x, sum.y, sum.z, sum.w).normalize();
    });
  });
  near.forEach((i, n) => bones.forEach((bone, b) => (poses[i][bone] = smoothed[n][b])));
}

/** Furthest the orientation in the air may move from the authored one for the
 * next round to start from it (radians): the way off the floor may give, the
 * kicks and the way down to the landing have to stay where they are. */
const DRIFT = [0.6, 0.12];
const drift = (u: number, kick: number) => lerp(DRIFT[0], DRIFT[1], smooth(0.15, 0.55, u)) * (1 - kick);

/** The orientation `q`, or the closest to it that is no further than `most` away from `own`. */
const within = (own: THREE.Quaternion, q: THREE.Quaternion, most: number) =>
  own.clone().slerp(q, Math.min(1, most / Math.max(own.angleTo(q), 1e-6)));

/** Bends the toes of feet that stand on them. */
function rolled(body: Body, frames: Frame[]): Frame[] {
  const skel = makeSkeleton(body);
  for (const f of frames) {
    place(skel, f.local, f.hips);
    const rel = contactPositions(body, skel);
    for (const side of ["L", "R"] as const) bendToes(f.local, LEGS[side], worldQuat(skel[LEGS[side].foot]), rel[side].y);
  }
  return frames;
}

/** Turns and moves the frames of another trick so that it lands in `plant`, and
 * lets its last flight end in exactly that pose. */
function handOver(body: Body, frames: Frame[], plant: Frame): Frame[] {
  const skel = makeSkeleton(body);
  const com = (f: Frame) => {
    place(skel, f.local, f.hips);
    return centreOfMass(body, skel);
  };
  const facing = (f: Frame) => flattened(f.local.hips);
  const last = frames[frames.length - 1];
  const turn = facing(plant).multiply(facing(last).invert());
  for (const f of frames) {
    f.local.hips.premultiply(turn);
    f.hips.applyQuaternion(turn);
  }
  const move = com(plant).sub(com(last));
  const from = frames.filter((f) => f !== last && f.flight < 0).pop()!.t;
  const bones = Object.keys(last.local) as (keyof Rotations)[];
  const gap = bones.map((k) => plant.local[k].clone().multiply(last.local[k].clone().invert()));
  for (const f of frames) {
    const w = smooth(from, last.t, f.t);
    const at = com(f).add(new THREE.Vector3(move.x, move.y * w, move.z));
    bones.forEach((k, i) => f.local[k].premultiply(new THREE.Quaternion().slerp(gap[i], w)));
    f.hips.add(at.sub(com(f)));
    f.flight = -1;
  }
  return frames.slice(0, -1);
}

/** The frames of the steps that lead into a clip which starts, at `frames[0]`,
 * with a foot on the floor in the given pose. */
export function stepIn(body: Body, spec: StepIn, pose: Pose, frames: Frame[], fps: number): Frame[] {
  const skel = makeSkeleton(body);
  const com = (f: Frame) => {
    place(skel, f.local, f.hips);
    return centreOfMass(body, skel);
  };
  const [c, next] = [com(frames[0]), com(frames[3])];
  const speed = next.sub(c).divideScalar(frames[3].t - frames[0].t);
  place(skel, frames[0].local, frames[0].hips);
  const rel = contactPositions(body, skel);
  const feet = (["L", "R"] as const)
    .filter((side) => rel[side].y < 0.02)
    .map((side): Contact => {
      const f = new THREE.Vector3(0, 0, 1).applyQuaternion(flattened(worldQuat(skel[LEGS[side].foot])));
      return { side, t0: frames[0].t, t1: frames[0].t + 0.3, spot: rel[side].xz, yaw: Math.atan2(f.x, f.z) / DEG };
    });
  const track = keys(spec, arrival(spec.steps), pose);
  const { frames: before, last } = approach(body, spec, track, 1 / fps, {
    frame: frames[0],
    at: [c.x, c.z],
    speed: [speed.x, speed.z],
    height: [c.y, speed.y, 0],
    feet,
  });
  if (last) {
    const headingAt = (t: number) => track.value("heading", Math.min(t, frames[0].t));
    for (const f of frames) {
      const trail = trailing(body, last, f.t, headingAt);
      if (!trail) break;
      // The rest of the body stays as it is: its centre of mass and the planted foot.
      const planted = LEGS[last.side === "L" ? "R" : "L"];
      const own = legOf(f.local, last.side);
      const c = com(f);
      const [ankle, q] = [worldPos(skel[planted.foot]), worldQuat(skel[planted.foot])];
      for (let pass = 0; pass < 3; pass++) {
        follow(body, skel, f, trail, own);
        const off = com(f).sub(c);
        place(skel, f.local, f.hips.sub(off));
        placeFoot(body, skel, f.local, planted, ankle, q);
      }
      rolled(body, [f]);
    }
  }
  return rolled(body, before);
}

/** Highest the centre of mass gets at the takeoff with the feet still on their spots. */
function reachable(body: Body, skel: Skeleton, f: Frame, feet: Placed[], end: THREE.Vector3): number {
  place(skel, f.local, new THREE.Vector3());
  const c = centreOfMass(body, skel);
  const longest = (body.thigh + body.shin) * 0.996;
  return Math.min(
    ...feet.map(({ side, ankle }) => {
      const joint = worldPos(skel[LEGS[side].up]).sub(c);
      const across = Math.hypot(end.x + joint.x - ankle.x, end.z + joint.z - ankle.z);
      return ankle.y + Math.sqrt(Math.max(longest ** 2 - across ** 2, 0)) - joint.y;
    }),
  );
}

type Push = {
  /** Height, speed and acceleration of the centre of mass per frame. */
  ys: State[];
  /** Force of the floor (per kg), and the share of the momentum it has given so far. */
  force: number[];
  share: number[];
};

/** The push over its n frames, up to height y1 and speed v1. From a stand
 * (`from` is its height) the body first goes down and stops there; otherwise it
 * takes up a fall at speed `fall`, `low` metres below the takeoff. */
function pushOff(from: number | null, fall: number, low: number, y1: number, v1: number, n: number, dt: number): Push {
  const down = from === null ? 0 : n - Math.round(UPWARD / dt);
  const up = from === null ? pushed(fall, low, y1, v1, n, dt) : pushed(0, SQUAT, y1, v1, n - down, dt);
  const sinking = quintic([from ?? 0, 0, 0], up[0], down * dt);
  const ys = [...Array.from({ length: down }, (_, k) => sinking(k * dt)), ...up];
  const force = ys.map(([, , a]) => Math.max(a + G, 0));
  let sum = 0;
  const built = force.map((f, k) => (sum += k > down ? ((f + force[k - 1]) / 2) * dt : 0));
  return { ys, force, share: built.map((b) => b / sum) };
}

/** Height, speed and acceleration while the floor pushes: it takes the weight,
 * pushes hardest somewhere on the way and lets go. A later push starts from
 * higher up, so the moment follows from the height `low` below the takeoff. */
function pushed(v0: number, low: number, y1: number, v1: number, n: number, dt: number): State[] {
  const run = (late: number): State[] => {
    const hump = (u: number) => u ** late * (1 - u) ** (2.6 - late);
    const weight = (u: number) => G * lerp(1.1, 0.2, u);
    const mean = (f: (u: number) => number) => Array.from({ length: n }, (_, k) => f((k + 0.5) / n)).reduce((a, b) => a + b, 0) / n;
    const size = ((v1 - v0) / (n * dt) + G - mean(weight)) / mean(hump);
    const out: State[] = [];
    out[n] = [y1, v1, weight(1) - G];
    for (let k = n - 1; k >= 0; k--) {
      const [y, v] = out[k + 1];
      const middle = (k + 0.5) / n;
      const before = v - (weight(middle) + size * hump(middle) - G) * dt;
      out[k] = [y - ((v + before) / 2) * dt, before, weight(k / n) + size * hump(k / n) - G];
    }
    return out;
  };
  let [early, late] = [0.7, 1.85];
  for (let i = 0; i < 12; i++) {
    const mid = (early + late) / 2;
    if (y1 - run(mid)[0][0] > low) early = mid;
    else late = mid;
  }
  return run(late);
}

/** Height of the centre of mass while standing. */
function standHeight(body: Body, local: Rotations): number {
  const skel = makeSkeleton(body);
  place(skel, local, new THREE.Vector3());
  const rel = contactPositions(body, skel);
  return centreOfMass(body, skel).y - Math.min(rel.L.y, rel.R.y);
}

const freeLeg = (spec: RunUp): Side[] => (spec.off === "both" ? [] : [spec.off === "L" ? "R" : "L"]);

/** The upper body, the hips and the free leg from standing still to the plant. */
function keys(spec: StepIn, plant: number, planted: Pose): PoseTrack {
  const track = new PoseTrack();
  const path = (t: number) => pathYaw(spec, t / plant);
  const quick = clamp(spec.speed / 3);
  const start = spec.steps.length ? (spec.steps[0].yaw ?? path(0)) : (planted.heading ?? 0);
  track.at(0, { ...DEFAULTS, heading: start, "armL.el": 8, "armR.el": 8, "armL.elbow": 16, "armR.elbow": 16 });
  let t = STAND;
  spec.steps.forEach((s, k) => {
    const next = t + s.time;
    const k01 = (k + 1) / spec.steps.length;
    const a = lerp(0.35, 1, k01) * (0.4 + 0.8 * quick);
    const [front, back] = s.foot === "L" ? (["armR", "armL"] as const) : (["armL", "armR"] as const);
    // The arms swing against the legs: furthest as the foot comes down.
    track.at(t, {
      [`${front}.el`]: 38 * a,
      [`${front}.az`]: front === "armL" ? -8 : 8,
      [`${front}.elbow`]: lerp(20, 85, a),
      [`${back}.el`]: -42 * a,
      [`${back}.az`]: back === "armL" ? -14 : 14,
      [`${back}.elbow`]: lerp(18, 70, a),
      torsoTwist: (s.foot === "L" ? 13 : -13) * a,
      bend: 4 + 6 * a,
      pitch: 3 + 7 * a,
    });
    track.at((t + next) / 2, { heading: s.yaw ?? path((t + next) / 2), ...s.pose });
    t = next;
  });
  track.at(plant, { ...DEFAULTS, ...planted });
  return track;
}

/** Direction of the path at a share of the way to the plant. */
const pathYaw = (spec: StepIn, u: number) => spec.direction - (spec.curve ?? 0) * (1 - clamp(u)) ** 1.3;

type Path = { at: Vec2[]; spot: THREE.Vector2; speed: Vec2 };

/** The horizontal path of the centre of mass over the pushing feet that gives
 * the body its turning, integrated backwards from the takeoff. */
function overFoot(
  { ys, force, share }: Push,
  dt: number,
  momentum: THREE.Vector3,
  end: THREE.Vector3,
  speed: THREE.Vector3,
  spec: RunUp,
): Path {
  const still = fromStand(spec);
  const n = ys.length - 1;
  const rate = share.map((_, k) => (share[Math.min(k + 1, n)] - share[Math.max(k - 1, 0)]) / (dt * (k === 0 || k === n ? 1 : 2)));
  /** Runs one axis back from (x, v) at the takeoff over a pressure point `press`. */
  const back = (x: number, v: number, torque: number, press: (u: number) => number) => {
    const xs = new Array<number>(n + 1);
    const vs = new Array<number>(n + 1);
    xs[n] = x;
    vs[n] = v;
    for (let k = n; k > 0; k--) {
      const acc = (i: number, at: number) => ((at - press(i / n)) * force[i] + torque * rate[i]) / ys[i][0];
      const a1 = acc(k, xs[k]);
      const guess = xs[k] - vs[k] * dt + (a1 * dt * dt) / 2;
      const a0 = acc(k - 1, guess);
      vs[k - 1] = vs[k] - ((a0 + a1) / 2) * dt;
      xs[k - 1] = xs[k] - ((vs[k] + vs[k - 1]) / 2) * dt;
    }
    return { xs, vs };
  };
  // The pressure moves between heel and toes; how much is free when starting from a stand.
  const shift = (u: number) => Math.sin(Math.PI * clamp(u * 1.15)) ** 2;
  const goal = spec.speed;
  const dir = heading(spec.direction);
  const spot = new THREE.Vector2();
  const axes = ([0, 1] as const).map((axis) => {
    const at = axis === 0 ? end.x : end.z;
    const v = axis === 0 ? speed.x : speed.z;
    const torque = axis === 0 ? momentum.z : -momentum.x;
    const base = back(at, v, torque, () => 0);
    const foot = back(0, 0, 0, () => 1);
    if (!still) {
      let s = (goal * dir[axis] - base.vs[0]) / foot.vs[0];
      s = at + clamp(s - at, -LEAN_OUT, LEAN_OUT);
      if (axis === 0) spot.x = s;
      else spot.y = s;
      return { xs: base.xs.map((x, k) => x + s * foot.xs[k]), v: base.vs[0] + s * foot.vs[0] };
    }
    const rock = back(0, 0, 0, shift);
    // Standing still over the feet: no speed and the weight above them.
    const [a, b, c, d] = [foot.vs[0], rock.vs[0], foot.xs[0] - 1, rock.xs[0]];
    const [e, f] = [-base.vs[0], -base.xs[0]];
    const det = a * d - b * c;
    const s = (e * d - b * f) / det;
    const r = (a * f - e * c) / det;
    if (axis === 0) spot.x = s;
    else spot.y = s;
    return { xs: base.xs.map((x, k) => x + s * foot.xs[k] + r * rock.xs[k]), v: 0 };
  });
  return { at: axes[0].xs.map((x, k) => [x, axes[1].xs[k]]), spot, speed: [axes[0].v, axes[1].v] };
}

/** Where the pressure is under a foot, ahead of (or behind) its ball. */
const PRESSURE = -0.03;

/** The contacts of the feet that push off, around the point the force comes from. */
function pushingFeet(spec: RunUp, when: Moments, centre: THREE.Vector2, headingAt: (t: number) => number): Contact[] {
  const from = headingAt(when.plant);
  const turn = headingAt(when.off) - from;
  const lead = Math.sign(turn) * Math.min(Math.abs(turn) / 2, PIVOT);
  const yaw = from + lead;
  const fwd = heading(yaw);
  const ball = centre.clone().add(new THREE.Vector2(...fwd).multiplyScalar(-PRESSURE));
  const side = (s: Side, dx: number, dz: number): Contact => ({
    side: s,
    t0: when.plant,
    t1: when.off,
    spot: ball.clone().add(new THREE.Vector2(fwd[1] * dx + fwd[0] * dz, -fwd[0] * dx + fwd[1] * dz)),
    yaw: yaw + (s === "L" ? 6 : -6),
  });
  if (spec.off !== "both") return [side(spec.off, 0, 0)];
  const [half, ahead] = spec.stance ?? [0.12, 0];
  return [side("L", half, ahead / 2), side("R", -half, -ahead / 2)];
}

type Placed = { side: Side; ankle: THREE.Vector3; q: THREE.Quaternion; knee: number };

/** How each foot is rolled over its toes in the pose of the takeoff. */
function leavingRolls(skel: Skeleton, leaving: Rotations): Record<Side, THREE.Quaternion> {
  place(skel, leaving, new THREE.Vector3());
  const roll = (side: Side) => {
    const own = worldQuat(skel[LEGS[side].foot]);
    return flattened(own).invert().multiply(own);
  };
  return { L: roll("L"), R: roll("R") };
}

/** A foot on the floor: flat, then rolling up over the ball before it leaves
 * (at the takeoff `off` the way the pose has it), and turning on the ball when
 * the hips turn far. */
function footOn(
  body: Body,
  c: Contact,
  t: number,
  headingAt: (t: number) => number,
  rolls: Record<Side, THREE.Quaternion> | null,
  off: number,
): Placed {
  const twist = headingAt(t) - c.yaw;
  const start = headingAt(Math.max(c.t0, 0)) - c.yaw;
  const limit = Math.max(PIVOT, Math.abs(start));
  const yaw = c.yaw + Math.sign(twist) * Math.max(Math.abs(twist) - limit, 0);
  const span = c.t1 - Math.max(c.t0, 0);
  const u = clamp((t - Math.max(c.t0, 0)) / span);
  let q: THREE.Quaternion;
  if (rolls && Math.abs(c.t1 - off) < 1e-6) {
    q = rotY(yaw).multiply(new THREE.Quaternion().slerp(rolls[c.side], smooth(0.5, 1, u)));
  } else {
    const lift = c.t0 < 0 ? smooth(0.55, 1, u) * 38 : smooth(0.5, 1, u) * 48;
    q = rotY(yaw).multiply(rotX(lift));
  }
  const pivot = new THREE.Vector3(...body.contacts[c.side].pivot).applyQuaternion(q);
  const ankle = new THREE.Vector3(c.spot.x - pivot.x, -soleBelow(body, c.side, q), c.spot.y - pivot.z);
  return { side: c.side, ankle, q, knee: (yaw + headingAt(t)) / 2 };
}

/** A leg on its way from its last step, `w` of the way, to where the pose has it. */
type Trail = { foot: Placed; w: number };

/** Seconds that leg takes for it. */
const SWING = 0.16;

const legOf = (local: Rotations, side: Side) => {
  const { up, lo, foot } = LEGS[side];
  return [up, lo, foot].map((bone) => local[bone].clone());
};

/** The leg that did the last step, some time after its foot has started to leave. */
function trailing(body: Body, last: Contact, t: number, headingAt: (t: number) => number): Trail | null {
  const w = smooth(last.t1, last.t1 + SWING, t);
  return w < 1 ? { foot: footOn(body, last, Math.min(t, last.t1), headingAt, null, -1), w } : null;
}

/** Brings the leg from its last step into its `own` pose, with the hips where they are. */
function follow(body: Body, skel: Skeleton, { local, hips }: Frame, { foot: { side, ankle, q, knee }, w }: Trail, own: THREE.Quaternion[]) {
  const { up, lo, foot } = LEGS[side];
  local[up].copy(local.hips).invert().multiply(rotY(knee));
  place(skel, local, hips);
  placeFoot(body, skel, local, LEGS[side], ankle, q);
  [up, lo, foot].forEach((bone, i) => local[bone].slerp(own[i], w));
  if (w === 0) return;
  place(skel, local, hips);
  const above = CLEAR * smooth(0, 0.1, w) - contactPositions(body, skel)[side].y;
  if (above <= 0) return;
  const at = worldPos(skel[foot]);
  placeFoot(body, skel, local, LEGS[side], at.setY(at.y + above), worldQuat(skel[foot]));
}

/** Close enough for the centre of mass (metres). */
const CLOSE = 2e-5;

/** Puts the hips where the centre of mass is at `c` with the feet where they belong. */
function settleBody(body: Body, skel: Skeleton, f: Frame, c: THREE.Vector3, feet: Placed[], free: Side[], trail: Trail | null) {
  const { local } = f;
  const own = trail && legOf(local, trail.foot.side);
  for (let pass = 0; pass < 5; pass++) {
    place(skel, local, f.hips);
    const off = c.clone().sub(centreOfMass(body, skel));
    if (pass > 0 && off.length() < CLOSE) break;
    f.hips.add(off);
    keepWithinReach(body, f.hips, local.hips, feet.map((p) => ({ leg: LEGS[p.side], target: p.ankle })));
    const pelvis = local.hips.clone().invert();
    for (const p of feet) {
      // The knee points between where the foot and where the hips face.
      local[LEGS[p.side].up].copy(pelvis).multiply(rotY(p.knee));
      place(skel, local, f.hips);
      placeFoot(body, skel, local, LEGS[p.side], p.ankle, p.q);
    }
    if (trail && own) follow(body, skel, f, trail, own);
    place(skel, local, f.hips);
    const rel = contactPositions(body, skel);
    for (const side of free) {
      if (side === trail?.foot.side || rel[side].y > CLEAR) continue;
      const foot = skel[LEGS[side].foot];
      placeFoot(body, skel, local, LEGS[side], worldPos(foot).setY(worldPos(foot).y + CLEAR - rel[side].y), worldQuat(foot));
    }
  }
}

/** Seconds around the takeoff in which the body keeps the lean of the takeoff pose. */
const POISE = 0.12;
/** A foot passing over the floor stays this far above it (metres). */
const CLEAR = 0.025;
/** Seconds the pushing legs take from where the push left them to the poses of the flight. */
const RELEASE = 0.14;

/** Lets the legs that pushed off flow into the authored poses of the flight. */
function blendLegs(air: Frame[], authored: Rotations[], leaving: Rotations, feet: Contact[]) {
  air.forEach((f, k) => {
    f.local = { ...authored[k], hips: f.local.hips };
    const w = 1 - smooth(0, RELEASE, f.t - air[0].t);
    if (w <= 0) return;
    for (const { side } of feet) {
      const { up, lo, foot } = LEGS[side];
      for (const bone of [up, lo, foot] as const) {
        const gone = leaving[bone].clone().multiply(authored[0][bone].clone().invert());
        f.local[bone] = new THREE.Quaternion().slerp(gone, w).multiply(authored[k][bone]);
      }
    }
  });
}

/** What the steps lead into: the frame in which the last foot comes down, the
 * place, speed and height of the centre of mass then, and the feet on the floor. */
type Arrival = { frame: Frame; at: Vec2; speed: Vec2; height: State; feet: Contact[] };

/** The frames before the last foot comes down, and the other foot's last step
 * if it goes on from there into the pose. */
function approach(body: Body, spec: StepIn, track: PoseTrack, step: number, into: Arrival): { frames: Frame[]; last: Contact | null } {
  const skel = makeSkeleton(body);
  const standing = standHeight(body, track.rotations(0));
  const headingAt = (t: number) => track.value("heading", t);
  const T = arrival(spec.steps);
  const n = Math.round(T / step);
  const dt = T / n;
  const incoming = Math.hypot(...into.speed);
  const way = incoming > 0.05 ? Math.atan2(into.speed[0], into.speed[1]) / DEG : spec.direction;
  const bend = way - spec.direction;
  // Speed: gathered over the steps, all there when the last foot comes down.
  const pace = (t: number) => incoming * smooth(0.05, 0.96 * T, t);
  const xz: Vec2[] = [];
  xz[n] = into.at;
  for (let k = n - 1; k >= 0; k--) {
    const t = (k + 0.5) * dt;
    const d = heading(pathYaw(spec, t / T) + bend);
    const v = pace(t) * dt;
    xz[k] = [xz[k + 1][0] - d[0] * v, xz[k + 1][1] - d[1] * v];
  }
  const at = (t: number): Vec2 => {
    const x = clamp(t / dt, 0, n);
    const k = Math.min(Math.floor(x), n - 1);
    return [lerp(xz[k][0], xz[k + 1][0], x - k), lerp(xz[k][1], xz[k + 1][1], x - k)];
  };

  // Which foot is on the floor when and where.
  const contacts: Contact[] = [];
  const first = spec.steps[0]?.foot ?? "R";
  const across = (t: number, side: Side, half: number) => {
    const d = heading(headingAt(t));
    const s = side === "L" ? half : -half;
    return new THREE.Vector2(d[1] * s, -d[0] * s);
  };
  const c0 = new THREE.Vector2(...xz[0]).add(new THREE.Vector2(...heading(headingAt(0))).multiplyScalar(0.06));
  let down = STAND;
  if (spec.steps.length === 0) {
    for (const c of into.feet) contacts.push({ ...c, t0: -1 });
  } else {
    for (const side of ["L", "R"] as const) {
      contacts.push({ side, t0: -1, t1: side === first ? 0.45 * STAND : STAND + 0.07, spot: c0.clone().add(across(0, side, 0.1)), yaw: headingAt(0) + (side === "L" ? 8 : -8) });
    }
    spec.steps.forEach((s) => {
      const next = down + s.time;
      const air = s.air ?? lerp(-0.07, 0.05, clamp(pace(next) / 3));
      const t1 = next - air;
      const mid = (down + Math.min(t1, next)) / 2;
      const h = dt * 6;
      const acc = [0, 1].map((a) => (at(mid + h)[a] - 2 * at(mid)[a] + at(mid - h)[a]) / (h * h)) as Vec2;
      const spot = new THREE.Vector2(...at(mid)).addScaledVector(new THREE.Vector2(...acc), -0.09).add(across(mid, s.foot, TRACK));
      spot.add(new THREE.Vector2(...heading(headingAt(mid))).multiplyScalar(0.05));
      // The foot leaves the floor before the body is out of its reach.
      const { x, y } = spot;
      let off = t1;
      while (off > mid && Math.hypot(at(off)[0] - x, at(off)[1] - y) > STRIDE) off -= dt;
      contacts.push({ side: s.foot, t0: down, t1: off, spot, yaw: headingAt(mid) + (s.foot === "L" ? 6 : -6) });
      down = next;
    });
    contacts.push(...into.feet);
  }
  const ends = LR.map((side) => contacts.filter((c) => c.side === side).pop()!);
  const last = ends.find((c) => c.t0 < T - 1e-6) ?? null;

  const height = bounce(contacts, standing, T, into.height);

  // The body as the last foot comes down was turned by the push: lead into it.
  const turned = into.frame.local.hips.clone().multiply(track.rotations(T).hips.invert());
  const frames: Frame[] = [];
  const hips = into.frame.hips.clone();
  for (let k = n - 1; k >= 0; k--) {
    const t = k * dt;
    const local = track.rotations(t);
    local.hips.premultiply(new THREE.Quaternion().slerp(turned, smooth(T - 0.35, T, t)));
    const c = new THREE.Vector3(xz[k][0], height(t), xz[k][1]);
    const f: Frame = { t, local, hips, flight: -1 };
    const trail = last && t > last.t1 ? trailing(body, last, t, headingAt) : null;
    const sides = LR.filter((side) => side !== trail?.foot.side);
    settleBody(body, skel, f, c, sides.map((side) => legAt(body, contacts, side, t, headingAt)), [], trail);
    f.hips = hips.clone();
    frames.unshift(f);
  }
  return { frames, last };
}

/** How far below standing the body is when a foot comes down (metres), and how
 * fast it sinks then (m/s) besides what it falls after a hop. */
const LOWER = 0.055;
const SINKING = 0.25;

/** Height of the centre of mass during the steps: every foot pushes it up into
 * the next step, just hard enough to come down there at the right height. */
function bounce(contacts: Contact[], standing: number, T: number, [y1, v1]: State): (t: number) => number {
  const downs = contacts.filter((c) => c.t0 > 0).map(({ t0, t1 }) => ({ t0, t1 }));
  const starts = downs.map((c) => c.t0).filter((t) => t < T - 1e-6);
  if (starts.length === 0) {
    const sink = quintic([standing, 0, 0], [y1, v1, 0], T);
    return (t) => sink(t)[0];
  }
  const state = (k: number): [number, number] => {
    if (k === starts.length) return [y1, v1];
    const air = k > 0 ? Math.max(starts[k] - downs[k - 1].t1, 0) : 0;
    return [standing - LOWER, -SINKING - (G * air) / 2];
  };
  const [h0, w0] = state(0);
  const lean = quintic([standing, 0, 0], [h0, w0, -0.6 * G], starts[0]);
  const steps = starts.map((from, k) => {
    const [y, v] = state(k);
    const [yn, vn] = state(k + 1);
    const span = (starts[k + 1] ?? T) - from;
    const c = Math.min(downs[k].t1 - from, span);
    // Force x(1 - x)(a + b(2x - 1)) while the foot is down: a and b give the
    // impulse and when it comes, which decide the speed and the height at the end.
    const impulse = vn - v + G * span;
    const rise = yn - y - v * span + (G * span * span) / 2;
    const a = (6 * impulse) / c;
    // rise = impulse (span - c / 2) - b c² / 60
    const b = ((impulse * (span - c / 2) - rise) * 60) / (c * c);
    return (t: number) => {
      const s = t - from;
      const x = Math.min(s / c, 1);
      const [x2, x3] = [x * x, x * x * x];
      const pushed = c * c * (a * (x3 / 6 - (x2 * x2) / 12) + b * ((x2 * x2) / 4 - (x2 * x3) / 10 - x3 / 6));
      const late = Math.max(s - c, 0) * impulse;
      return y + v * s - (G * s * s) / 2 + pushed + late;
    };
  });
  return (t) => {
    const k = starts.filter((from) => t >= from).length - 1;
    return k < 0 ? lean(t)[0] : steps[k](t);
  };
}

/** A leg during the approach: on the floor, or swinging through to its next place. */
function legAt(
  body: Body,
  contacts: Contact[],
  side: Side,
  t: number,
  headingAt: (t: number) => number,
): Placed {
  const own = contacts.filter((c) => c.side === side);
  const next = own.findIndex((c) => c.t0 > t);
  const from = own[next < 0 ? own.length - 1 : next - 1];
  if (next < 0 || t <= from.t1) return footOn(body, from, t, headingAt, null, -1);
  const a = footOn(body, from, from.t1, headingAt, null, -1);
  const t1 = own[next].t0;
  const b = footOn(body, own[next], t1, headingAt, null, -1);
  b.q.multiply(rotX(-6));
  b.ankle.y += 0.01;
  const u = clamp((t - from.t1) / Math.max(t1 - from.t1, 1e-3));
  const s = smooth(0, 1, u);
  const ankle = a.ankle.clone().lerp(b.ankle, s);
  const far = Math.hypot(b.ankle.x - a.ankle.x, b.ankle.z - a.ankle.z);
  const lift = 0.05 + 0.2 * clamp(far / 1.3);
  ankle.y += lift * Math.sin(Math.PI * u ** 0.8);
  const q = a.q.clone().slerp(b.q, s);
  q.multiply(rotX(38 * clamp(far / 1.1) * Math.sin(Math.PI * clamp(u * 1.25)) ** 1));
  return { side, ankle, q, knee: lerp(a.knee, b.knee, s) };
}
