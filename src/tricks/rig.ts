import * as THREE from "three";
import { mixamoBoneName } from "./authoring";
import {
  BONES,
  EFFECTORS,
  applyRotations,
  contactPositions,
  makeSkeleton,
  type Body,
  type Effector,
  type Rotations,
  type Touch,
} from "./body";
import { RECOVERY, solveMotion, type Frame } from "./motion";

/* Semantic rig for authoring tricking motion.
 *
 * Instead of raw per-bone Euler keys (see authoring.ts), a trick is written as
 * sparse keyframes on *semantic channels* (hip heading / pitch / roll / twist,
 * leg elevation & azimuth, elbow flex, ...). Channels are interpolated with a
 * monotone cubic (no overshoot) and sampled densely into quaternion tracks, so
 * large rotations never take the short way round and motion is smooth.
 *
 * The rig also solves hip translation from contact constraints:
 *   - `pin(effector, t0, t1)` keeps a foot (or hand) planted on the floor,
 *     so the character pivots around it instead of skating. A pin only takes
 *     hold once its effector is actually on the floor: until then the foot or
 *     hand that was planted stays planted, and outside every pin the lowest
 *     contact is kept in place;
 *   - `flight(t0, t1, {travel})` makes the hips follow a ballistic parabola
 *     between the grounded takeoff and landing heights;
 *   - outside flights the lowest contact point (feet, optionally hands) is
 *     kept on the floor, so limbs never sink through it.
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

const DEFAULTS: Record<Channel, number> = {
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

const DEG = Math.PI / 180;
/** A foot or hand must come this close to the floor (metres) to be planted,
 * and stays planted until it rises above HOLD (a little hysteresis, so a
 * contact is not dropped for a frame while the weight shifts). */
const TOUCH = 0.01;
const HOLD = 0.03;
/** Flights up to this long (seconds) keep their length; the rest is scaled. */
const SHORT_FLIGHT = 0.6;
const AIRTIME_SCALE = 0.62;
/** How drawn out the run-up is where it starts and where it ends in the takeoff. */
const CALM = 1.45;
const RUSH = 0.8;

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

type Pin = { effector: Effector; t0: number; t1: number };
type Flight = { t0: number; t1: number; travel: [number, number] };

export class Rig {
  readonly duration: number;
  private keys = new Map<Channel, Key[]>();
  private pins: Pin[] = [];
  private flights: Flight[] = [];
  private fps: number;
  private handsTouch: boolean;
  private timeline: { authored: number; clip: number }[] = [];

  constructor(duration: number, opts: { fps?: number; hands?: boolean } = {}) {
    this.duration = duration;
    this.fps = opts.fps ?? 120;
    this.handsTouch = opts.hands ?? false;
  }

  /** Key every channel at u=0 (defaults overridden by `pose`), so nothing
   * holds a later key's value during the opening stance. */
  start(pose: Pose = {}): this {
    return this.at(0, { ...DEFAULTS, ...pose });
  }

