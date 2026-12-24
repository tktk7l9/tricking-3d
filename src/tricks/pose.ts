import * as THREE from "three";
import { BONES, type Rotations } from "./body";

/* The semantic channels a pose is written in, and the curves between keys.
 *
 * Conventions (character at origin facing +Z, +X is the character's left):
 *   heading  yaw about world Y, positive = turning left (counter-clockwise
 *            seen from above). The whole catalogue is modelled for a
 *            left-twisting (counter-clockwise) tricker.
 *   pitch    rotation about the heading frame's X: positive = head forward /
 *            front flip, negative = back flip.
 *   roll     rotation about the body's Z: positive tips the head toward the
 *            character's right, negative toward the left.
 *   twist    rotation about the body's own long axis (applied innermost).
 *   tilt/spin  rotation `spin` about an axis tilted `tilt` degrees forward
 *            from vertical (raiz-style off-axis spins).
 *   legs     el = hip flexion (0 straight down, 90 thigh horizontal forward,
 *            negative = behind), az = horizontal direction of the thigh
 *            (0 forward, +90 out to the character's left, -90 to the right),
 *            turn = rotation about the thigh, knee = flexion (shin back),
 *            foot = plantar flexion (toes down).
 *   arms     el = 0 hanging, 90 horizontal, 180 overhead; az as for legs
 *            (+90 = out to the left side); elbow = flexion (hand toward the
 *            shoulder's front).
 */

export type Channel =
  | "heading"
  | "pitch"
  | "roll"
  | "twist"
  | "tilt"
  | "spin"
  | "bend"
  | "side"
  | "torsoTwist"
  | "nod"
  | "turn"
  | "headTilt"
  | "L.az"
  | "L.el"
  | "L.turn"
  | "L.knee"
  | "L.foot"
  | "R.az"
  | "R.el"
  | "R.turn"
  | "R.knee"
  | "R.foot"
  | "armL.az"
  | "armL.el"
  | "armL.turn"
  | "armL.elbow"
  | "armR.az"
  | "armR.el"
  | "armR.turn"
  | "armR.elbow";

export type Pose = Partial<Record<Channel, number>>;

export const DEFAULTS: Record<Channel, number> = {
  heading: 0,
  pitch: 0,
  roll: 0,
  twist: 0,
  tilt: 0,
  spin: 0,
  bend: 0,
  side: 0,
  torsoTwist: 0,
  nod: 0,
  turn: 0,
  headTilt: 0,
  "L.az": 0,
  "L.el": 0,
  "L.turn": 0,
  "L.knee": 0,
  "L.foot": 0,
  "R.az": 0,
  "R.el": 0,
  "R.turn": 0,
  "R.knee": 0,
  "R.foot": 0,
  "armL.az": 90,
  "armL.el": 10,
  "armL.turn": 0,
  "armL.elbow": 10,
  "armR.az": -90,
  "armR.el": 10,
  "armR.turn": 0,
  "armR.elbow": 10,
};

export const CHANNELS = Object.keys(DEFAULTS) as Channel[];

const DEG = Math.PI / 180;

type Key = { t: number; v: number };

/** Monotone cubic (Fritsch–Carlson) interpolation; holds the end values outside the keys. */
export function sampleCurve(keys: Key[], t: number): number {
  const n = keys.length;
  if (t <= keys[0].t) return keys[0].v;
  if (t >= keys[n - 1].t) return keys[n - 1].v;
  let i = 0;
  while (keys[i + 1].t < t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const h = b.t - a.t;
  const d = (b.v - a.v) / h;
  const slopeAt = (j: number): number => {
    if (j === 0 || j === n - 1) return d;
    const d0 = (keys[j].v - keys[j - 1].v) / (keys[j].t - keys[j - 1].t);
    const d1 = (keys[j + 1].v - keys[j].v) / (keys[j + 1].t - keys[j].t);
    if (d0 * d1 <= 0) return 0;
    return (d0 + d1) / 2;
  };
  let m0 = slopeAt(i);
  let m1 = slopeAt(i + 1);
  // Fritsch–Carlson limiter keeps the segment monotone (no overshoot).
  const alpha = m0 / d;
  const beta = m1 / d;
  const s = alpha * alpha + beta * beta;
  if (s > 9) {
    const tau = 3 / Math.sqrt(s);
    m0 = tau * alpha * d;
    m1 = tau * beta * d;
  }
  const u = (t - a.t) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * a.v +
    (u3 - 2 * u2 + u) * h * m0 +
    (-2 * u3 + 3 * u2) * b.v +
    (u3 - u2) * h * m1
  );
}

/** Keys on the semantic channels, sampled into the local rotation of every bone. */
export class PoseTrack {
  private keys = new Map<Channel, Key[]>();

