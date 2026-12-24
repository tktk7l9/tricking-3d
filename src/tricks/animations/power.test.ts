import { describe, expect, it } from "vitest";
import * as THREE from "three";
import type { BoneKey } from "../../character/Character";
import { MAN, WOMAN, centreOfMass, contactPositions, makeSkeleton, type Body } from "../body";
import { place, worldPos, worldQuat } from "../ik";
import { framesOf } from "../testFigure";
import { TRICKS } from "../catalog";
import { POWER } from "./power";

/* The power moves, seen from the outside: what touches the floor when, and what the
 * centre of mass and the hips of the built motion do. */

const G = 9.81;
/** A part of the body that comes this close to the floor touches it (metres). */
const TOUCH = 0.03;

/** The joints the way in and the way out are told by. */
const JOINTS = ["hips", "head", "leftForeArm", "leftHand", "rightHand", "leftFoot", "rightFoot"] as const;

type Part = BoneKey | "footL" | "footR" | "handL" | "handR";

type Played = ReturnType<typeof watch>;
const played = new Map<Body, Map<string, Played>>([[MAN, new Map()], [WOMAN, new Map()]]);
/** The move, built only once for all the tests that look at it. */
function play(id: string, body: Body): Played {
  const known = played.get(body)!;
  if (!known.has(id)) known.set(id, watch(id, body));
  return known.get(id)!;
}

function watch(id: string, body: Body) {
  const frames = framesOf(POWER[id]().build(id, body));
  const skel = makeSkeleton(body);
  let turned = 0;
  let last: THREE.Quaternion | null = null;
  const samples = frames.map((f) => {
    place(skel, f.local, f.hips);
    const low = new Map<Part, number>();
    for (const { bone, at } of body.skin) {
      low.set(bone, Math.min(low.get(bone) ?? Infinity, at.clone().applyMatrix4(skel[bone].matrixWorld).y));
    }
    const skin = Math.min(...low.values());
    const { L, R, handL, handR } = contactPositions(body, skel);
    low.set("footL", L.y).set("footR", R.y).set("handL", handL.y).set("handR", handR.y);
    // How far the hips have gone round about the vertical.
    const q = worldQuat(skel.hips);
    if (last) {
      const step = q.clone().multiply(last.clone().invert());
      turned += (2 * Math.atan2(step.w < 0 ? -step.y : step.y, Math.abs(step.w)) * 180) / Math.PI;
    }
    last = q;
    const joints = Object.fromEntries(JOINTS.map((k) => [k, worldPos(skel[k])])) as Record<(typeof JOINTS)[number], THREE.Vector3>;
    const feet = worldPos(skel.leftFoot).distanceTo(worldPos(skel.rightFoot));
    const hands = worldPos(skel.leftHand).distanceTo(worldPos(skel.rightHand));
    return { t: f.t, low, skin, com: centreOfMass(body, skel), turned, feet, hands, joints };
  });
  const end = samples[samples.length - 1].t;
  /** The turns themselves: after the NY and before the way into the freeze or the pose. */
  const middle = samples.filter((s) => s.t > 2.95 && s.t < end - OUT[CONTRACTS[id].ends]);
  /** Share of the turns during which a part touches the floor. */
  const share = (part: Part) => middle.filter((s) => s.low.get(part)! < TOUCH).length / middle.length;
  /** The force of the floor straight up, in body weights, at every frame. */
  const step = 2;
  const dt = samples[1].t - samples[0].t;
  const force = samples.slice(step, -step).map((s, i) => {
    const [a, b] = [samples[i], samples[i + 2 * step]];
    return { s, up: 1 + (a.com.y - 2 * s.com.y + b.com.y) / (step * dt) ** 2 / G };
  });
  return { samples, middle, share, force, turned, end };
}

const HANDS: Part[] = ["handL", "handR"];
const FEET: Part[] = ["footL", "footR"];
const BACK: Part[] = ["hips", "spine", "spine1", "spine2", "leftShoulder", "rightShoulder"];