  /** Key several channels at normalized time u (0..1 of the clip). */
  at(u: number, pose: Pose): this {
    const t = u * this.duration;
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

  /** Keep an effector planted between normalized times u0..u1. */
  pin(effector: Effector, u0: number, u1: number): this {
    this.pins.push({ effector, t0: u0 * this.duration, t1: u1 * this.duration });
    return this;
  }

  /** Ballistic phase between normalized times u0..u1 travelling [dx, dz] metres.
   * Several of them are given in the order they happen. */
  flight(u0: number, u1: number, opts: { travel?: [number, number] } = {}): this {
    this.flights.push({
      t0: u0 * this.duration,
      t1: u1 * this.duration,
      travel: opts.travel ?? [0, 0],
    });
    return this;
  }

  value(ch: Channel, t: number): number {
    const list = this.keys.get(ch);
    return list ? sampleCurve(list, t) : DEFAULTS[ch];
  }

  /** Local rotation of every bone at time t (seconds). */
  localRotations(t: number): Rotations {
    const v = (ch: Channel) => this.value(ch, t);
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

  /** Seconds a flight takes in the clip. Authored airtimes are drawn out so that
   * the poses have room; a body thrown that long would rise over a metre, so
   * they are brought back to what a tricker reaches (0.6 to 0.9 s). */
  private airtime(f: Flight): number {
    const T = f.t1 - f.t0;
    return T <= SHORT_FLIGHT ? T : SHORT_FLIGHT + (T - SHORT_FLIGHT) * AIRTIME_SCALE;
  }

  /** Clip time (seconds) of an authored time: the run-up starts slowly and
   * gathers speed towards the first takeoff, and flights get their airtime. */
  private tempo(t: number): number {
    let out = t;
    const first = this.flights[0]?.t0 ?? 0;
    if (first > 0) {
      const x = Math.min(1, t / first);
      out += first * x * (CALM - 1 + ((RUSH - CALM) * x) / 2);
    }
    for (const f of this.flights) {
      const cut = f.t1 - f.t0 - this.airtime(f);
      out -= cut * Math.min(1, Math.max(0, (t - f.t0) / (f.t1 - f.t0)));
    }
    return round6(out);
  }

  /** Clip time (seconds) of a normalized authoring time in the built clip. */
  clipTime(u: number): number {
    const t = u * this.duration;
    const k = this.timeline.findIndex((x) => x.authored >= t - 1e-6);
    const b = this.timeline[k];
    const a = this.timeline[Math.max(k - 1, 0)];
    const s = b.authored > a.authored ? Math.min(1, (t - a.authored) / (b.authored - a.authored)) : 1;
    return a.clip + (b.clip - a.clip) * s;
  }

  /** Length of the built clip: the action plus the recovery after it, rounded
   * up to a twentieth of a second. */
  get clipDuration(): number {
    return round6(Math.ceil((this.tempo(this.duration) + RECOVERY) * 20 - 1e-6) / 20);
  }

  /** The clip for a body of these measures. */
  build(name: string, body: Body): THREE.AnimationClip {
    const authored = this.sampleTimes();
    const frames = this.contactFrames(authored, body);
    const flights = this.flights.map((f) => ({ t0: this.tempo(f.t0), t1: this.tempo(f.t1) }));
    const plants = this.pins.flatMap(({ effector, t0, t1 }) =>
      effector === "handL" || effector === "handR" ? [{ hand: effector, t0: this.tempo(t0), t1: this.tempo(t1) }] : [],
    );
    solveMotion(body, frames, flights, { plants, fps: this.fps, end: this.clipDuration });

    this.timeline = authored.map((t, i) => ({ authored: t, clip: frames[i].t }));

    const times = frames.map((f) => f.t);
    const tracks: THREE.KeyframeTrack[] = BONES.map(
      (k) =>
        new THREE.QuaternionKeyframeTrack(
          `${mixamoBoneName(k)}.quaternion`,
          times.slice(),
          frames.flatMap((f) => f.local[k].toArray()),
        ),
    );
    tracks.push(
      new THREE.VectorKeyframeTrack(
        `${mixamoBoneName("hips")}.position`,
        times.slice(),
        frames.flatMap((f) => f.hips.toArray()),
      ),
    );
    return new THREE.AnimationClip(name, this.clipDuration, tracks);
  }

  /** The authored poses, with the hips placed so that contacts stay on the floor. */
  private contactFrames(times: number[], body: Body): Frame[] {
    const skel = makeSkeleton(body);
    const frames: Frame[] = [];
    const { flights } = this;

    let xz = new THREE.Vector2(0, 0);
    let y = 0;
    let planted = null as Effector | null;
    let anchor = new THREE.Vector2();
    let prevRel: Record<Effector, Touch> | null = null;
    let takeoff: THREE.Vector2 | null = null;

    for (const t of times) {
      const local = this.localRotations(t);
      applyRotations(skel, local);
      const rel = contactPositions(body, skel);

      const flight = flights.findIndex((f) => t > f.t0 + 1e-9 && t < f.t1 - 1e-9);
      if (flight >= 0) {
        // Only the ends matter here: solveMotion puts the body on its parabola.
        const f = flights[flight];
        takeoff ??= xz;
        const u = (t - f.t0) / (f.t1 - f.t0);
        xz = new THREE.Vector2(takeoff.x + f.travel[0] * u, takeoff.y + f.travel[1] * u);
        planted = null;
      } else {
        // Touchdown sample: finish the flight's travel exactly before planting.
        const ended = flights.find((f) => Math.abs(t - f.t1) < 1e-9);
        if (ended && takeoff) {
          xz = new THREE.Vector2(takeoff.x + ended.travel[0], takeoff.y + ended.travel[1]);
        }
        takeoff = null;
        const lowest = rel[this.lowestEffector(rel)].y;
        y = -lowest;
        // Keep one planted foot or hand fixed: the pinned one once it touches,
        // otherwise the one already planted while it stays down, otherwise the lowest.
        const pinned = this.pins.find((p) => t >= p.t0 - 1e-9 && t <= p.t1 + 1e-9)?.effector ?? null;
        const effector: Effector =
          pinned && this.canTouch(pinned) && rel[pinned].y - lowest <= (pinned === planted ? HOLD : TOUCH)
            ? pinned
            : planted && rel[planted].y - lowest <= HOLD
              ? planted
              : this.lowestEffector(rel);
        if (effector !== planted) anchor = xz.clone().add(prevRel ? prevRel[effector].xz : rel[effector].xz);
        xz = anchor.clone().sub(rel[effector].xz);
        planted = effector;
      }
      prevRel = rel;
      frames.push({ t: this.tempo(t), local, hips: new THREE.Vector3(xz.x, y, xz.y), flight });
    }
    return frames;
  }

  private sampleTimes(): number[] {
    const set = new Set<number>();
    const n = Math.round(this.duration * this.fps);
    for (let i = 0; i <= n; i++) set.add(round6((this.duration * i) / n));
    for (const list of this.keys.values()) for (const k of list) set.add(round6(k.t));
    for (const p of this.pins) {
      set.add(round6(p.t0));
      set.add(round6(p.t1));
    }
    for (const f of this.flights) {
      set.add(round6(f.t0));
      set.add(round6(f.t1));
    }
    return Array.from(set)
      .filter((t) => t >= 0 && t <= this.duration)
      .sort((a, b) => a - b);
  }

  private canTouch(e: Effector): boolean {
    return this.handsTouch || e === "L" || e === "R";
  }

  private lowestEffector(rel: Record<Effector, Touch>): Effector {
    let best: Effector = "L";
    for (const e of EFFECTORS) if (this.canTouch(e) && rel[e].y < rel[best].y) best = e;
    return best;
  }
}

const AX = new THREE.Vector3(1, 0, 0);
const AY = new THREE.Vector3(0, 1, 0);
const AZ = new THREE.Vector3(0, 0, 1);
const rotX = (deg: number) => new THREE.Quaternion().setFromAxisAngle(AX, deg * DEG);
const rotY = (deg: number) => new THREE.Quaternion().setFromAxisAngle(AY, deg * DEG);
const rotZ = (deg: number) => new THREE.Quaternion().setFromAxisAngle(AZ, deg * DEG);
const eulerQ = (x: number, y: number, z: number) =>
  new THREE.Quaternion().setFromEuler(new THREE.Euler(x * DEG, y * DEG, z * DEG, "XYZ"));
const round6 = (x: number) => Math.round(x * 1e6) / 1e6;
