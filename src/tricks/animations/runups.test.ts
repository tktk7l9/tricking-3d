import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { MAN, WOMAN, centreOfMass, contactPositions, makeSkeleton, type Body } from "../body";
import { TRICKS } from "../catalog";
import { FloorRig } from "../floor";
import { place } from "../ik";
import { angularMomentum } from "../spin";
import { framesOf } from "../testFigure";
import { TRICK_FACTORIES } from "./index";

/* Every trick has to bring its own speed and turning: nobody floats up from a
 * straight leg. The clips are checked from the outside, on what the centre of
 * mass and the angular momentum of the built motion do. */

const G = 9.81;

/** The built clip of a trick and how its centre of mass moves. */
function play(id: string, body: Body) {
  const rig = TRICK_FACTORIES[id]();
  const frames = framesOf(rig.build(id, body));
  const skel = makeSkeleton(body);
  const feet: [number, number][] = [];
  const com = frames.map((f) => {
    place(skel, f.local, f.hips);
    const { L, R } = contactPositions(body, skel);
    feet.push([L.y, R.y]);
    return centreOfMass(body, skel);
  });
  const end = frames[frames.length - 1].t;
  /** The centre of mass at any time. */
  const at = (t: number) => {
    const k = Math.max(1, frames.findIndex((f) => f.t >= t));
    const [a, b] = [frames[k - 1].t, frames[k].t];
    return com[k - 1].clone().lerp(com[k], (t - a) / (b - a));
  };
  const H = 0.03;
  /** Speed over the floor (m/s). */
  const speed = (t: number) => {
    const d = at(t + H).sub(at(t - H)).divideScalar(2 * H);
    return Math.hypot(d.x, d.z);
  };
  /** Force from the outside on the body, in body weights. */
  const force = (t: number) => {
    const a = at(t + H).add(at(t - H)).addScaledVector(at(t), -2).divideScalar(H * H * G);
    return a.setY(a.y + 1).length();
  };
  /** Mean angular momentum between two times. */
  const turning = (t0: number, t1: number) => {
    const part = frames.filter((f) => f.t > t0 - 1e-4 && f.t < t1 + 1e-4);
    const sum = new THREE.Vector3();
    angularMomentum(body, part).forEach((h, k) => sum.addScaledVector(h, part[k + 1].t - part[k].t));
    return sum.divideScalar(part[part.length - 1].t - part[0].t);
  };
  const times = (t0: number, t1: number) =>
    Array.from({ length: Math.floor((t1 - t0) / 0.01) + 1 }, (_, i) => t0 + i * 0.01).filter((t) => t > H && t < end - H);
  return { rig, feet, at, speed, force, turning, times, end };
}

const most = (values: number[]) => Math.max(...values);

describe.each([
  ["man", MAN],
  ["woman", WOMAN],
])("way into the trick, %s", (_name, body) => {
  it.each(TRICKS.map((t) => [t.id]))("%s", (id) => {
    const { rig, feet, at, speed, force, turning, times, end } = play(id, body);

    // From standing still where the camera looks, and never hit or pulled by anything but the floor.
    expect(Math.max(...feet[0]), "both feet on the floor").toBeLessThan(0.01);
    expect(most(times(0, 0.08).map(speed)), "stands still").toBeLessThan(0.05);
    expect(Math.hypot(at(0).x, at(0).z), "at the origin").toBeLessThan(0.1);
    expect(most(times(0, end).map(force)), "strongest force").toBeLessThan(8.5);

    const when = rig.moments;
    if (!when) {
      // Down onto a hand: the steps bring the speed that carries the body over it. A power
      // move starts lower and slower, and gathers its turning on the floor.
      expect(most(times(0, 1.2).map(speed)), "speed of the steps").toBeGreaterThan(rig instanceof FloorRig ? 0.8 : 1);
      return;
    }
    const { step, plant, off, landing } = when;
    const steps = plant > step + 0.01;
    const run = most(times(0, plant).map(speed));
    if (steps) expect(run, "speed of the run-up").toBeGreaterThan(0.6);
    expect(run, "speed of the run-up").toBeLessThan(3);

    // Loaded: the body sinks over bent legs and is pushed up with several times its weight.
    const lowest = Math.min(...times(steps ? plant : 0, off).map((t) => at(t).y));
    expect(at(off).y - lowest, "sinks before the takeoff").toBeGreaterThan(0.2);
    const push = most(times(plant + 0.03, off - 0.03).map(force));
    expect(push, "push off the floor").toBeGreaterThan(2.5);
    expect(push, "push off the floor").toBeLessThan(6.5);

    // The floor turns the body: what it turns with in the air comes from that push.
    const air = turning(off, landing);
    const share = (t0: number, t1: number) => turning(t0, t1).dot(air) / air.lengthSq();
    const [before, after] = [share(plant, plant + 0.03), share(off - 0.05, off)];
    expect(before, "turning before the push").toBeLessThan(0.5);
    expect(after, "turning at the takeoff").toBeGreaterThan(0.3);
    expect(after - before, "turning gained in the push").toBeGreaterThan(0.35);
  });
});
