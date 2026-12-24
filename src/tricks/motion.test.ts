import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { mixamoBoneName } from "./authoring";
import { BONES, MAN, WOMAN, centreOfMass, massPoints } from "./body";
import { Rig } from "./rig";
import { angularMomentum, type Turning } from "./spin";
import { makeFigure } from "./testFigure";

/* The laws of motion the clips have to obey, checked on small made-up jumps.
 * (animations/plausibility.test.ts checks the real tricks.) */

const G = 9.81;

type Jump = { rig: Rig; clip: THREE.AnimationClip; takeoff: number; landing: number };

function jump(shape: (rig: Rig) => Rig): Jump {
  const rig = shape(new Rig(2).pin("L", 0, 0.25).flight(0.25, 0.75, { travel: [0, 1] }).pin("L", 0.75, 1));
  const clip = rig.build("jump", MAN);
  return { rig, clip, takeoff: rig.clipTime(0.25), landing: rig.clipTime(0.75) };
}

const upright = (rig: Rig) => rig;
/** A tucked back flip, authored at a constant turning speed. */
const flip = (rig: Rig) =>
  rig
    .start({ pitch: 0 })
    .at(0.25, { pitch: 0, "L.el": 0, "R.el": 0, "L.knee": 0, "R.knee": 0 })
    .at(0.5, { pitch: -180, "L.el": 120, "R.el": 120, "L.knee": 130, "R.knee": 130 })
    .at(0.75, { pitch: -360, "L.el": 0, "R.el": 0, "L.knee": 0, "R.knee": 0 });

/** The centre of mass at each time. */
function centres(clip: THREE.AnimationClip, times: number[]): THREE.Vector3[] {
  const figure = makeFigure(MAN);
  const mixer = new THREE.AnimationMixer(figure.root);
  mixer.clipAction(clip).play();
  return times.map((t) => {
    mixer.setTime(t);
    figure.root.updateMatrixWorld(true);
    return centreOfMass(MAN, figure.bones);
  });
}

/** The keyframes of a clip between two times. */
function framesBetween(clip: THREE.AnimationClip, t0: number, t1: number): Turning[] {
  const track = Object.fromEntries(clip.tracks.map((t) => [t.name, t]));
  const times = clip.tracks[0].times;
  const out: Turning[] = [];
  for (let i = 0; i < times.length; i++) {
    if (times[i] < t0 - 1e-4 || times[i] > t1 + 1e-4) continue;
    const local = Object.fromEntries(
      BONES.map((k) => [k, new THREE.Quaternion().fromArray(track[`${mixamoBoneName(k)}.quaternion`].values, i * 4)]),
    ) as Turning["local"];
    out.push({ t: times[i], local });
  }
  return out;
}

const range = (from: number, to: number, n: number) =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);

describe.each([
  ["man", MAN],
  ["woman", WOMAN],
])("body of a %s", (_name, body) => {
  it("is the same on both sides", () => {
    for (const side of ["leftArm", "leftHand", "leftLeg", "leftToe"] as const) {
      const [x, y, z] = body.joints[side].offset;
      const right = body.joints[side.replace("left", "right") as "rightArm"].offset;
      expect(right, side).toEqual([0 - x, y, z]);
    }
  });

  it("weighs one body and balances just above the hips when it stands", () => {
    const { points, joints } = body;
    expect(points.reduce((sum, p) => sum + p.mass, 0)).toBeCloseTo(1, 9);
    const { bones } = makeFigure(body);
    const com = centreOfMass(body, bones);
    expect(com.x).toBeCloseTo(0, 6);
    expect(com.y - joints.hips.offset[1]).toBeGreaterThan(0);
    expect(com.y - joints.hips.offset[1]).toBeLessThan(0.2);
    // The point masses are given about that centre.
    const around = massPoints(body, bones);
    for (const axis of [0, 1, 2]) expect(points.reduce((sum, p, i) => sum + p.mass * around[i * 3 + axis], 0)).toBeCloseTo(0, 9);
  });
});

describe("flight", () => {
  it.each([
    ["upright", upright],
    ["flipping", flip],
  ])("throws the centre of mass on a parabola, %s", (_, shape) => {
    const { clip, takeoff, landing } = jump(shape);
    const times = range(takeoff, landing, 12);
    const path = centres(clip, times);
    const h = times[1] - times[0];
    const speed = path[12].clone().sub(path[0]).divideScalar(landing - takeoff);
    for (let i = 1; i < 12; i++) {
      const fall = (path[i + 1].y - 2 * path[i].y + path[i - 1].y) / h ** 2;
      expect(fall, `acceleration at ${times[i].toFixed(2)} s`).toBeGreaterThan(-G - 1);
      expect(fall, `acceleration at ${times[i].toFixed(2)} s`).toBeLessThan(-G + 1);
      // Nothing pushes sideways in the air, so the ground speed stays.
      const now = path[i + 1].clone().sub(path[i - 1]).divideScalar(2 * h);
      expect(now.x).toBeCloseTo(speed.x, 1);
      expect(now.z).toBeCloseTo(speed.z, 1);
    }
  });

  it("keeps the angular momentum, so a tuck turns faster than a stretched body", () => {
    const { clip, takeoff, landing } = jump(flip);
    const frames = framesBetween(clip, takeoff, landing);
    const H = angularMomentum(MAN, frames);
    const mean = H.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(H.length);
    const spread = Math.sqrt(H.reduce((sum, h) => sum + h.distanceToSquared(mean), 0) / H.length);
    expect(mean.x, "turns backward").toBeLessThan(0);
    expect(spread / mean.length()).toBeLessThan(0.2);

    // The flip was authored at one speed; the body turns fastest where it is tucked.
    const speed = frames.slice(1).map((f, i) => f.local.hips.angleTo(frames[i].local.hips) / (f.t - frames[i].t));
    const n = speed.length;
    const average = (from: number, to: number) => {
      const part = speed.slice(Math.floor(from * n), Math.ceil(to * n));
      return part.reduce((a, b) => a + b, 0) / part.length;
    };
    expect(average(0.4, 0.6)).toBeGreaterThan(1.3 * average(0, 0.15));
    expect(average(0.4, 0.6)).toBeGreaterThan(1.3 * average(0.85, 1));
  });
});

describe("floor", () => {
  it("sinks before the takeoff, gives way on the landing and stands up again", () => {
    const { clip, takeoff, landing } = jump(upright);
    const standing = centres(clip, [0])[0].y;
    const before = centres(clip, range(0, takeoff, 40)).map((c) => c.y);
    expect(Math.min(...before)).toBeLessThan(standing - 0.08);
    // It rises into the jump instead of leaving the floor from a standstill.
    expect(before[40]).toBeGreaterThan(before[37]);

    const after = centres(clip, range(landing, clip.duration - 1e-3, 40)).map((c) => c.y);
    expect(Math.min(...after)).toBeLessThan(after[0] - 0.08);
    expect(after[40]).toBeCloseTo(standing, 1);
  });

  it("has no sudden change of speed at the takeoff and the landing", () => {
    const { clip, takeoff, landing } = jump(upright);
    const h = 0.01;
    for (const at of [takeoff, landing]) {
      const [a, b, c, d] = centres(clip, [at - 2 * h, at - h, at + h, at + 2 * h]);
      const [into, out] = [b.clone().sub(a).divideScalar(h), d.clone().sub(c).divideScalar(h)];
      // A few g of push for three hundredths of a second at most.
      expect(out.distanceTo(into), `at ${at.toFixed(2)} s`).toBeLessThan(1.5);
    }
  });
});
