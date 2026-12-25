import * as THREE from "three";
import type { BoneKey } from "../character/Character";
import { mixamoBoneName } from "./authoring";
import { BONES, WRIST, applyRotations, centreOfMass, makeSkeleton, massPoints, type Body, type Rotations, type Skeleton } from "./body";
import { Fit } from "./fit";
import {
  ARMS,
  DEG,
  LEGS,
  UP,
  armKind,
  bendToes,
  clamp,
  flattened,
  place,
  placeFoot,
  reach,
  rotX,
  smooth,
  soleBelow,
  worldPos,
  worldQuat,
  type Arm,
} from "./ik";
import { CHANNELS, DEFAULTS, PoseTrack, rotationsOf, type Channel, type Pose } from "./pose";
import { angularMomentum } from "./spin";

/* Motion on the floor: the power moves of breaking, in which the body goes round
 * on its hands, back, shoulders or head instead of flying.
 *
 * A move is written as poses at times (seconds) and as what carries the body when:
 *   - `plant(limb, t0, t1)`: a hand, elbow or foot stands on one spot;
 *   - `lie(t0, t1)`: the trunk or the head rests on the floor, on whichever part of
 *     the skin is lowest in the pose, and rolls or spins there;
 *   - where nothing carries it, the body is in the air.
 *
 * Where the body goes follows from that. Its height comes from the arm, leg or
 * back it rests on. Over the floor its centre of mass takes the way on which the
 * force from the floor passes through what stands there: a body that leans away
 * from its hand falls that way until the hand is moved, exactly as an upside-down
 * pendulum does. The spots the hands and feet take are found together with it.
 */

export type Limb = "L" | "R" | "handL" | "handR" | "elbowL" | "elbowR";

type PlantOptions = {
  /** Where on the floor (metres), instead of where the pose puts the limb. */
  at?: [number, number];
  /** How much of the weight it takes, next to the others (1 = a full share). */
  load?: number;
  /** Seconds over which the weight comes onto the limb and off it again. */
  ease?: number;
  /** Degrees the heel of a foot is up. */
  heel?: number;
  /** Direction (degrees) the toes or fingers point, instead of the one of the pose. */
  turn?: number;
  /** The hand turns on its spot with the body instead of lying still. */
  spins?: boolean;
  /** The hand lies on this one, which stands on the floor meanwhile. */
  over?: "handL" | "handR";
  /** Height at which it holds the shoulder over the wrist, in lengths of the forearm,
   * instead of the one of the pose. */
  props?: number;
};
type Plant = { limb: Limb; t0: number; t1: number } & PlantOptions;
type Spin = { t0: number; t1: number; momentum: (t: number) => number };
type Lie = { t0: number; t1: number; load: number; ease: number };

const G = 9.81;
const FPS = 60;
/** Least and most the floor carries, in body weights, while something stands on it. */
const LIFT = [0.1, 3];
/** Height of the elbow joint while the forearm lies on the floor (metres). */
const ELBOW = 0.045;
/** Thickness of a hand that lies on the floor (metres). */
const HAND = 0.03;
/** How far the flesh gives way under the weight (metres). */
const FLESH = 0.008;
/** Spread of the bell curve that rounds off the corners of the poses (seconds). */
const ROUND = 0.032;
/** How often the way of the body and the bends of its arms and legs are fitted to each other. */
const ROUNDS = 4;
/** Seconds a limb takes to come down to its spot, and to leave it. */
const DOWN = 0.14;
const AWAY = 0.12;
/** How far in front of the ankle the middle of the foot lies (metres). */
const MIDFOOT = 0.05;
/** Bones that carry the body when it lies down. */
const TRUNK = new Set(["hips", "spine", "spine1", "spine2", "neck", "head", "leftShoulder", "rightShoulder", "leftArm", "rightArm"]);

/** Their upper parts lie on the floor with the hips. */
const THIGHS = new Set(["leftUpLeg", "rightUpLeg"]);

/** One frame of the authored motion, seen from the centre of mass. */
type Look = {
  com: THREE.Vector3;
  /** Lowest point of the trunk and head, where it touches the floor, and how fast that part moves. */
  low: number;
  touch: THREE.Vector3;
  slide: THREE.Vector3;
  limbs: Record<Limb, LimbLook>;
};
/** The joint a limb hangs from, where its end is, and how long it is held. */
type LimbLook = { from: THREE.Vector3; to: THREE.Vector3; length: number; q: THREE.Quaternion };

const LIMBS: Limb[] = ["L", "R", "handL", "handR", "elbowL", "elbowR"];
const isFoot = (l: Limb): l is "L" | "R" => l === "L" || l === "R";
const armOf = (l: Limb) => ARMS[l === "handL" || l === "elbowL" ? "handL" : "handR"];

export class FloorRig {
  private track = new PoseTrack();
  private plants: Plant[] = [];
  private lies: Lie[] = [];
  private spins: Spin[] = [];
  /** Nothing in the clip is a flight that runup.ts would have to bring about. */
  readonly moments = null;

  /** `clipDuration` in seconds. */
  constructor(readonly clipDuration: number) {
    this.track.at(0, DEFAULTS);
  }