/** How a move ends, and the seconds that takes at the most. */
type Ending = "chair" | "stance" | "squat" | "seat";
const OUT: Record<Ending, number> = { chair: 2.05, stance: 3.15, squat: 2.45, seat: 2.05 };

/** Turns to the left, the parts that carry the body (and for how much of the time at
 * least), and the parts that stay off the floor. */
type Contract = { ends: Ending; turns: number; on: Partial<Record<Part, number>>; off: Part[] };
const MILL: Partial<Record<Part, number>> = { spine2: 0.05, leftShoulder: 0.1, rightShoulder: 0.05, head: 0.3 };
const HEAD: Partial<Record<Part, number>> = { head: 1 };
const CONTRACTS: Record<string, Contract> = {
  swipes: { ends: "stance", turns: 1.9, on: { handL: 0.4, handR: 0.35, footL: 0.3 }, off: ["head", ...BACK] },
  windmill: { ends: "chair", turns: 3, on: { ...MILL, handL: 0.2, handR: 0.3 }, off: FEET },
  nutcracker: { ends: "chair", turns: 3, on: MILL, off: [...FEET, ...HANDS] },
  "egg-roll": { ends: "chair", turns: 4, on: { ...MILL, spine2: 0.04 }, off: FEET },
  "baby-windmill": { ends: "chair", turns: 5, on: MILL, off: FEET },
  "elio-windmill": { ends: "chair", turns: 4, on: MILL, off: FEET },
  headspin: { ends: "chair", turns: 5, on: { ...HEAD, handL: 0.4, handR: 0.4 }, off: [...FEET, ...BACK] },
  "headspin-open": { ends: "chair", turns: 4, on: HEAD, off: [...FEET, ...BACK] },
  "headspin-endless": { ends: "chair", turns: 5.5, on: HEAD, off: [...FEET, ...BACK] },
  "headspin-egg": { ends: "chair", turns: 6.5, on: HEAD, off: [...FEET, ...BACK] },
  "headspin-radar": { ends: "chair", turns: 5.5, on: HEAD, off: [...FEET, ...BACK] },
  drill: { ends: "stance", turns: 7, on: HEAD, off: [...FEET, ...BACK] },
  "back-spin": { ends: "seat", turns: 5, on: { spine2: 0.9, spine1: 0.9 }, off: [...FEET, ...HANDS] },
  "shoulder-spin": { ends: "seat", turns: 5, on: { leftShoulder: 0.9, leftArm: 0.9 }, off: [...FEET, "hips", "handR"] },
  "side-spin": { ends: "chair", turns: 4.5, on: { leftArm: 0.9 }, off: [...FEET, "head", "rightShoulder", "rightArm"] },
  flare: { ends: "squat", turns: 1, on: { handL: 0.45, handR: 0.45 }, off: [...FEET, "head", "spine1", "spine2"] },
  "closed-flare": { ends: "squat", turns: 1, on: { handL: 0.45, handR: 0.45 }, off: [...FEET, "head", "spine1", "spine2"] },
  turtle: { ends: "chair", turns: 4, on: { handL: 0.6, handR: 0.6 }, off: [...FEET, "head", ...BACK] },
  cricket: { ends: "chair", turns: 4, on: { handL: 0.6, handR: 0.4 }, off: [...FEET, "head", ...BACK] },
  jackhammer: { ends: "chair", turns: 3.5, on: { handL: 0.6 }, off: [...FEET, "handR", "head", ...BACK] },
  "air-turtle": { ends: "chair", turns: 4, on: { handL: 0.5, handR: 0.5 }, off: [...FEET, "head", ...BACK] },
  ufo: { ends: "chair", turns: 4, on: { handL: 0.6, handR: 0.6 }, off: [...FEET, "head", ...BACK] },
  "a-trax": { ends: "chair", turns: 3.8, on: { ...HEAD, handL: 0.4, handR: 0.4 }, off: [...FEET, ...BACK] },
  "a-trax-wrapped": { ends: "chair", turns: 3.8, on: { ...HEAD, handL: 0.4, handR: 0.4 }, off: [...FEET, ...BACK] },
  "1990": { ends: "stance", turns: 3.5, on: { handL: 1 }, off: [...FEET, "handR", "head", ...BACK] },
  "2000": { ends: "stance", turns: 3.5, on: { handL: 1 }, off: [...FEET, "head", ...BACK] },
  "air-trax": { ends: "stance", turns: 3.8, on: { handL: 0.4, handR: 0.4 }, off: [...FEET, "head", ...BACK] },
  "elbow-air-trax": { ends: "chair", turns: 3.8, on: { leftForeArm: 0.4, rightForeArm: 0.3 }, off: [...FEET, ...BACK] },
};

