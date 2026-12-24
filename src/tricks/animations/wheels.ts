import type { Channel } from "../pose";
import { Rig, type Pose } from "../rig";
import { armL, armR, armsDown, head, legL, legR, legsAbsorb, torso } from "./poses";
import { backflipOff, lunge, skip } from "./runups";

/* The cartwheels and the roundoff, which also leads into the big backflips. */

/** The way onto the hands: a lunge onto the left foot along +X, the trunk goes
 * down over it while the right leg swings up behind, and the body turns to the
 * right about its own axis, so that the left hand comes down first and the body
 * passes over the hands sideways, its legs apart. */
const WHEEL: [number, Pose][] = [
  [0, { heading: 90, pitch: 12, twist: 0, ...legL(54, 4, 52), ...legR(34, -180, 16, 0, 30), ...torso(6, 0, 0) }],
  [0.2, { pitch: 48, twist: -4, ...legL(82, 6, 58), ...legR(28, -178, 8, 0, 25), ...torso(18, 0, 0) }],
  [0.38, { pitch: 100, twist: -32, ...legL(96, 22, 42), ...legR(38, -150, 3, 0, 30), ...torso(28, 0, 0) }],
  [0.53, { pitch: 144, twist: -62, ...legL(68, 58, 14, 0, 25), ...legR(50, -115, 0, 0, 30), ...torso(10, 0, 0) }],
  [0.68, { pitch: 180, twist: -90, ...legL(52, 90, 0, 0, 30), ...legR(52, -90, 0, 0, 30), ...torso(0, 0, 0) }],
];

/** The other half of a cartwheel is the same run backwards, left and right exchanged. */
const mirrored = (pose: Pose): Pose => {
  const out: Pose = {};
  for (const [ch, v] of Object.entries(pose) as [Channel, number][]) {
    const other = ch.replace(/^(arm)?([LR])\./, (_, arm = "", side) => `${arm}${side === "L" ? "R" : "L"}.`) as Channel;
    out[other] = /az$/.test(ch) ? -v : ch === "pitch" ? 360 - v : ch === "twist" ? -180 - v : v;
  }
  return out;
};
const HALF = WHEEL[WHEEL.length - 1][0];

/** The left foot is down behind the right one and the body has come up. */
function standAfterWheel(r: Rig, u: number) {
  r.at(u, { pitch: 360, twist: -180, ...legR(18, -6, 21), ...legL(19, 174, 24, 0, 5), ...armL(80, 30, 15), ...armR(80, -30, 15), ...torso(4, 0, 0) });
  r.at(1, { pitch: 360, twist: -180, ...legR(12, -6, 14), ...legL(14, 174, 17), ...armsDown, ...torso(0, 0, 0) });
}

/** Left cartwheel along +X: left foot, left hand, right hand, right foot, left
 * foot. It ends facing the way it came. */
export function buildCartwheel(): Rig {
  const D = 1.8;
  const r = new Rig(D, { hands: true });
  const up = { ...armL(168, 40, 6), ...armR(168, -40, 6) };
  r.stepIn(0, WHEEL[0][1], lunge);
  for (const [t, pose] of WHEEL) {
    r.at(t / D, { ...pose, ...up });
    r.at((2 * HALF - t) / D, { ...mirrored(pose), ...up });
  }
  r.pin("L", 0, 0.42 / D);
  r.pin("handL", 0.39 / D, 0.82 / D);
  r.pin("handR", 0.54 / D, 0.97 / D);
  r.pin("R", 0.95 / D, 1);
  standAfterWheel(r, 1.5 / D);
  return r;
}

/** Left cartwheel on the left hand alone: it stays until the right foot is
 * down, and the right arm stays out of the way. */
