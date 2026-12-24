import { describe, expect, it } from "vitest";
import * as THREE from "three";
import type { BoneKey } from "../character/Character";
import { MAN, WRIST, applyRotations } from "./body";
import { Rig, sampleCurve } from "./rig";
import { effectorHeight, effectorPivot, makeFigure, type Figure } from "./testFigure";

function track(clip: THREE.AnimationClip, suffix: string): THREE.KeyframeTrack {
  const t = clip.tracks.find((x) => x.name.toLowerCase().endsWith(suffix.toLowerCase()));
  if (!t) throw new Error(`missing track ${suffix}`);
  return t;
}

/** Hips position sampled from the built clip at time t (linear between keys). */
function hipsAt(clip: THREE.AnimationClip, t: number): THREE.Vector3 {
  const tr = track(clip, "hips.position");
  const times = tr.times;
  let i = 0;
  while (i < times.length - 1 && times[i + 1] <= t) i++;
  const v = tr.values;
  if (i === times.length - 1 || times[i] === t) return new THREE.Vector3(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]);
  const u = (t - times[i]) / (times[i + 1] - times[i]);
  const a = new THREE.Vector3(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]);
  const b = new THREE.Vector3(v[(i + 1) * 3], v[(i + 1) * 3 + 1], v[(i + 1) * 3 + 2]);
  return a.lerp(b, u);
}

/** The bare skeleton in the pose of a clip at time t. */
function figureAt(clip: THREE.AnimationClip, t: number): Figure {
  const figure = makeFigure(MAN);
  const mixer = new THREE.AnimationMixer(figure.root);
  mixer.clipAction(clip).play();
  mixer.setTime(t);
  figure.root.updateMatrixWorld(true);
  return figure;
}

const STANDING = MAN.joints.hips.offset[1];

describe("sampleCurve", () => {
  it("holds the end values outside the key range and passes through keys", () => {
    const keys = [
      { t: 0, v: 1 },
      { t: 1, v: 3 },
      { t: 2, v: 2 },
    ];
    expect(sampleCurve(keys, -1)).toBe(1);
    expect(sampleCurve(keys, 5)).toBe(2);
    expect(sampleCurve(keys, 1)).toBeCloseTo(3, 9);
    expect(sampleCurve(keys, 0)).toBe(1);
  });

  it("is monotone between keys and never overshoots", () => {
    const keys = [
      { t: 0, v: 0 },
      { t: 0.1, v: 10 },
      { t: 0.2, v: 11 },
      { t: 1, v: 12 },
    ];
    let prev = -Infinity;
    for (let i = 0; i <= 100; i++) {
      const v = sampleCurve(keys, i / 100);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-9);
      expect(v).toBeLessThanOrEqual(12 + 1e-9);
      prev = v;
    }
  });

  it("flattens the slope at a local extremum", () => {
    const keys = [
      { t: 0, v: 0 },
      { t: 1, v: 5 },
      { t: 2, v: 0 },
    ];
    expect(sampleCurve(keys, 1)).toBeCloseTo(5, 9);
    expect(sampleCurve(keys, 0.99)).toBeLessThan(5);
    expect(sampleCurve(keys, 1.01)).toBeLessThan(5);
  });
});