it("covers every power move of the catalogue", () => {
  const ids = TRICKS.filter((t) => t.category === "power").map((t) => t.id);
  expect(Object.keys(CONTRACTS).sort()).toEqual([...ids].sort());
  expect(Object.keys(POWER).sort()).toEqual([...ids].sort());
});

describe.each([
  ["man", MAN],
  ["woman", WOMAN],
])("%s", (_name, body) => {
  describe.each(Object.entries(CONTRACTS))("%s", (id, { ends, turns, on, off }) => {
    const { samples, middle, share, force, turned } = play(id, body);

    it("is carried by a floor that pushes and never pulls, and by nothing else", () => {
      for (const { s, up } of force) {
        const at = `t=${s.t.toFixed(2)}`;
        expect(up, `${at}: force of the floor`).toBeGreaterThan(-0.35);
        expect(up, `${at}: force of the floor`).toBeLessThan(5);
        // Nothing near the floor: only gravity is left.
        if (Math.min(...s.low.values()) > 0.06) expect(up, `${at}: nothing touches the floor`).toBeLessThan(0.6);
      }
    });

    it("does not sink into the floor", () => {
      for (const s of samples) expect(s.skin, `t=${s.t.toFixed(2)}`).toBeGreaterThan(-0.032);
    });

    it("goes round to the left on the parts that carry it", () => {
      expect(turned / 360, "turns").toBeGreaterThan(turns);
      for (const [part, least] of Object.entries(on) as [Part, number][]) expect(share(part), `${part} on the floor`).toBeGreaterThanOrEqual(least - 0.02);
      for (const part of off) expect(share(part), `${part} off the floor`).toBeLessThan(0.02);
      expect(middle.length).toBeGreaterThan(20);
    });

    it("goes in with an NY: a step across, a wide stance, then the right hand before the left one", () => {
      const down = (part: Part) => samples.findIndex((s) => s.low.get(part)! < 0.01);
      const [right, left] = [down("handR"), down("handL")];
      expect(right, "right hand").toBeGreaterThan(0);
      // Moves that go on over the shoulder or the right elbow may leave the left hand out.
      if (left > 0) expect(samples[left].t - samples[right].t, "left hand after the right one").toBeGreaterThan(0.05);
      const steps = samples.slice(0, right);
      const side = (s: (typeof samples)[number]) => s.joints.rightFoot.x - s.joints.leftFoot.x;
      expect(Math.max(...steps.map(side)), "right foot across the left one").toBeGreaterThan(0.1);
      expect(Math.max(...steps.filter((s) => s.low.get("footL")! < 0.01 && s.low.get("footR")! < 0.01).map((s) => -side(s))), "wide stance").toBeGreaterThan(0.4);
      expect(samples[right].low.get("footR")!, "right foot still on the floor").toBeLessThan(0.02);
      expect(samples[right].low.get("footL")!, "left leg already swinging").toBeGreaterThan(0.05);
    });

    it("ends still, in the chair or a pose", () => {
      const final = samples.filter((s) => s.t > samples[samples.length - 1].t - 0.7);
      const last = final[final.length - 1];
      for (const joint of JOINTS) {
        expect(Math.max(...final.map((s) => s.joints[joint].distanceTo(last.joints[joint]))), `${joint} moves`).toBeLessThan(0.03);
      }
      const on = [...last.low].filter(([, y]) => y < TOUCH).map(([part]) => part);
      const { hips, head, leftForeArm, leftHand, leftFoot, rightFoot } = last.joints;
      if (ends === "chair") {
        expect(on).toEqual(expect.arrayContaining(["head", ...HANDS]));
        expect(Math.min(leftFoot.y, rightFoot.y), "feet in the air").toBeGreaterThan(0.3);
        expect(Math.hypot(leftForeArm.x - leftHand.x, leftForeArm.z - leftHand.z), "forearm upright").toBeLessThan(0.12);
        expect(leftForeArm.distanceTo(hips), "elbow under the flank").toBeLessThan(0.35);
        expect(hips.y - leftForeArm.y, "hips over the elbow").toBeGreaterThan(0.1);
      } else {
        expect(on).toEqual(expect.arrayContaining(["footR"]));
        expect(head.y - hips.y, "head up").toBeGreaterThan(0.3);
        if (ends === "seat") expect(on).toEqual(expect.arrayContaining(["hips", "handL"]));
        else expect(on).toEqual(expect.arrayContaining(["footL"]));
        if (ends === "squat") expect(on).toContain("handR");
        if (ends === "stance") expect(head.y, "standing").toBeGreaterThan(1.3);
      }
    });
  });

  it("the air flare leaves the floor on every turn, the headspin glides let go of it with both hands", () => {
    const air = play("air-trax", body).samples.map((s) => Math.min(...s.low.values()) > TOUCH);
    expect(air.filter((up, i) => up && !air[i - 1]).length, "flights").toBeGreaterThanOrEqual(4);
    for (const id of ["headspin-open", "headspin-endless", "headspin-egg", "headspin-radar", "drill"]) {
      const { samples } = play(id, body);
      const longest = samples.reduce((best, s) => {
        const free = HANDS.every((h) => s.low.get(h)! > TOUCH);
        const run = free ? best.run + 1 : 0;
        return { run, most: Math.max(best.most, run) };
      }, { run: 0, most: 0 }).most;
      expect(longest * (samples[1].t - samples[0].t), `${id}: seconds without hands`).toBeGreaterThan(1);
    }
  });

  it("a spin gets faster when the legs come to the axis", () => {
    /** Turns per second around a time. */
    const pace = (id: string, t: number) => {
      const { samples } = play(id, body);
      const at = (u: number) => samples.reduce((a, b) => (Math.abs(b.t - u) < Math.abs(a.t - u) ? b : a)).turned;
      return (at(t + 0.15) - at(t - 0.15)) / 0.3 / 360;
    };
    expect(pace("drill", 3.7), "drill, closed").toBeGreaterThan(1.8 * pace("drill", 2.6));
    expect(pace("headspin-egg", 3.9), "egg, folded").toBeGreaterThan(1.3 * pace("headspin-egg", 2.7));
  });

  it("the Marshall keeps the legs together where the Thomas flare opens them; the 2000 lays one hand over the other", () => {
    expect(Math.max(...play("closed-flare", body).middle.map((s) => s.feet))).toBeLessThan(0.35);
    expect(Math.min(...play("flare", body).middle.map((s) => s.feet))).toBeGreaterThan(0.6);
    const laid = play("2000", body).middle;
    expect(Math.max(...laid.map((s) => s.hands))).toBeLessThan(0.05);
    for (const s of laid) expect(s.low.get("handR")!, `t=${s.t.toFixed(2)}`).toBeGreaterThan(s.low.get("handL")! + 0.02);
  });
});