export function buildOneHandedCartwheel(): Rig {
  const D = 1.8;
  const r = new Rig(D, { hands: true });
  const left = armL(168, 40, 6);
  r.stepIn(0, WHEEL[0][1], lunge);
  for (const [t, pose] of WHEEL) {
    r.at(t / D, { ...pose, ...left, ...(t < 0.1 ? armR(168, -40, 6) : armR(30, -65, 60)) });
    r.at((2 * HALF - t) / D, { ...mirrored(pose), ...left, ...armR(30, -65, 60) });
  }
  r.pin("L", 0, 0.42 / D);
  r.pin("handL", 0.39 / D, 0.97 / D);
  r.pin("R", 0.95 / D, 1);
  standAfterWheel(r, 1.5 / D);
  return r;
}

/** Roundoff: the same way in, faster and out of a skip, but the legs meet over
 * the hands while the body goes on turning; it pushes off the hands and snaps
 * both feet down together, facing the way it came. */
export function buildRoundoff(): Rig {
  const D = 1.6;
  const r = new Rig(D, { hands: true });
  const up = { ...armL(168, 40, 6), ...armR(168, -40, 6) };
  r.stepIn(0, WHEEL[0][1], skip);
  for (const [t, pose] of WHEEL.slice(0, 3)) r.at((0.76 * t) / D, { ...pose, ...up });
  r.at(0.42 / D, { pitch: 144, twist: -62, ...legL(52, 58, 6, 0, 25), ...legR(42, -115, 0, 0, 30), ...torso(8, 0, 0), ...up });
  r.at(0.54 / D, { pitch: 180, twist: -100, ...legL(20, 80, 0, 0, 30), ...legR(20, -80, 0, 0, 30), ...torso(-4, 0, 0), ...up });
  r.at(0.67 / D, { pitch: 213, twist: -155, ...legL(4, 5, 0, 0, 30), ...legR(4, -5, 0, 0, 30), ...torso(-6, 0, 0), ...up });
  r.pin("L", 0, 0.32 / D);
  r.pin("handL", 0.3 / D, 0.64 / D);
  r.pin("handR", 0.45 / D, 0.67 / D);
  // Snap down: off the hands the legs whip down in front of the hips and the
  // chest comes up, so that both feet land together under the body.
  r.flight(0.67 / D, 0.87 / D, { travel: [0.5, 0] });
  r.at(0.75 / D, { pitch: 262, twist: -178, ...legL(48, 0, 26, 0, 10), ...legR(48, 0, 26, 0, 10), ...torso(18, 0, 0), ...up, ...head(10, 0, 0) });
  r.at(0.82 / D, { pitch: 316, twist: -180, ...legL(42, 0, 26), ...legR(42, 0, 26), ...torso(14, 0, 0), ...up, ...head(5, 0, 0) });
  r.at(0.87 / D, { pitch: 342, twist: -180, ...legL(20, 0, 28), ...legR(20, 0, 28), ...torso(8, 0, 0), ...armL(155, 40, 8), ...armR(155, -40, 8) });
  r.at(1.04 / D, { pitch: 357, ...legL(26, 0, 45), ...legR(26, 0, 45), ...torso(8, 0, 0), ...armL(120, 20, 15), ...armR(120, -20, 15) });
  r.at(1.26 / D, { pitch: 360, ...legL(32, 0, 55), ...legR(32, 0, 55), ...torso(10, 0, 0), ...armL(70, 30, 20), ...armR(70, -30, 20), ...head(0, 0, 0) });
  r.at(1, { pitch: 360, twist: -180, ...legsAbsorb, ...armsDown, ...torso(5, 0, 0) });
  return r;
}

/** Into the big backflips, out of a roundoff: both feet land ahead of the body,
 * which keeps its speed and its turning backwards and goes straight up again. */
export const roundoffPunch = (r: Rig, u: number, lean = 15) =>
  r.takeoff(u, backflipOff(lean), {
    off: "both",
    steps: [],
    through: buildRoundoff().through,
    speed: 2.5,
    direction: 180,
    drive: 0.2,
    fall: -1.2,
    low: 0.14,
    plant: { pitch: 18, ...legL(20, 6, 28), ...legR(20, -6, 28), ...torso(8, 0, 0), ...armL(150, 35, 10), ...armR(150, -35, 10) },
    load: { pitch: 12, ...torso(10, 0, 0), ...armL(145, 35, 20), ...armR(145, -35, 20) },
  });
