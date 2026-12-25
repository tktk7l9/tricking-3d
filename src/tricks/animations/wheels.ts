import { Rig, type Pose } from "../rig";
import { armL, armR, armsDown, head, legL, legR, legsAbsorb, torso } from "./poses";
import { backflipOff, lunge, skip } from "./runups";

/* The cartwheels and the roundoff, which also leads into the big backflips. */

/** Left cartwheel along +X, the way it is done to go on from it: a long step onto
 * the bent left leg, both arms down from overhead, left hand, right hand, the
 * right leg swinging all the way over to the floor, and the chest pulled up as
 * the left foot comes down behind it. It ends facing the way it came. */
const CART: [number, Pose][] = [
  [0, { heading: 90, pitch: 12, twist: 0, ...legL(54, 4, 52), ...legR(34, -180, 16, 0, 30), ...torso(6, 0, 0), ...armL(162, 30, 6), ...armR(166, -40, 6), ...head(-6) }],
  [0.18, { pitch: 54, twist: -8, ...legL(82, 8, 50), ...legR(30, -176, 6, 0, 28), ...torso(22, 0, 0), ...armL(150, 30, 4), ...armR(150, -60, 6), ...head(-10) }],
  [0.32, { pitch: 100, twist: -34, ...legL(80, 22, 14, 0, 32), ...legR(44, -150, 4, 0, 30), ...torso(24, 12, 0), ...armL(135, 60, 2), ...armR(140, -80, 6), ...head(-14) }],
  [0.43, { pitch: 140, twist: -62, ...legL(62, 58, 8, 0, 30), ...legR(56, -112, 4, 0, 30), ...torso(8, 28, 0), ...armL(160, 85, 2), ...armR(152, -85, 2), ...head(-14) }],
  [0.55, { pitch: 183, twist: -90, ...legL(58, 80, 34, 0, 30), ...legR(62, -84, 8, 0, 30), ...torso(0, 6, 0), ...armL(158, 90, 2), ...armR(158, -90, 2), ...head(-14) }],
  [0.67, { pitch: 222, twist: -116, ...legL(50, 104, 42, 0, 30), ...legR(70, -60, 10, 0, 20), ...torso(8, -22, 0), ...armL(150, 85, 6), ...armR(162, -80, 2), ...head(-10) }],
  [0.79, { pitch: 258, twist: -146, ...legL(40, 146, 24, 0, 30), ...legR(86, -22, 22, 0, 12), ...torso(24, -15, 0), ...armL(120, 85, 14), ...armR(164, -60, 2), ...head(-6) }],
  [0.89, { pitch: 304, twist: -168, ...legL(28, 172, 16, 0, 25), ...legR(62, -8, 34), ...torso(18, 0, 0), ...armL(130, 60, 14), ...armR(140, -60, 14), ...head(-4) }],
  [0.99, { pitch: 345, twist: -178, ...legL(20, 174, 22, 0, 25), ...legR(30, -6, 30), ...torso(2, 0, 0), ...armL(160, 50, 8), ...armR(160, -50, 8), ...head(-8) }],
];

/** Off the right foot, up onto the toes, right, left, and down again. */
function standAfterCart(r: Rig, D: number) {
  r.at(1.12 / D, { pitch: 358, twist: -180, ...legR(8, -6, 8, 0, 18), ...legL(10, 174, 8, 0, 18), ...torso(-6, 0, 0), ...armL(172, 50, 6), ...armR(172, -50, 6) });
  r.at(1.34 / D, { pitch: 360, ...legR(16, -6, 22), ...legL(14, 174, 20), ...torso(4, 0, 0), ...armL(100, 50, 14), ...armR(100, -50, 14), ...head(0) });
  r.at(1, { ...legR(12, -6, 14), ...legL(12, 174, 14), ...armsDown, ...torso(0, 0, 0) });
}

/** Left cartwheel along +X: left foot, left hand, right hand, right foot, left foot. */
export function buildCartwheel(): Rig {
  const D = 1.6;
  const r = new Rig(D, { hands: true });
  r.stepIn(0, CART[0][1], lunge);
  for (const [t, pose] of CART) r.at(t / D, pose);
  r.pin("L", 0, 0.39 / D);
  r.pin("handL", 0.32 / D, 0.66 / D, { from: "L", by: [0.88, -0.06] });
  r.pin("handR", 0.45 / D, 0.82 / D, { from: "L", by: [1.36, 0] });
  r.pin("R", 0.79 / D, 1, { from: "L", by: [2.25, 0] });
  standAfterCart(r, D);
  return r;
}

/** Left cartwheel on the left hand alone: it stays until the right foot is
 * down, and the right arm stays out of the way. */
export function buildOneHandedCartwheel(): Rig {
  const D = 1.6;
  const r = new Rig(D, { hands: true });
  r.stepIn(0, CART[0][1], lunge);
  for (const [t, pose] of CART) r.at(t / D, t < 0.3 ? pose : { ...pose, ...armR(34, -60, 70), ...(t === 0.55 ? { side: -6 } : {}) });
  r.pin("L", 0, 0.39 / D);
  r.pin("handL", 0.32 / D, 0.77 / D, { from: "L", by: [1.02, -0.02] });
  r.pin("R", 0.79 / D, 1, { from: "L", by: [1.92, 0] });
  standAfterCart(r, D);
  return r;
}

/** The way onto the hands in a roundoff and over them: out of a hurdle, long and
 * low, the arms straight by the ears; the legs meet as they pass over the hands
 * and the body makes its half turn, arched, so that it can snap round after. */