  /** Key several channels at time t (seconds). */
  at(t: number, pose: Pose): this {
    this.track.at(t, pose);
    return this;
  }

  /** A hand, elbow or foot stands on the floor from t0 to t1. */
  plant(limb: Limb, t0: number, t1: number, opts: PlantOptions = {}): this {
    this.plants.push({ limb, t0, t1, ...opts });
    return this;
  }

  /** The trunk or the head rests on the floor from t0 to t1. */
  lie(t0: number, t1: number, { load = 1, ease = 0.1 }: { load?: number; ease?: number } = {}): this {
    this.lies.push({ t0, t1, load, ease });
    return this;
  }

  /** The body goes round on its own from t0 to t1: nothing but the friction of the
   * floor speeds it up or slows it down. Its heading is worked out from the poses, faster
   * while the legs are close to the axis and slower while they are far from it, so that
   * it ends where it was authored to end. `momentum` says how much of its turning it
   * has at a time (a share of any size; all the time the same if left out). */
  carry(t0: number, t1: number, momentum: (t: number) => number = () => 1): this {
    this.spins.push({ t0, t1, momentum });
    return this;
  }

  /** How much of the weight something carries at time t. */
  private weight(t: number, { t0, t1, load = 1, ease = 0.1 }: { t0: number; t1: number; load?: number; ease?: number }): number {
    if (t < t0 - 1e-6 || t > t1 + 1e-6) return 0;
    const into = t0 <= 0 ? 1 : smooth(0, ease, t - t0);
    const out = t1 >= this.clipDuration ? 1 : smooth(0, ease, t1 - t);
    return load * Math.min(into, out);
  }

  /** The poses, their corners rounded off so that no joint jerks. */
  private poses(times: number[]): Rotations[] {
    const n = times.length;
    const width = Math.ceil(3 * ROUND * FPS);
    const bell = Array.from({ length: 2 * width + 1 }, (_, k) => Math.exp(-((((k - width) / FPS / ROUND) ** 2) / 2)));
    const total = bell.reduce((a, b) => a + b, 0);
    const curves = new Map<Channel, number[]>();
    for (const ch of CHANNELS) {
      const raw = times.map((t) => this.track.value(ch, t));
      if (raw.every((v) => v === raw[0])) curves.set(ch, raw);
      else curves.set(ch, raw.map((_, i) => bell.reduce((s, w, k) => s + w * raw[clamp(i + k - width, 0, n - 1)], 0) / total));
    }
    return times.map((_, i) => rotationsOf((ch) => curves.get(ch)![i]));
  }

  build(name: string, body: Body): THREE.AnimationClip {
    const frames = this.solve(body);
    const times = frames.map((f) => f.t);
    const tracks: THREE.KeyframeTrack[] = BONES.map(
      (k) => new THREE.QuaternionKeyframeTrack(`${mixamoBoneName(k)}.quaternion`, times.slice(), frames.flatMap((f) => f.local[k].toArray())),
    );
    tracks.push(new THREE.VectorKeyframeTrack(`${mixamoBoneName("hips")}.position`, times.slice(), frames.flatMap((f) => f.hips.toArray())));
    return new THREE.AnimationClip(name, this.clipDuration, tracks);
  }

  private solve(body: Body): { t: number; local: Rotations; hips: THREE.Vector3 }[] {
    const n = Math.round(this.clipDuration * FPS) + 1;
    const times = Array.from({ length: n }, (_, i) => Math.min(i / FPS, this.clipDuration));
    const authored = this.poses(times);
    const skel = makeSkeleton(body);
    for (const spin of this.spins) turnFreely(body, skel, authored, times, spin);
    const carry = times.map((t) => ({
      lie: Math.max(0, ...this.lies.map((l) => this.weight(t, l))),
      plants: this.plants.map((p) => this.weight(t, p)),
    }));

    let frames = authored.map((local) => ({ local, hips: new THREE.Vector3() }));
    let way: Way | null = null;
    for (let round = 0; round < ROUNDS; round++) {
      const local = frames.map((f) => f.local);
      way = this.findWay(body, observe(body, skel, local, authored), times, local, carry, way);
      frames = authored.map((pose, i) => this.settle(body, skel, pose, times[i], way!, i));
    }
    for (const side of ["handL", "handR"] as const) {
      const elbow = side === "handL" ? "elbowL" : "elbowR";
      steadyElbow(skel, frames, ARMS[side], times.map((t) => 1 - Math.max(0, ...this.hold(elbow, t).map((h) => h.hold))));
    }
    return frames.map((f, i) => ({ t: times[i], ...f }));
  }