  /** Key several channels at time t (seconds). */
  at(t: number, pose: Pose): this {
    for (const [ch, v] of Object.entries(pose) as [Channel, number][]) {
      const list = this.keys.get(ch) ?? [];
      const existing = list.find((k) => Math.abs(k.t - t) < 1e-6);
      if (existing) existing.v = v;
      else list.push({ t, v });
      list.sort((a, b) => a.t - b.t);
      this.keys.set(ch, list);
    }
    return this;
  }

  /** Times of every key. */
  times(): number[] {
    return Array.from(this.keys.values()).flatMap((list) => list.map((k) => k.t));
  }

  value(ch: Channel, t: number): number {
    const list = this.keys.get(ch);
    return list ? sampleCurve(list, t) : DEFAULTS[ch];
  }

  /** Every channel at time t. */
  pose(t: number): Pose {
    return Object.fromEntries(CHANNELS.map((ch) => [ch, this.value(ch, t)]));
  }

  /** Local rotation of every bone at time t (seconds). */
  rotations(t: number): Rotations {
    return rotationsOf((ch) => this.value(ch, t));
  }
}

/** Local rotation of every bone for the given values of the channels. */
export function rotationsOf(v: (ch: Channel) => number): Rotations {
  const out = {} as Rotations;
  for (const k of BONES) out[k] = new THREE.Quaternion();

  // hips: heading · tilted spin · pitch · roll · twist
  const tilt = v("tilt");
  out.hips
    .copy(rotY(v("heading")))
    .multiply(rotX(tilt))
    .multiply(rotY(v("spin")))
    .multiply(rotX(-tilt))
    .multiply(rotX(v("pitch")))
    .multiply(rotZ(v("roll")))
    .multiply(rotY(v("twist")));

  // torso spread over three vertebrae
  const bend = v("bend");
  const side = -v("side");
  const tw = v("torsoTwist");
  out.spine.copy(eulerQ(bend * 0.4, tw * 0.3, side * 0.4));
  out.spine1.copy(eulerQ(bend * 0.4, tw * 0.4, side * 0.4));
  out.spine2.copy(eulerQ(bend * 0.2, tw * 0.3, side * 0.2));
  out.neck.copy(eulerQ(v("nod") * 0.5, v("turn") * 0.4, -v("headTilt") * 0.4));
  out.head.copy(eulerQ(v("nod") * 0.5, v("turn") * 0.6, -v("headTilt") * 0.6));

  // legs
  for (const side of ["L", "R"] as const) {
    const up = side === "L" ? "leftUpLeg" : "rightUpLeg";
    const lo = side === "L" ? "leftLeg" : "rightLeg";
    const ft = side === "L" ? "leftFoot" : "rightFoot";
    out[up]
      .copy(rotY(v(`${side}.az`)))
      .multiply(rotX(-v(`${side}.el`)))
      .multiply(rotY(v(`${side}.turn`)));
    out[lo].copy(rotX(v(`${side}.knee`)));
    out[ft].copy(rotX(v(`${side}.foot`)));
  }

  // arms: rest direction is ±X, rotate it to hang down first
  for (const side of ["L", "R"] as const) {
    const arm = side === "L" ? "leftArm" : "rightArm";
    const fore = side === "L" ? "leftForeArm" : "rightForeArm";
    const sign = side === "L" ? 1 : -1;
    const name = side === "L" ? "armL" : "armR";
    out[arm]
      .copy(rotY(v(`${name}.az`)))
      .multiply(rotX(-v(`${name}.el`)))
      // The upper arm swings the short way from hanging, so the elbow keeps
      // folding to the front of the body wherever the arm points.
      .multiply(rotY(v(`${name}.turn`) - v(`${name}.az`)))
      .multiply(rotZ(-90 * sign));
    // The collarbone lifts and rolls with the arm, up to 30° when it is overhead.
    const raise = Math.max(0, Math.min(180, v(`${name}.el`)) - 30) * 0.2;
    const shoulder = out[side === "L" ? "leftShoulder" : "rightShoulder"].copy(rotZ(sign * raise));
    out[arm].premultiply(shoulder.clone().invert());
    out[fore].copy(rotY(-sign * v(`${name}.elbow`)));
  }
  return out;
}

const AX = new THREE.Vector3(1, 0, 0);
const AY = new THREE.Vector3(0, 1, 0);
const AZ = new THREE.Vector3(0, 0, 1);
const rotX = (deg: number) => new THREE.Quaternion().setFromAxisAngle(AX, deg * DEG);
const rotY = (deg: number) => new THREE.Quaternion().setFromAxisAngle(AY, deg * DEG);
const rotZ = (deg: number) => new THREE.Quaternion().setFromAxisAngle(AZ, deg * DEG);
const eulerQ = (x: number, y: number, z: number) =>
  new THREE.Quaternion().setFromEuler(new THREE.Euler(x * DEG, y * DEG, z * DEG, "XYZ"));