describe("Rig", () => {
  it("stands upright with the soles on the floor by default, and adds the recovery to the clip", () => {
    const rig = new Rig(1);
    const clip = rig.build("stand", MAN);
    expect(clip.duration).toBeCloseTo(1.6, 6);
    expect(rig.clipDuration).toBe(clip.duration);
    for (const t of [0, 0.5, 1.2]) {
      expect(hipsAt(clip, t).y).toBeCloseTo(STANDING, 2);
      const figure = figureAt(clip, t);
      for (const side of ["L", "R"] as const) expect(Math.abs(effectorHeight(figure, side)), side).toBeLessThan(0.005);
    }
  });

  it("keys replace values at the same time and curves hold the first key before it", () => {
    const rig = new Rig(1).at(0.5, { heading: 10 }).at(0.5, { heading: 90 });
    expect(rig.value("heading", 0.5)).toBe(90);
    expect(rig.value("heading", 0)).toBe(90);
    expect(rig.value("pitch", 0.3)).toBe(0);
  });

  it("raises the hips so that a lifted leg never pushes the standing foot through the floor", () => {
    // Standing on the right leg with the left knee driven up: the right sole must stay on the floor.
    const clip = new Rig(1).at(0, { "L.el": 90, "L.knee": 90 }).build("knee", MAN);
    const figure = figureAt(clip, 0.5);
    expect(effectorHeight(figure, "R")).toBeCloseTo(0, 3);
    expect(effectorHeight(figure, "L")).toBeGreaterThan(0.3);
  });

  it("pivots around a pinned foot while the heading turns", () => {
    const rig = new Rig(1)
      .at(0, { heading: 0, "L.az": 20, "L.el": 60 })
      .at(1, { heading: 180, "L.az": 20, "L.el": 60 })
      .pin("R", 0, 1);
    const clip = rig.build("pivot", MAN);
    const start = effectorPivot(figureAt(clip, 0), "R");
    for (const t of [0.25, 0.5, 0.75, 1]) {
      const now = effectorPivot(figureAt(clip, t), "R");
      expect(Math.hypot(now.x - start.x, now.z - start.z), `t=${t}`).toBeLessThan(0.01);
    }
    // The hips end up on the opposite side of the planted foot.
    const [h0, h1] = [hipsAt(clip, 0), hipsAt(clip, 1)];
    expect(Math.sign(h1.z - start.z)).toBe(-Math.sign(h0.z - start.z));
  });

  it("hands can be contact points so a cartwheel keeps its palms on the floor", () => {
    const upsideDown = { roll: -180, "armL.el": 180, "armL.az": 90, "armR.el": 180, "armR.az": -90 };
    const clip = new Rig(1, { hands: true }).at(0, upsideDown).pin("handL", 0, 1).build("hand", MAN);
    const figure = figureAt(clip, 0.5);
    expect(effectorHeight(figure, "handL")).toBeCloseTo(0, 2);
    // The planted hand lies flat: the palm faces the floor.
    const palm = new THREE.Vector3(0, -1, 0).applyQuaternion(figure.bones.leftHand.getWorldQuaternion(new THREE.Quaternion()));
    expect(palm.y).toBeLessThan(-0.95);
    expect(figure.bones.leftHand.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(WRIST, 2);
  });

  it("maps authored moments to clip times: a slow start, a faster run-up and a shorter flight", () => {
    const rig = new Rig(2).pin("L", 0, 0.25).flight(0.25, 0.75, { travel: [0, 1] }).pin("L", 0.75, 1);
    rig.build("jump", MAN);
    const [begin, half, takeoff, landing, end] = [0, 0.125, 0.25, 0.75, 1].map((u) => rig.clipTime(u));
    expect(begin).toBe(0);
    // The second half of the run-up takes less time than the first.
    expect(takeoff - half).toBeLessThan(half - begin);
    // One authored second in the air comes out as what a tricker can reach.
    expect(landing - takeoff).toBeGreaterThan(0.6);
    expect(landing - takeoff).toBeLessThan(0.9);
    // After the landing, time runs as authored.
    expect(end - landing).toBeCloseTo(0.5, 6);
    expect(rig.clipDuration).toBeGreaterThanOrEqual(end + 0.6);
  });

  it("composes hip rotation as heading, tilted spin, pitch, roll and twist", () => {
    const rig = new Rig(1)
      .at(0, { heading: 90, tilt: 0, spin: 0, pitch: 0, roll: 0, twist: 0 })
      .at(1, { heading: 90, tilt: 45, spin: 180, pitch: 10, roll: 5, twist: 20 });
    const q0 = rig.localRotations(0).hips;
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q0);
    expect(fwd.x).toBeCloseTo(1, 6);
    expect(fwd.z).toBeCloseTo(0, 6);
    // A 180° spin about an axis tilted 45° forward lays the body horizontal.
    const q1 = new Rig(1).at(0, { tilt: 45, spin: 180 }).localRotations(0).hips;
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q1);
    expect(up.y).toBeCloseTo(0, 6);
    expect(up.z).toBeCloseTo(1, 6);
    // Untilted spin is plain heading; with zero spin, tilt has no effect.
    const q2 = new Rig(1).at(0, { tilt: 45, spin: 0, pitch: 0 }).localRotations(0).hips;
    expect(q2.angleTo(new THREE.Quaternion())).toBeCloseTo(0, 6);
    const q3 = rig.localRotations(1).hips;
    expect(q3.w).not.toBeCloseTo(1, 3);
  });

  it("maps semantic leg and arm channels to the expected bone directions", () => {
    const rig = new Rig(1).at(0, {
      "R.az": -90,
      "R.el": 90,
      "R.knee": 90,
      "armL.az": 0,
      "armL.el": 90,
      "armL.elbow": 90,
      "armR.az": -90,
      "armR.el": 180,
    });
    const { bones, root } = makeFigure(MAN);
    applyRotations(bones, rig.localRotations(0));
    root.updateMatrixWorld(true);
    const at = (k: BoneKey) => bones[k].getWorldPosition(new THREE.Vector3());
    const direction = (from: BoneKey, to: BoneKey) => at(to).sub(at(from)).normalize().toArray().map((x) => +x.toFixed(6) + 0);
    expect(direction("rightUpLeg", "rightLeg")).toEqual([-1, 0, 0]); // horizontal, out to the character's right
    expect(direction("rightLeg", "rightFoot")).toEqual([0, -1, 0]); // knee bent: shin hangs down
    expect(direction("leftArm", "leftForeArm")).toEqual([0, 0, 1]); // left upper arm straight forward
    expect(direction("leftForeArm", "leftHand")[1]).toBeGreaterThan(0.95); // elbow flexed: forearm points up
    expect(direction("rightArm", "rightForeArm")).toEqual([0, 1, 0]); // right arm overhead
  });

  it("includes key, pin and flight boundary times in the sampled tracks", () => {
    const rig = new Rig(1, { fps: 10 }).at(0.333, { pitch: 5 }).pin("L", 0.111, 0.222).flight(0.444, 0.555);
    const clip = rig.build("times", MAN);
    const times = Array.from(track(clip, "hips.quaternion").times);
    for (const t of [0.333, 0.111, 0.222, 0.444, 0.555]) {
      const at = rig.clipTime(t);
      expect(times.some((x) => Math.abs(x - at) < 1e-5), String(t)).toBe(true);
    }
    expect(times[0]).toBe(0);
    expect(times[times.length - 1]).toBeCloseTo(clip.duration, 6);
  });
});