  /** Where the centre of mass goes and where the planted limbs stand. */
  private findWay(body: Body, looks: Look[], times: number[], local: Rotations[], carry: Carry[], last: Way | null): Way {
    const n = times.length;
    const dt = 1 / FPS;
    const { plants } = this;
    const during = plants.map((p) => times.map((t) => t >= p.t0 - 1e-6 && t <= p.t1 + 1e-6));

    // Height. Every support holds the body as high as its arm, leg or back is thick or long.
    const wish = times.map((_, i) => {
      const { com, low, limbs } = looks[i];
      let sum = 0;
      let total = 0;
      const lying = carry[i].lie;
      if (lying > 0) {
        sum += lying * (com.y - low - FLESH);
        total += lying;
      }
      plants.forEach((p, k) => {
        // Arms and legs bend as far as the back or the head they stand next to is high.
        const w = carry[i].plants[k] * (1 - 0.9 * lying);
        if (w <= 0) return;
        const limb = limbs[p.limb];
        const away = last ? Math.hypot(last.spots[k][0] - last.com[i].x - (limb.from.x - com.x), last.spots[k][1] - last.com[i].z - (limb.from.z - com.z)) : Math.hypot(limb.to.x - limb.from.x, limb.to.z - limb.from.z);
        const over = p.props ? p.props * body.forearm : Math.sqrt(Math.max(limb.length ** 2 - away ** 2, (0.35 * limb.length) ** 2));
        sum += w * (com.y - limb.from.y + endHeight(body, p, limb.q) + over);
        total += w;
      });
      return total > 0 ? { y: sum / total, held: Math.min(total, 1) } : { y: 0, held: 0 };
    });
    // No lower than the trunk lies, no higher than the planted limbs are long, and
    // neither pulled to the floor nor thrown up harder than arms and legs can.
    const least = looks.map(({ com, low }) => com.y - low - FLESH - 0.004);
    const most = looks.map(({ com, limbs }, i) =>
      Math.min(
        ...plants.map((p, k) => {
          if (carry[i].plants[k] < 0.5 * (p.load ?? 1) || carry[i].lie > 0.5 || !last) return Infinity;
          const limb = limbs[p.limb];
          const away = Math.hypot(last.spots[k][0] - last.com[i].x - (limb.from.x - com.x), last.spots[k][1] - last.com[i].z - (limb.from.z - com.z));
          const long = longest(body, p.limb) * 0.99;
          return com.y - limb.from.y + endHeight(body, p, limb.q) + Math.sqrt(Math.max(long ** 2 - away ** 2, (0.35 * long) ** 2));
        }),
      ),
    );
    let y: number[] = [];
    const broken = [new Set<number>(), new Set<number>(), new Set<number>(), new Set<number>()];
    for (let round = 0; round < 8; round++) {
      const rise = new Fit(n);
      for (let i = 0; i < n; i++) {
        const { held } = wish[i];
        if (held > 0) rise.ask([[i, 1]], wish[i].y, held / 0.03 ** 2);
        if (broken[0].has(i)) rise.ask([[i, 1]], least[i], 1 / 0.002 ** 2);
        if (broken[1].has(i)) rise.ask([[i, 1]], most[i], 1 / 0.003 ** 2);
        if (i === 0 || i === n - 1) continue;
        const bend: [number, number][] = [[i - 1, 1 / dt ** 2], [i, -2 / dt ** 2], [i + 1, 1 / dt ** 2]];
        rise.ask(bend, 0, held / 6 ** 2);
        if (held < 1) rise.ask(bend, -G, (1 - held) / 0.4 ** 2);
        if (broken[2].has(i)) rise.ask(bend, -(1 - LIFT[0]) * G, held / 0.4 ** 2);
        if (broken[3].has(i)) rise.ask(bend, (LIFT[1] - 1) * G, held / 0.6 ** 2);
      }
      y = rise.solve();
      let more = 0;
      const mark = (set: Set<number>, i: number, bad: boolean) => {
        if (!bad || set.has(i)) return;
        set.add(i);
        more++;
      };
      y.forEach((v, i) => {
        mark(broken[0], i, v < least[i] - 0.001);
        mark(broken[1], i, v > most[i] + 0.001);
        if (i === 0 || i === n - 1) return;
        const up = 1 + (y[i - 1] - 2 * v + y[i + 1]) / dt ** 2 / G;
        mark(broken[2], i, up < LIFT[0]);
        mark(broken[3], i, up > LIFT[1]);
      });
      if (more === 0) break;
    }
    const lift = y.map((_, i) => (i > 0 && i < n - 1 ? Math.max(0, G + (y[i - 1] - 2 * y[i] + y[i + 1]) / dt ** 2) : G));

    // How fast the body as a whole has to be turned over by the floor.
    const H = angularMomentum(body, local.map((l, i) => ({ t: times[i], local: l })));
    const turn = times.map((_, i) => (i > 0 && i < n - 1 ? H[i].clone().sub(H[i - 1]).divideScalar(dt) : new THREE.Vector3()));

    const solved = (["x", "z"] as const).map((axis, a) => {
      const fit = new Fit(n, plants.length);
      for (let i = 0; i < n; i++) {
        const { com, touch, slide, limbs } = looks[i];
        const lying = carry[i].lie;
        const total = lying + carry[i].plants.reduce((s, w) => s + w, 0);
        const bend: [number, number][] = i > 0 && i < n - 1 ? [[i - 1, 1 / dt ** 2], [i, -2 / dt ** 2], [i + 1, 1 / dt ** 2]] : [];
        if (bend.length > 0) fit.ask(bend, 0, 1 / 14 ** 2);
        const held = Math.min(1, total);
        if (bend.length > 0 && held < 1) fit.ask(bend, 0, (1 - held) / 0.5 ** 2);
        if (total > 0 && bend.length > 0) {
          // The force from the floor passes the centre of mass only as far as it turns the body.
          const terms = new Map<number, number>([[i, lift[i] / G]]);
          const add = (k: number, v: number) => terms.set(k, (terms.get(k) ?? 0) + v);
          for (const [k, c] of bend) add(k, (-y[i] * c) / G);
          let known = axis === "x" ? -turn[i].z / G : turn[i].x / G;
          let loose = 0;
          if (lying > 0) {
            add(i, (-lying / total) * (lift[i] / G));
            known += (lying / total) * (lift[i] / G) * (touch[axis] - com[axis]);
            loose += (lying / total) * 0.06 ** 2;
          }
          plants.forEach((p, k) => {
            const share = carry[i].plants[k] / total;
            if (share <= 0) return;
            add(n + k, -share * (lift[i] / G));
            // A foot stands on its middle, which lies in front of the ankle.
            if (last && isFoot(p.limb)) {
              const toes = last.turns[k] * DEG;
              known += share * (lift[i] / G) * MIDFOOT * (axis === "x" ? Math.sin(toes) : Math.cos(toes));
            }
            loose += share * (isFoot(p.limb) ? 0.05 : p.limb.startsWith("elbow") ? 0.05 : 0.03) ** 2;
          });
          fit.ask([...terms], known, held / loose);
        }
        if (lying > 0 && i > 0) {
          // The part that lies on the floor rolls there rather than slides.
          fit.ask([[i, 1 / dt], [i - 1, -1 / dt]], -slide[axis], lying / 0.5 ** 2);
        }
        plants.forEach((p, k) => {
          if (!during[k][i]) return;
          const limb = limbs[p.limb];
          fit.ask([[n + k, 1], [i, -1]], limb.to[axis] - com[axis], 1 / 0.12 ** 2);
          if (!last) return;
          // No further away than the limb is long; an elbow, which cannot bend to make up for it, no nearer either.
          const from = new THREE.Vector2(last.com[i].x + limb.from.x - com.x, last.com[i].z + limb.from.z - com.z);
          const d = new THREE.Vector2(...last.spots[k]).sub(from);
          const up = Math.max(y[i] + limb.from.y - com.y - endHeight(body, p, limb.q), 0);
          const most = Math.sqrt(Math.max((longest(body, p.limb) * 0.985) ** 2 - up ** 2, 0.02 ** 2));
          const rigid = p.limb.startsWith("elbow");
          if (rigid || d.length() > most * 0.97) {
            const allowed = d.setLength(rigid ? most : Math.min(d.length(), most));
            const own = a === 0 ? allowed.x : allowed.y;
            fit.ask([[n + k, 1], [i, -1]], own + limb.from[axis] - com[axis], 1 / (rigid ? 0.008 : 0.01) ** 2);
          }
        });
      }
      plants.forEach((p, k) => {
        if (p.at) fit.ask([[n + k, 1]], p.at[a], 1e9);
        const under = plants.findIndex((q) => q.limb === p.over && q.t0 < p.t1 && q.t1 > p.t0);
        if (under >= 0) fit.ask([[n + k, 1], [n + under, -1]], 0, 1e9);
      });
      // From rest over the feet at the origin, and to rest at the end.
      fit.ask([[1, 1], [0, -1]], 0, 1e9);
      fit.ask([[n - 1, 1], [n - 2, -1]], 0, 1e9);
      return fit.solve();
    });
    const [x, z] = solved;
    return {
      com: times.map((_, i) => new THREE.Vector3(x[i], y[i], z[i])),
      spots: plants.map((_, k) => [x[n + k], z[n + k]]),
      turns: plants.map((p) => this.turnOf(p, times, looks)),
      lies: carry.map((c) => c.lie > 0),
    };
  }

