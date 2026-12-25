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
  type Touch,
} from "./body";
import { RECOVERY, solveMotion, type Frame, type Spot } from "./motion";
import { DEFAULTS, PoseTrack, type Pose } from "./pose";
import { arrival, moments, type Moments, type RunUp, type StepIn, type Through } from "./runup";

export type { Pose } from "./pose";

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
 * How the body gets there is not authored pose by pose: `takeoff(u, pose, ...)`
 * and `stepIn(u, pose, ...)` name the steps that lead to a pose, and runup.ts
 * works out the motion that brings the speed and the turning the trick needs.
 *
 * The channels and their conventions are described in pose.ts.
 */

/** A foot or hand must come this close to the floor (metres) to be planted,
 * and stays planted until it rises above HOLD (a little hysteresis, so a
 * contact is not dropped for a frame while the weight shifts). */
const TOUCH = 0.01;
const HOLD = 0.03;
/** Flights up to this long (seconds) keep their length; the rest is scaled. */
const SHORT_FLIGHT = 0.6;
const AIRTIME_SCALE = 0.62;

type Pin = { effector: Effector; t0: number; t1: number; spot?: Spot };
type Flight = { t0: number; t1: number; travel: [number, number] };
type Entry = { from: number; spec: StepIn; until: number; time: number };

export class Rig {
  readonly duration: number;
  private track = new PoseTrack();
  private pins: Pin[] = [];
  private flights: Flight[] = [];
  private fps: number;
  private handsTouch: boolean;
  private lead: RunUp | null = null;
  private entry: Entry | null = null;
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
    this.track.at(u * this.duration, pose);
    return this;
  }

  /** Keep an effector planted between normalized times u0..u1. Around the time on
   * the hands, `spot` says where; otherwise that follows from the poses. */
  pin(effector: Effector, u0: number, u1: number, spot?: Spot): this {
    this.pins.push({ effector, t0: u0 * this.duration, t1: u1 * this.duration, spot });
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

  /** The takeoff of the first flight, at normalized time u: the pose in which the
   * body leaves the floor and the run-up it comes from (see runup.ts). */
  takeoff(u: number, pose: Pose, lead: RunUp): this {
    this.lead = lead;
    return this.at(u, { ...DEFAULTS, ...pose });
  }

  /** The steps into a trick that goes down onto a hand: they lead to the pose at
   * normalized time u, in which a foot has just been planted. The body takes
   * `time` seconds from there to normalized time `until`. */
  stepIn(u: number, pose: Pose, spec: StepIn, until = 1, time = (until - u) * this.duration): this {
    this.entry = { from: u * this.duration, spec, until: until * this.duration, time };
    return this.at(u, { ...DEFAULTS, ...pose });
  }

  /** When the parts of the run-up happen in the clip, and the landing after it (seconds). */
  get moments(): (Moments & { landing: number }) | null {
    return this.lead && { ...moments(this.lead), landing: this.tempo(this.flights[0].t1) };
  }

  /** Seconds a flight takes in the clip. Authored airtimes are drawn out so that
   * the poses have room; a body thrown that long would rise over a metre, so
   * they are brought back to what a tricker reaches (0.6 to 0.9 s). */
  private airtime(f: Flight): number {
    const T = f.t1 - f.t0;
    return T <= SHORT_FLIGHT ? T : SHORT_FLIGHT + (T - SHORT_FLIGHT) * AIRTIME_SCALE;
  }

  /** Clip time (seconds) of an authored time: the run-up comes before what is
   * authored and takes the time it needs, and flights get their airtime. */
  private tempo(t: number): number {
    let out = t;
    if (this.lead) {
      const first = this.flights[0].t0;
      out += (moments(this.lead).off - first) * Math.min(1, t / first);
    }
    if (this.entry) {
      // Slower at first, and at the authored pace from `until` on.
      const { from, spec, until, time } = this.entry;
      const x = Math.min((t - from) / (until - from), 1);
      out += arrival(spec.steps) - from + (time - (until - from)) * x * (2 - x);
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

  /** This trick up to its first landing, for another one to go on from. */
  get through(): Through {
    const time = this.tempo(this.flights[0].t1);
    return { time, frames: (body) => this.solve(body).filter((f) => f.t < time + 1e-6) };
  }

  /** The frames of the clip for a body of these measures. */
  private solve(body: Body): Frame[] {
    // With a run-up, only what comes after it is authored.
    const from = this.lead ? this.flights[0].t0 : (this.entry?.from ?? 0);
    const authored = this.sampleTimes().filter((t) => t >= from - 1e-9);
    const frames = this.contactFrames(authored, body);
    const flights = this.flights.map((f) => ({ t0: this.tempo(f.t0), t1: this.tempo(f.t1) }));
    const pins = this.pins.map((p) => ({ ...p, t0: this.tempo(p.t0), t1: this.tempo(p.t1) }));
    const plants = pins.flatMap(({ effector, ...p }) => (effector === "handL" || effector === "handR" ? [{ hand: effector, ...p }] : []));
    const steps = pins.flatMap(({ effector, t0, t1, spot }) => (spot && (effector === "L" || effector === "R") ? [{ foot: effector, t0, t1, spot }] : []));
    const spec = this.lead ?? this.entry?.spec;
    const lead = spec ? { spec, pose: this.track.pose(from) } : null;
    const before = solveMotion(body, frames, flights, { plants, steps, fps: this.fps, end: this.clipDuration, lead });

    this.timeline = authored.map((t, i) => ({ authored: t, clip: frames[i].t }));
    if (lead) this.timeline.unshift({ authored: 0, clip: 0 });
    // The figure starts where the camera looks: at the origin.
    const all = [...before, ...frames];
    const start = all[0].hips.clone().setY(0);
    for (const f of all) f.hips.sub(start);
    return all;
  }

  /** The clip for a body of these measures. */
  build(name: string, body: Body): THREE.AnimationClip {
    const frames = this.solve(body);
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
      const local = this.track.rotations(t);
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
    for (const t of this.track.times()) set.add(round6(t));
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

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;