const ROUND: [number, Pose][] = [
  [0, CART[0][1]],
  [0.16, CART[1][1]],
  [0.28, CART[2][1]],
  [0.39, { pitch: 140, twist: -68, ...legL(56, 58, 6, 0, 30), ...legR(48, -112, 2, 0, 30), ...torso(6, 24, 0), ...armL(160, 85, 2), ...armR(158, -80, 2), ...head(-14) }],
  [0.49, { pitch: 178, twist: -112, ...legL(18, 80, 2, 0, 30), ...legR(20, -80, 0, 0, 30), ...torso(-6, 4, 0), ...armL(166, 70, 2), ...armR(166, -70, 2), ...head(-14) }],
  [0.585, { pitch: 197, twist: -158, ...legL(-10, 5, 2, 0, 30), ...legR(-10, -5, 2, 0, 30), ...torso(-10, 0, 0), ...armL(166, 50, 2), ...armR(166, -50, 2), ...head(-12) }],
  [0.67, { pitch: 214, twist: -178, ...legL(30, 0, 2, 0, 25), ...legR(30, 0, 2, 0, 25), ...torso(4, 0, 0), ...armL(146, 20, 2), ...armR(146, -20, 2), ...head(-4) }],
];

/** Up to the push off the hands of a roundoff, at 0.67 s. */
function overTheHands(D: number): Rig {
  const r = new Rig(D, { hands: true });
  r.stepIn(0, ROUND[0][1], skip);
  for (const [t, pose] of ROUND) r.at(t / D, pose);
  r.pin("L", 0, 0.35 / D);
  r.pin("handL", 0.28 / D, 0.6 / D, { from: "L", by: [0.9, 0.08] });
  r.pin("handR", 0.4 / D, 0.65 / D, { from: "L", by: [1.12, -0.2] });
  return r;
}

/** Roundoff: off the hands late, the straight legs whip down and both feet land
 * together, the trunk still level with the arms by the ears; then the chest comes
 * up. It ends facing the way it came. */
export function buildRoundoff(): Rig {
  const D = 1.6;
  const r = overTheHands(D);
  r.flight(0.67 / D, 0.86 / D, { travel: [0.55, 0] });
  r.at(0.765 / D, { pitch: 242, twist: -180, ...legL(66, 0, 4, 0, 10), ...legR(66, 0, 4, 0, 10), ...torso(14, 0, 0), ...armL(168, 40, 4), ...armR(168, -40, 4), ...head(-6) });
  r.at(0.86 / D, { pitch: 274, ...legL(88, 0, 32), ...legR(88, 0, 32), ...torso(20, 0, 0), ...armL(168, 40, 6), ...armR(168, -40, 6), ...head(-8) });
  r.at(1 / D, { pitch: 322, ...legL(64, 0, 26), ...legR(64, 0, 26), ...torso(12, 0, 0), ...armL(164, 40, 8), ...armR(164, -40, 8), ...head(-8) });
  r.at(1.2 / D, { pitch: 350, ...legL(24, 0, 30), ...legR(24, 0, 30), ...torso(4, 0, 0), ...armL(166, 40, 8), ...armR(166, -40, 8), ...head(-4) });
  r.at(1.36 / D, { pitch: 360, ...legL(12, 0, 18), ...legR(12, 0, 18), ...torso(2, 0, 0), ...armL(110, 50, 14), ...armR(110, -50, 14), ...head(0, 0, 0) });
  r.at(1, { pitch: 360, twist: -180, ...legL(10, 0, 14), ...legR(10, 0, 14), ...armsDown, ...torso(0, 0, 0) });
  return r;
}

/** The roundoff that leads into another trick: the whole body snaps round faster,
 * so that the chest is up and the feet land ahead of it. */
function roundoffIn(): Rig {
  const D = 1.6;
  const r = overTheHands(D);
  r.flight(0.67 / D, 0.87 / D, { travel: [0.5, 0] });
  r.at(0.76 / D, { pitch: 262, twist: -180, ...legL(60, 0, 14, 0, 10), ...legR(60, 0, 14, 0, 10), ...torso(16, 0, 0), ...armL(166, 40, 6), ...armR(166, -40, 6), ...head(-4) });
  r.at(0.82 / D, { pitch: 304, ...legL(52, 0, 28), ...legR(52, 0, 28), ...torso(14, 0, 0) });
  r.at(0.87 / D, { pitch: 332, ...legL(34, 0, 38), ...legR(34, 0, 38), ...torso(10, 0, 0), ...armL(155, 40, 8), ...armR(155, -40, 8) });
  r.at(1, { pitch: 360, ...legsAbsorb, ...torso(5, 0, 0) });
  return r;
}

/** Into the big backflips, out of a roundoff: both feet land ahead of the body,
 * which keeps its speed and its turning backwards and goes straight up again. */
export const roundoffPunch = (r: Rig, u: number, lean = 15) =>
  r.takeoff(u, backflipOff(lean), {
    off: "both",
    steps: [],
    through: roundoffIn().through,
    speed: 2.5,
    direction: 180,
    drive: 0.2,
    fall: -1.2,
    low: 0.14,
    plant: { pitch: 18, ...legL(20, 6, 28), ...legR(20, -6, 28), ...torso(8, 0, 0), ...armL(150, 35, 10), ...armR(150, -35, 10) },
    load: { pitch: 12, ...torso(10, 0, 0), ...armL(145, 35, 20), ...armR(145, -35, 20) },
  });