  /** Direction (degrees) the toes or fingers of a planted limb point. */
  private turnOf(p: Plant, times: number[], looks: Look[]): number {
    if (p.turn !== undefined) return p.turn;
    const sum = new THREE.Vector3();
    times.forEach((t, i) => {
      if (t < p.t0 || t > p.t1) return;
      const along = isFoot(p.limb) ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(armOf(p.limb).sign, 0, 0);
      sum.add(along.applyQuaternion(looks[i].limbs[p.limb].q).setY(0));
    });
    return Math.atan2(sum.x, sum.z) / DEG;
  }

  /** The pose with the planted limbs on their spots and the free ones off the floor,
   * and the hips where the centre of mass is on its way. */
  private settle(body: Body, skel: Skeleton, pose: Rotations, t: number, way: Way, i: number): { local: Rotations; hips: THREE.Vector3 } {
    place(skel, pose, new THREE.Vector3());
    const hips = way.com[i].clone().sub(centreOfMass(body, skel));
    let local = pose;
    for (let pass = 0; pass < 4; pass++) {
      local = clone(pose);
      place(skel, local, hips);
      for (const side of ["L", "R"] as const) this.settleFoot(body, skel, local, side, t, way);
      for (const side of ["handL", "handR"] as const) this.settleArm(body, skel, local, side, t, way);
      liftHead(body, skel, local, way.lies[i]);
      applyRotations(skel, local);
      const off = way.com[i].clone().sub(centreOfMass(body, skel));
      if (off.length() < 0.001) break;
      if (pass < 3) hips.add(off);
    }
    place(skel, local, hips);
    for (const side of ["L", "R"] as const) {
      const foot = skel[LEGS[side].foot];
      const q = worldQuat(foot);
      bendToes(local, LEGS[side], q, worldPos(foot).y + soleBelow(body, side, q));
    }
    return { local, hips };
  }

  /** The plants a limb stands on, leaves or comes down to at time t, and how much it is on them. */
  private hold(limb: Limb, t: number): { k: number; hold: number }[] {
    let before: Plant | undefined;
    let after: Plant | undefined;
    for (const p of this.plants) {
      if (p.limb !== limb) continue;
      if (t >= p.t0 && t <= p.t1) return [{ k: this.plants.indexOf(p), hold: 1 }];
      if (p.t1 < t && (!before || p.t1 > before.t1)) before = p;
      if (p.t0 > t && (!after || p.t0 < after.t0)) after = p;
    }
    const gap = before && after ? after.t0 - before.t1 : Infinity;
    const out: { k: number; hold: number }[] = [];
    if (before) out.push({ k: this.plants.indexOf(before), hold: 1 - smooth(before.t1, before.t1 + Math.min(AWAY, gap / 2), t) });
    if (after) out.push({ k: this.plants.indexOf(after), hold: smooth(after.t0 - Math.min(DOWN, gap / 2), after.t0, t) });
    return out.filter((h) => h.hold > 0);
  }

  /** Height a limb keeps over the floor on its way to and from its spots, so that it is
   * lifted and set down instead of dragged. */
  private clearance(at: THREE.Vector3, holds: { k: number }[], way: Way): number {
    const away = holds.map(({ k }) => Math.hypot(at.x - way.spots[k][0], at.z - way.spots[k][1]));
    return away.length > 0 ? Math.min(0.5 * Math.min(...away), 0.08) : 0;
  }

  private settleFoot(body: Body, skel: Skeleton, local: Rotations, side: "L" | "R", t: number, way: Way) {
    const leg = LEGS[side];
    const foot = skel[leg.foot];
    const holds = this.hold(side, t);
    if (!holds.some((h) => h.hold === 1)) liftLeg(body, skel, local, side);
    if (holds.length === 0) return;
    let ankle = worldPos(foot);
    let q = worldQuat(foot);
    for (const { k, hold } of holds) {
      const { heel = 0 } = this.plants[k];
      const flat = new THREE.Quaternion().setFromAxisAngle(UP, way.turns[k] * DEG).multiply(rotX(heel));
      const goal = new THREE.Vector3(way.spots[k][0], -soleBelow(body, side, flat), way.spots[k][1]);
      q = q.clone().slerp(flat, hold);
      ankle = ankle.lerp(goal, hold);
    }
    const most = Math.max(...holds.map((h) => h.hold));
    ankle.y = Math.max(ankle.y, Math.max(0.03 * smooth(0, 0.3, 1 - most), this.clearance(ankle, holds, way)) - soleBelow(body, side, q));
    placeFoot(body, skel, local, leg, ankle, q);
    applyRotations(skel, local);
    if (liftJoint(skel, local, [leg.up, leg.lo, leg.foot])) placeFoot(body, skel, local, leg, ankle, q);
  }

  private settleArm(body: Body, skel: Skeleton, local: Rotations, side: "handL" | "handR", t: number, way: Way) {
    const arm = ARMS[side];
    const elbow = side === "handL" ? "elbowL" : "elbowR";
    const kind = armKind(body, arm.sign);
    for (const { k, hold } of this.hold(elbow, t)) {
      // The upper arm points at the spot, the forearm lies on the floor.
      const shoulder = worldPos(skel[arm.up]);
      const now = worldPos(skel[arm.lo]).sub(shoulder).normalize();
      const dir = new THREE.Vector3(way.spots[k][0], ELBOW, way.spots[k][1]).sub(shoulder);
      if (dir.length() < body.upperArm) {
        // Under a low shoulder the elbow slides out instead of into the floor.
        const out = Math.sqrt(Math.max(body.upperArm ** 2 - dir.y ** 2, 0)) / Math.max(Math.hypot(dir.x, dir.z), 1e-6);
        dir.set(dir.x * out, dir.y, dir.z * out);
      }
      dir.normalize();
      const swing = new THREE.Quaternion().setFromUnitVectors(now, dir);
      const upper = swing.clone().multiply(worldQuat(skel[arm.up]));
      const fore = new THREE.Vector3(Math.sin(way.turns[k] * DEG), (WRIST - ELBOW) / body.forearm + 0.25 * smooth(0, 0.3, 1 - hold), Math.cos(way.turns[k] * DEG)).normalize();
      const along = kind.along.clone().applyQuaternion(upper);
      const hinge = along.clone().cross(fore).normalize();
      const basis = (x: THREE.Vector3, y: THREE.Vector3) => new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y));
      const rest = basis(kind.along, kind.hinge).transpose();
      const goal = new THREE.Quaternion().setFromRotationMatrix(basis(along, hinge).multiply(rest));
      const parent = worldQuat(skel[arm.up].parent!).invert();
      local[arm.up].slerp(parent.multiply(goal), hold);
      local[arm.lo].slerp(new THREE.Quaternion().setFromAxisAngle(kind.hinge, along.angleTo(fore)), hold);
      skel[arm.up].quaternion.copy(local[arm.up]);
      skel[arm.lo].quaternion.copy(local[arm.lo]);
      skel[arm.up].updateMatrixWorld(true);
      layHand(skel, local, side, hold, null);
      skel[arm.up].updateMatrixWorld(true);
    }
    const wrist = worldPos(skel[arm.hand]);
    let target = wrist.clone();
    const holds = this.hold(side, t);
    for (const { k, hold } of holds) target.lerp(new THREE.Vector3(way.spots[k][0], WRIST + (this.plants[k].over ? HAND : 0), way.spots[k][1]), hold);
    const most = Math.max(0, ...holds.map((h) => h.hold));
    target.y = Math.max(target.y, WRIST + Math.max(0.03 * smooth(0, 0.3, 1 - most), this.clearance(target, holds, way)));
    target = clearOf(worldPos(skel[arm.up]), target, kind);
    if (this.hold(elbow, t).some((h) => h.hold > 0.99)) return;
    if (target.distanceTo(wrist) > 1e-5) {
      reach(skel, local, { up: arm.up, lo: arm.lo, end: arm.hand }, target, kind);
      skel[arm.up].quaternion.copy(local[arm.up]);
      skel[arm.lo].quaternion.copy(local[arm.lo]);
      skel[arm.up].updateMatrixWorld(true);
    }
    liftJoint(skel, local, [arm.up, arm.lo, arm.hand]);
    for (const { k, hold } of holds) layHand(skel, local, side, hold, this.plants[k].spins ? null : way.turns[k]);
  }
}

/** Seconds over which a body starts and stops going round on its own. */
const LET_GO = 0.15;

/** Turns the poses about the vertical so that they keep their angular momentum. */
function turnFreely(body: Body, skel: Skeleton, poses: Rotations[], times: number[], { t0, t1, momentum }: Spin) {
  const H = angularMomentum(body, poses.map((local, i) => ({ t: times[i], local })));
  const inertia = poses.map((local, i) => {
    if (times[i] < t0 || times[i] > t1) return 1;
    applyRotations(skel, local);
    const at = massPoints(body, skel);
    return body.points.reduce((sum, { mass }, k) => sum + mass * (at[k * 3] ** 2 + at[k * 3 + 2] ** 2), 0);
  });
  const free = times.map((t) => smooth(t0, t0 + LET_GO, t) * (1 - smooth(t1 - LET_GO, t1, t)));
  let [own, unit] = [0, 0];
  H.forEach((h, i) => {
    own += (free[i] * h.y) / inertia[i];
    unit += (free[i] * momentum(times[i])) / inertia[i];
  });
  let turned = 0;
  poses.forEach((local, i) => {
    local.hips.premultiply(new THREE.Quaternion().setFromAxisAngle(UP, turned));
    if (i < H.length) turned += (free[i] * ((own / unit) * momentum(times[i]) - H[i].y) * (times[i + 1] - times[i])) / inertia[i];
  });
}

/** Height the joints and the foot of a free limb keep above the floor (metres). */
const CLEAR = 0.055;

/** Value that stays above `least`, and bends towards it early instead of stopping dead. */
const above = (x: number, least: number, soft = 0.05) => (x > least + soft ? x : least + soft * Math.exp((x - least - soft) / soft));

/** Swings an arm or a leg about the line between its ends until its elbow or knee is
 * off the floor. Returns whether it had to. */
function liftJoint(skel: Skeleton, local: Rotations, [up, lo, end]: [BoneKey, BoneKey, BoneKey]): boolean {
  const [root, joint, tip] = [up, lo, end].map((k) => worldPos(skel[k]));
  const height = above(joint.y, CLEAR);
  if (height - joint.y < 1e-4) return false;
  const axis = tip.clone().sub(root).normalize();
  const foot = root.clone().addScaledVector(axis, joint.clone().sub(root).dot(axis));
  const out = joint.clone().sub(foot);
  const across = axis.clone().cross(out);
  // Height of the joint on its circle: foot + out·cos + across·sin.
  const most = Math.hypot(out.y, across.y);
  const now = Math.atan2(across.y, out.y);
  const goal = Math.acos(clamp((height - foot.y) / Math.max(most, 1e-6), -1, 1));
  const [a, b] = [now - goal, now + goal].map((x) => Math.atan2(Math.sin(x), Math.cos(x)));
  swing(skel, local, up, new THREE.Quaternion().setFromAxisAngle(axis, Math.abs(a) < Math.abs(b) ? a : b));
  return true;
}

/** Spread of the bell curve that steadies the elbows (seconds). */
const STEADY = 0.05;

/** The elbow of an arm whose hand is held somewhere may lie anywhere on a circle, and the
 * place that follows from the pose can jump round it from one frame to the next. This
 * evens out its way round the circle; the shoulder and the hand stay where they are.
 * `free` says how much each frame may change. */
function steadyElbow(skel: Skeleton, frames: { local: Rotations; hips: THREE.Vector3 }[], arm: Arm, free: number[]) {
  // The angle round the circle, seen from the chest and followed from frame to frame.
  let axis = new THREE.Vector3();
  let out = new THREE.Vector3();
  let angle = 0;
  const way = frames.map(({ local, hips }, i) => {
    place(skel, local, hips);
    const chest = skel[arm.shoulder].parent!.matrixWorld.clone().invert();
    const [root, joint, tip] = [arm.up, arm.lo, arm.hand].map((k) => worldPos(skel[k]).applyMatrix4(chest));
    const line = tip.sub(root).normalize();
    const side = joint.sub(root);
    side.addScaledVector(line, -side.dot(line));
    const bent = side.length();
    side.normalize();
    if (i > 0) {
      const before = out.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(axis, line));
      angle += Math.atan2(before.clone().cross(side).dot(line), before.dot(side));
    }
    axis = line;
    out = side;
    return { angle, weight: bent ** 2 + 1e-6 };
  });
  const width = Math.ceil(3 * STEADY * FPS);
  frames.forEach(({ local, hips }, i) => {
    let sum = 0;
    let total = 0;
    for (let k = Math.max(0, i - width); k <= Math.min(frames.length - 1, i + width); k++) {
      const w = way[k].weight * Math.exp(-(((k - i) / FPS / STEADY) ** 2) / 2);
      sum += w * way[k].angle;
      total += w;
    }
    const by = free[i] * (sum / total - way[i].angle);
    if (Math.abs(by) < 1e-3) return;
    place(skel, local, hips);
    const hand = worldQuat(skel[arm.hand]);
    const line = worldPos(skel[arm.hand]).sub(worldPos(skel[arm.up])).normalize();
    swing(skel, local, arm.up, new THREE.Quaternion().setFromAxisAngle(line, by));
    liftJoint(skel, local, [arm.up, arm.lo, arm.hand]);
    local[arm.hand].copy(worldQuat(skel[arm.lo]).invert().multiply(hand));
  });
}

/** Turns a bone, and all that hangs from it, about its joint in the room. */
function swing(skel: Skeleton, local: Rotations, bone: BoneKey, by: THREE.Quaternion) {
  local[bone].copy(worldQuat(skel[bone].parent!).invert().multiply(by).multiply(worldQuat(skel[bone])));
  skel[bone].quaternion.copy(local[bone]);
  skel[bone].updateMatrixWorld(true);
}

/** Bends the neck away from the floor where the head would sink into it. A head that hangs
 * straight down is put back into the neck, unless the body stands on it. */
function liftHead(body: Body, skel: Skeleton, local: Rotations, lies: boolean) {
  for (let round = 0; round < 3; round++) {
    const neck = worldPos(skel.neck);
    const low = new THREE.Vector3(0, Infinity, 0);
    const point = new THREE.Vector3();
    for (const p of body.skin) if (p.bone === "head" && point.copy(p.at).applyMatrix4(skel.head.matrixWorld).y < low.y) low.copy(point);
    const need = above(low.y, lies ? -FLESH : 0.015, 0.01) - low.y;
    if (need < 5e-4) return;
    const arm = low.sub(neck);
    const out = Math.hypot(arm.x, arm.z);
    if (out > 0.3 * arm.length()) swing(skel, local, "neck", new THREE.Quaternion().setFromAxisAngle(arm.cross(UP).normalize(), Math.min(need / out, 0.3)));
    else if (!lies) swing(skel, local, "neck", new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-1, 0, 0).applyQuaternion(worldQuat(skel.neck)), 0.25));
    else return;
  }
}

/** A spot for the wrist that is not too close to the shoulder for the arm to fold. */
function clearOf(shoulder: THREE.Vector3, target: THREE.Vector3, { l1, l2, maxFold }: ReturnType<typeof armKind>): THREE.Vector3 {
  const least = 1.01 * Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(maxFold * DEG));
  const d = target.clone().sub(shoulder);
  if (d.length() >= least) return target;
  const level = Math.sqrt(Math.max(least ** 2 - d.y ** 2, 0));
  return new THREE.Vector3(d.x, 0, d.z).setLength(level).add(shoulder).setY(target.y);
}

/** Keeps the knee and the foot of a free leg off the floor: a leg that reaches out is
 * raised about the hip, one that hangs down is drawn in. */
function liftLeg(body: Body, skel: Skeleton, local: Rotations, side: "L" | "R") {
  const leg = LEGS[side];
  const foot = skel[leg.foot];
  for (let round = 0; round < 3; round++) {
    const hip = worldPos(skel[leg.up]);
    const knee = worldPos(skel[leg.lo]);
    const ankle = worldPos(foot);
    const parts = [
      { at: knee, low: knee.y },
      { at: ankle, low: ankle.y + soleBelow(body, side, worldQuat(foot)) },
    ];
    const worst = parts.reduce((a, b) => (above(b.low, CLEAR) - b.low > above(a.low, CLEAR) - a.low ? b : a));
    const need = above(worst.low, CLEAR) - worst.low;
    if (need < 1e-4) return;
    const arm = worst.at.clone().sub(hip);
    const out = Math.hypot(arm.x, arm.z);
    const share = smooth(0.35, 0.75, out / arm.length());
    if (share > 0) {
      swing(skel, local, leg.up, new THREE.Quaternion().setFromAxisAngle(arm.clone().cross(UP).normalize(), (share * need) / out));
    }
    if (share < 1) placeFoot(body, skel, local, leg, worldPos(foot).add(new THREE.Vector3(0, (1 - share) * need, 0)), worldQuat(foot));
  }
}

type Carry = { lie: number; plants: number[] };
type Way = { com: THREE.Vector3[]; spots: [number, number][]; turns: number[]; lies: boolean[] };

const clone = (r: Rotations) => Object.fromEntries(BONES.map((k) => [k, r[k].clone()])) as Rotations;

const longest = (body: Body, limb: Limb) =>
  isFoot(limb) ? body.thigh + body.shin : limb.startsWith("hand") ? body.upperArm + body.forearm : body.upperArm / 0.985;

/** Height of the end of a planted limb: the ankle, the wrist or the elbow. */
function endHeight(body: Body, p: Plant, q: THREE.Quaternion): number {
  if (isFoot(p.limb)) return -soleBelow(body, p.limb, flattened(q).multiply(rotX(p.heel ?? 0)));
  return p.limb.startsWith("hand") ? WRIST : ELBOW;
}

/** What the poses look like with the hips at the origin. The lengths of the arms
 * and legs are those of the authored poses. */
function observe(body: Body, skel: Skeleton, local: Rotations[], authored: Rotations[]): Look[] {
  const zero = new THREE.Vector3();
  const trunk = body.skin.filter((p) => TRUNK.has(p.bone) || (THIGHS.has(p.bone) && p.at.y > -0.4 * body.thigh));
  const points: THREE.Vector3[][] = [];
  const looks = local.map((pose, i): Look => {
    place(skel, authored[i], zero);
    const lengths = LIMBS.map((limb) => {
      const { from, to } = ends(skel, limb);
      return from.distanceTo(to);
    });
    place(skel, pose, zero);
    const com = centreOfMass(body, skel);
    const skin = trunk.map((p) => p.at.clone().applyMatrix4(skel[p.bone].matrixWorld));
    points.push(skin.map((p) => p.clone().sub(com)));
    const low = Math.min(...skin.map((p) => p.y));
    const limbs = Object.fromEntries(LIMBS.map((limb, k) => [limb, { ...ends(skel, limb), length: lengths[k] }])) as Look["limbs"];
    return { com, low, touch: new THREE.Vector3(), slide: new THREE.Vector3(), limbs };
  });
  looks.forEach((look, i) => {
    const [a, b] = [points[Math.max(i - 1, 0)], points[i]];
    let total = 0;
    b.forEach((p, j) => {
      const w = Math.exp(-(p.y + look.com.y - look.low) / 0.012);
      total += w;
      look.touch.addScaledVector(p, w);
      look.slide.addScaledVector(p.clone().sub(a[j]), w * FPS);
    });
    look.touch.divideScalar(total).add(look.com);
    look.slide.divideScalar(total);
  });
  return looks;
}

function ends(skel: Skeleton, limb: Limb) {
  if (isFoot(limb)) {
    const { up, foot } = LEGS[limb];
    return { from: worldPos(skel[up]), to: worldPos(skel[foot]), q: worldQuat(skel[foot]) };
  }
  const { up, lo, hand } = armOf(limb);
  const end = limb.startsWith("hand") ? hand : lo;
  return { from: worldPos(skel[up]), to: worldPos(skel[end]), q: worldQuat(skel[lo]) };
}

/** Lays the palm on the floor under the wrist, the fingers in the given direction (degrees). */
function layHand(skel: Skeleton, local: Rotations, side: "handL" | "handR", w: number, turn: number | null) {
  const arm = ARMS[side];
  const forearm = worldQuat(skel[arm.lo]);
  const palm = new THREE.Vector3(0, -1, 0).applyQuaternion(forearm);
  const down = new THREE.Vector3(0, -1, 0);
  const axis = palm.clone().cross(down);
  if (axis.length() < 1e-4) return;
  const bend = new THREE.Quaternion().setFromAxisAngle(axis.normalize(), Math.min(palm.angleTo(down), 95 * DEG));
  const q = bend.multiply(forearm);
  if (turn !== null) {
    const f = new THREE.Vector3(arm.sign, 0, 0).applyQuaternion(q);
    let off = turn - Math.atan2(f.x, f.z) / DEG;
    off -= 360 * Math.round(off / 360);
    q.premultiply(new THREE.Quaternion().setFromAxisAngle(UP, clamp(off, -60, 60) * DEG));
  }
  local[arm.hand].slerp(forearm.clone().invert().multiply(q), w);
}
