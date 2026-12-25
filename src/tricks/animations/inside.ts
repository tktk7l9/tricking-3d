import { Rig, type Pose } from "../rig";
import { armL, armR, armsDown, armsTight, armsWide, head, legL, legR, settle, stepDownBehind, torso } from "./poses";
import { butterflyStep, hurdle, scootStep } from "./runups";

/** Butterfly kick: horizontal flat spin, right leg then left leg swing up, land on the right foot. */
export function buildButterflyKick(): Rig {
  const D = 1.7;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.8, { travel: [0.4, 0.15] });
  r.at(0.52, {
    heading: 170,
    pitch: 80,
    ...legR(-30, -40, 10),
    ...legL(-10, 40, 10),
    ...armsWide,
    ...torso(-10, 0, 0),
    ...head(-30, 0),
  });
  r.at(0.62, {
    heading: 250,
    pitch: 75,
    ...legR(10, -25, 10),
    ...legL(-30, 35, 10),
    ...torso(-10, 0, 0),
  });
  r.at(0.72, {
    heading: 310,
    pitch: 50,
    ...legR(60, -10, 20),
    ...legL(0, 30, 10),
    ...torso(0, 0, 0),
    ...head(-10, 0),
  });
  r.at(0.8, {
    heading: 345,
    pitch: 25,
    ...legR(50, 0, 30),
    ...legL(-10, 30, 10),
    ...armL(60, 90, 20),
    ...armR(60, -90, 20),
    ...torso(20, 0, 0),
    ...head(0, 0),
  });
  r.pin("R", 0.8, 1);
  // The trailing left leg folds as it swings in under the body.
  r.at(0.84, { ...legL(10, 15, 90, 0, -40) });
  settle(r, "L", 0.88, 0.94, { heading: 360, pitch: 0 });
  r.at(0.88, { ...torso(10, 0, 0) });
  r.at(1, { ...armsDown, ...torso(5, 0, 0) });
  return r;
}

/** Butterfly Kick Switch: the butterfly kick's takeoff and flat swing, but the
 * legs switch in the air so the left leg comes down first and lands in
 * complete while the right leg stays up behind. */
export function buildButterflyKickSwitch(): Rig {
  const D = 1.7;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.8, { travel: [0.4, 0.15] });
  r.at(0.52, { heading: 170, pitch: 80, ...legR(-30, -40, 10), ...legL(-10, 40, 10), ...armsWide, ...torso(-10, 0, 0), ...head(-30, 0) });
  r.at(0.62, { heading: 250, pitch: 75, ...legR(10, -25, 10), ...legL(-30, 35, 10), ...torso(-10, 0, 0) });
  // The switch: the right leg swings back up while the left leg comes through.
  r.at(0.71, { heading: 305, pitch: 55, ...legR(-25, -25, 15), ...legL(35, 20, 20), ...torso(0, 0, 0), ...head(-10, 0) });
  r.at(0.8, {
    heading: 345,
    pitch: 25,
    ...legL(45, 0, 30),
    ...legR(-25, -30, 35),
    ...armL(60, 90, 20),
    ...armR(60, -90, 20),
    ...torso(20, 0, 0),
    ...head(0, 0),
  });
  r.pin("L", 0.8, 1);
  r.at(0.9, { heading: 355, pitch: 5, ...legL(25, 0, 35), ...legR(-25, -25, 40), ...torso(10, 0, 0) });
  r.at(1, { heading: 360, pitch: 0, ...legL(20, 0, 35), ...legR(-25, -20, 45), ...armsDown, ...torso(5, 0, 0) });
  return r;
}

/** Butterfly twist: butterfly takeoff, 360° twist about the body's long axis
 * while horizontal, landing complete on the left (takeoff) foot. */
export function buildButterflyTwist(): Rig {
  const D = 1.8;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.8, { travel: [0.4, 0.15] });
  r.at(0.52, {
    heading: 150,
    pitch: 85,
    twist: 90,
    ...legR(-12, -8, 5),
    ...legL(-12, 8, 5),
    ...armsTight,
    ...torso(-5, 0, 0),
    ...head(-20, 30),
  });
  r.at(0.62, {
    heading: 215,
    pitch: 85,
    twist: 200,
    ...legR(-10, -5, 5),
    ...legL(-10, 5, 5),
    ...head(-20, 30),
  });
  r.at(0.7, {
    heading: 265,
    pitch: 80,
    twist: 290,
    ...legL(20, 10, 10),
    ...legR(-15, -10, 5),
    ...armL(80, 60, 40),
    ...armR(80, -60, 40),
    ...head(-20, 10),
  });
  r.at(0.8, {
    heading: 320,
    pitch: 30,
    twist: 360,
    ...legL(55, 10, 30),
    ...legR(-20, -20, 10),
    ...armsWide,
    ...torso(20, 0, 0),
    ...head(0, 0),
  });
  r.pin("L", 0.8, 1);
  r.at(0.84, { ...legR(10, -15, 90, 0, -40) });
  settle(r, "R", 0.88, 0.94, { heading: 360, pitch: 0, twist: 360 });
  r.at(0.88, { ...torso(10, 0, 0) });
  r.at(1, { ...armsDown, ...torso(5, 0, 0) });
  return r;
}

/** Aerial: no-handed left cartwheel. Takeoff from the left foot, right leg
 * kicks over first and lands first (hyper). */
export function buildAerial(): Rig {
  const D = 1.7;
  const r = new Rig(D);
  const up = { ...armL(165, 90, 5), ...armR(165, -90, 5) };
  hurdle(r, 0.3);
  r.flight(0.3, 0.72, { travel: [0.9, 0] });
  r.at(0.42, { roll: -130, ...legL(10, 85, 10), ...legR(10, -90, 0), ...torso(0, 10, 0), ...up });
  r.at(0.52, { roll: -200, ...legL(0, 85, 0), ...legR(0, -85, 0), ...torso(0, 0, 0), ...up });
  r.at(0.62, { roll: -265, ...legL(10, 85, 5), ...legR(20, -85, 5), ...torso(0, -10, 0), ...armL(120, 90, 10), ...armR(120, -90, 10) });
  r.at(0.72, { roll: -310, ...legL(20, 80, 10), ...legR(45, -70, 35), ...torso(0, -15, 0), ...armsWide });
  r.pin("R", 0.72, 0.96);
  r.at(0.86, { roll: -345, ...legL(35, 55, 35), ...legR(30, -45, 35), ...torso(0, -10, 0) });
  // The left foot comes down in the final stance, so neither foot slides once both are down.
  r.at(0.92, { roll: -358, ...legL(25, 15, 50, 0, -25), ...legR(10, -15, 20), ...torso(0, -4, 0) });
  r.at(0.96, { roll: -360, ...legL(10, 15, 20), ...legR(10, -15, 20), ...torso(0, 0, 0) });
  r.pin("L", 0.96, 1);
  r.at(1, { roll: -360, ...legL(10, 15, 20), ...legR(10, -15, 20), ...torso(0, 0, 0), ...armsDown, ...head(0, 0, 0) });
  return r;
}

/** Aerial twist: the aerial's takeoff and side-to-side rotation with a full
 * left twist about the body's long axis while upside down (an inverted
 * butterfly twist); arms and legs pull in to twist, and the left foot lands
 * first (complete). */
export function buildAerialTwist(): Rig {
  const D = 1.8;
  const r = new Rig(D);
  hurdle(r, 0.3);
  r.flight(0.3, 0.74, { travel: [0.9, 0] });
  r.at(0.4, { roll: -125, twist: 30, ...legL(10, 50, 10), ...legR(10, -50, 0), ...torso(0, 5, 0), ...armsTight, ...head(-10, 20, 0) });
  r.at(0.48, { roll: -185, twist: 150, ...legL(0, 8, 0), ...legR(0, -8, 0), ...torso(0, 0, 0), ...armsTight, ...head(-10, 20, 0) });
  r.at(0.56, { roll: -235, twist: 270, ...legL(0, 8, 0), ...legR(0, -8, 0), ...armsTight, ...head(-10, 20, 0) });
  // The twist ends early and the roll comes almost upright before touchdown,
  // so the straight left leg reaches the floor while the right knee stays up.
  r.at(0.64, { roll: -290, twist: 350, ...legL(15, 25, 10), ...legR(20, -40, 40), ...armL(90, 90, 20), ...armR(90, -90, 20), ...head(-5, 0, 0) });
  r.at(0.74, { roll: -345, twist: 360, ...legL(15, 20, 15), ...legR(45, -45, 100), ...torso(0, -5, 0), ...armsWide, ...head(0, 0, 0) });
  r.pin("L", 0.74, 1);
  settle(r, "R", 0.84, 0.91, { roll: -360, twist: 360 }, 12);
  r.at(0.84, { ...torso(0, 0, 0) });
  r.at(1, { ...torso(0, 0, 0), ...armsDown, ...head(0, 0, 0) });
  return r;
}

/** The scoots travel along +X like a low cartwheel to the left. The right foot
 * is planted turned away from where they go and the left one steps past it, so
 * that the body is wound up to the right (twist past -90) over a deep lunge. It
 * unwinds onto the left hand beside the left foot, both legs leave the floor
 * together and the right one swings high over the top. */
const SCOOT_IN: [number, Pose][] = [
  [0, { heading: 90, pitch: 4, twist: -55, ...legL(-24, 25, 50), ...legR(17, 32, 18), ...torso(10, 0, 0), ...armL(50, 40, 20), ...armR(40, -60, 20), ...head(0, 35) }],
  [0.14, { pitch: 2, twist: -100, ...legL(64, 20, 78, -20, 10), ...legR(48, 16, 71), ...torso(14, 0, 0), ...armL(65, 75, 15), ...armR(60, -50, 15), ...head(0, 55) }],
  [0.27, { pitch: 0, twist: -128, ...legL(57, 71, 62, -50, 30), ...legR(72, 6, 94), ...torso(18, 0, 10), ...armL(72, 104, 8), ...armR(78, -40, 10), ...head(0, 65) }],
  [0.36, { pitch: 14, twist: -112, ...legL(66, 38, 92, -60, 30), ...legR(72, -5, 99, 0, 15), ...torso(14, 14, 14), ...armL(78, 96, 4), ...armR(92, -70, 6), ...head(0, 55) }],
  [0.45, { pitch: 48, twist: -94, ...legL(117, 25, 114, -60, 35), ...legR(56, 61, 77, 0, 35), ...torso(10, 30, 8), ...armL(92, 90, 2), ...armR(98, -88, 4), ...head(-6, 30) }],
];

/** The rest of the scoot: both legs off the floor on the left hand alone, the
 * right one straight up and over, the left one tucked under it and down close to
 * the hand, which then pushes off; the right leg sweeps down behind and lifts the
 * chest. */
const SCOOT_OVER: [number, Pose][] = [
  [0.53, { pitch: 64, twist: -90, ...legL(134, 47, 122, -30, 25), ...legR(54, 96, 38, 0, 45), ...torso(8, 24, 0), ...armL(88, 90, 16), ...armR(86, -90, 4), ...head(-10, 10) }],
  [0.61, { pitch: 86, roll: 0, twist: -90, ...legL(134, 44, 124, 0, 25), ...legR(26, 87, 8, -40, 30), ...torso(10, 12, 0), ...armL(97, 90, 20), ...armR(70, -90, 6), ...head(-10, 0) }],
  [0.68, { pitch: 99, roll: -6, twist: -90, ...legL(138, 40, 104, 0, 10), ...legR(-8, 120, 4, -130, 30), ...torso(14, 13, 0), ...armL(111, 90, 26), ...armR(54, -90, 8) }],
  [0.77, { pitch: 123, roll: -18, twist: -95, ...legL(132, 40, 12, 0, 30), ...legR(-30, 94, 4, -180, 30), ...torso(14, 10, 0), ...armL(118, 84, 36), ...armR(48, -80, 12) }],
  [0.85, { pitch: 160, roll: -22, twist: -112, ...legL(136, 22, 8, 0, 15), ...legR(-34, 110, 6, -180, 30), ...torso(18, 8, 0), ...armL(138, 90, 28), ...armR(60, -60, 20) }],
  [0.93, { pitch: 210, roll: -14, twist: -140, ...legL(130, 4, 14), ...legR(-30, 135, 8, -180, 30), ...torso(18, 4, 0), ...armL(125, 70, 20), ...armR(66, -70, 20), ...head(-6, 0) }],
  [1.02, { pitch: 258, roll: 0, twist: -163, ...legL(102, -8, 22), ...legR(-20, 160, 8, -180, 30), ...torso(16, 0, 0), ...armL(100, 60, 16), ...armR(66, -72, 18), ...head(-10, 0) }],
  [1.12, { pitch: 302, twist: -176, ...legL(64, 0, 22), ...legR(-8, 168, 20, -180, 20), ...torso(12, 0, 0), ...armL(100, 70, 16), ...armR(88, -70, 16), ...head(-10, 0) }],
  [1.26, { pitch: 346, twist: -180, ...legL(28, 4, 30), ...legR(20, 172, 30, -180, 20), ...torso(6, 0, 0), ...armsWide, ...head(-4, 0) }],
];

/** Scoot: right foot, left hand, left foot, and the right leg stays behind. */
export function buildScoot(): Rig {
  const D = 2;
  const r = new Rig(D, { hands: true });
  r.stepIn(0, SCOOT_IN[0][1], scootStep);
  for (const [t, pose] of [...SCOOT_IN, ...SCOOT_OVER]) r.at(t / D, pose);
  r.at(1, { pitch: 360, ...legL(15, 5, 30), ...legR(25, 170, 45, -180, -20), ...torso(5, 0, 0), ...armsDown, ...head(0, 0) });
  r.pin("R", 0, 0.53 / D);
  r.pin("L", 0.77 / D, 1, { from: "R", by: [1.3, 0.25] });
  r.pin("handL", 0.45 / D, 0.88 / D, { from: "R", by: [1.05, 0.1] });
  return r;
}

/** The masterscoot along +X: over the right foot the left leg swings from the
 * front all the way back while the body tips to the left, onto the left hand and
 * then the right one; the hips pass high over them, the left leg tucks through
 * and lands, and the right one goes over the top. */
const MASTER: [number, Pose][] = [
  [0, { heading: 90, pitch: 4, twist: -60, ...legL(48, 10, 60), ...legR(10, 50, 16), ...torso(6, 0, 0), ...armL(60, 60, 20), ...armR(50, -90, 20), ...head(0, 30) }],
  [0.15, { pitch: 12, twist: -78, ...legL(4, 20, 50), ...legR(26, 52, 35), ...torso(12, 0, 0), ...armL(75, 85, 12), ...armR(70, -90, 14), ...head(0, 45) }],
  [0.29, { pitch: 36, twist: -88, ...legL(-30, 30, 34, 0, 20), ...legR(56, 75, 63, 0, 10), ...torso(16, 14, 0), ...armL(95, 90, 5), ...armR(110, -90, 8), ...head(-4, 40) }],
  [0.41, { pitch: 64, twist: -92, ...legL(-18, 50, 40, 0, 30), ...legR(68, 92, 52, 0, 30), ...torso(12, 24, 0), ...armL(94, 82, 2), ...armR(150, -85, 5), ...head(-10, 20) }],
  [0.51, { pitch: 88, twist: -91, ...legL(20, 62, 50, 0, 30), ...legR(46, 92, 6, -30, 45), ...torso(8, 20, 0), ...armL(103, 82, 4), ...armR(160, -88, 4), ...head(-12, 0) }],
  [0.6, { pitch: 116, twist: -92, ...legL(84, 62, 92, 0, 20), ...legR(-12, 100, 4, -110, 30), ...torso(8, 24, 0), ...armL(122, 95, 10), ...armR(198, -88, 2) }],
  [0.69, { pitch: 147, twist: -101, ...legL(146, 58, 122, 0, 10), ...legR(-30, 92, 2, -180, 30), ...torso(8, 26, 0), ...armL(152, 100, 26), ...armR(219, -46, 2) }],
  [0.79, { pitch: 181, twist: -121, ...legL(158, 10, 96, 0, 10), ...legR(-32, 112, 4, -180, 30), ...torso(8, 6, 0), ...armL(150, 80, 30), ...armR(185, -15, 48) }],
  [0.88, { pitch: 214, twist: -142, ...legL(144, -32, 53, 0, 20), ...legR(-32, 134, 20, -180, 30), ...torso(10, 0, 0), ...armL(125, 70, 20), ...armR(135, 10, 70), ...head(-8, 0) }],
  [0.97, { pitch: 250, twist: -160, ...legL(112, -20, 26, 0, 15), ...legR(-22, 160, 16, -180, 30), ...torso(14, 0, 0), ...armL(105, 65, 16), ...armR(110, -20, 30), ...head(-10, 0) }],
  [1.08, { pitch: 299, twist: -175, ...legL(68, -4, 24), ...legR(-8, 168, 20, -180, 20), ...torso(12, 0, 0), ...armL(100, 70, 16), ...armR(98, -60, 20) }],
  [1.24, { pitch: 346, twist: -180, ...legL(28, 4, 30), ...legR(20, 172, 30, -180, 20), ...torso(6, 0, 0), ...armsWide, ...head(-4, 0) }],
];

/** Masterscoot: from the hyper landing (right foot down, left leg in front),
 * both hands and nearly the height of a cartwheel, onto the left foot. */
export function buildMasterscoot(): Rig {
  const D = 2;
  const r = new Rig(D, { hands: true });
  r.stepIn(0, MASTER[0][1], scootStep);
  for (const [t, pose] of MASTER) r.at(t / D, pose);
  r.at(1, { pitch: 360, ...legL(15, 5, 30), ...legR(25, 170, 45, -180, -20), ...torso(5, 0, 0), ...armsDown, ...head(0, 0) });
  r.pin("R", 0, 0.5 / D);
  r.pin("L", 0.95 / D, 1, { from: "R", by: [1.5, 0.1] });
  r.pin("handL", 0.41 / D, 0.75 / D, { from: "R", by: [0.95, 0.12] });
  r.pin("handR", 0.69 / D, 0.93 / D, { from: "R", by: [1.24, -0.1] });
  return r;
}

/** From the left hand to a hyper landing: both legs pass over the hand, the right
 * one first and all the way down, while the left one comes through in front. */
const SCOOT_HYPER: [number, Pose][] = [
  [0.61, { pitch: 84, twist: -90, ...legL(116, 58, 116, 0, 30), ...legR(26, 87, 8, -40, 30), ...torso(10, 12, 0), ...armL(97, 90, 20), ...armR(70, -90, 6), ...head(-10, 0) }],
  [0.7, { pitch: 104, twist: -90, ...legL(58, 74, 44, 0, 30), ...legR(-22, 100, 4, -140, 30), ...torso(14, 14, 0), ...armL(114, 90, 20), ...armR(56, -90, 8) }],
  [0.79, { pitch: 144, twist: -98, ...legL(50, 80, 40, 0, 30), ...legR(-70, 98, 20, -180, 30), ...torso(16, 12, 0), ...armL(134, 100, 26), ...armR(48, -80, 12) }],
  [0.86, { pitch: 188, twist: -120, ...legL(48, 90, 46, 0, 30), ...legR(-120, 116, 60, -180, 25), ...torso(16, -2, 0), ...armL(164, 60, 30), ...armR(60, -60, 20) }],
  [0.94, { pitch: 242, twist: -150, ...legL(46, 80, 40, 0, 30), ...legR(-128, 160, 52, -180, 15), ...torso(18, -8, 0), ...armL(130, -42, 8), ...armR(75, -55, 20), ...head(-6, 0) }],
  [1.05, { pitch: 294, twist: -170, ...legL(58, 40, 44, 0, 20), ...legR(-96, 180, 68, -180), ...torso(14, 0, 0), ...armL(105, 0, 16), ...armR(90, -65, 16), ...head(-10, 0) }],
  [1.2, { pitch: 342, twist: -180, ...legL(70, 14, 70), ...legR(-36, 175, 38, -180), ...torso(8, 0, 0), ...armsWide, ...head(-4, 0) }],
];

/** Scoot Hyper: the scoot's way onto the left hand, but the right leg swings all
 * the way over and lands first (hyper), with the left leg up in front. */
export function buildScootHyper(): Rig {
  const D = 2;
  const r = new Rig(D, { hands: true });
  r.stepIn(0, SCOOT_IN[0][1], scootStep);
  for (const [t, pose] of [...SCOOT_IN, SCOOT_OVER[0], ...SCOOT_HYPER]) r.at(t / D, pose);
  r.at(1, { pitch: 360, ...legL(55, 10, 90, 0, -30), ...legR(-15, 175, 30, -180), ...torso(5, 0, 0), ...armsDown, ...head(0, 0) });
  r.pin("R", 0, 0.53 / D);
  r.pin("R", 0.94 / D, 1, { from: "R", by: [1.75, 0.08] });
  r.pin("handL", 0.45 / D, 0.92 / D, { from: "R", by: [1.05, 0.1] });
  return r;
}

/** Butterfly Twist Round: the butterfly twist with a right-leg round kick as
 * the body comes up after the twist, before the left foot lands. */
export function buildButterflyTwistRound(): Rig {
  const D = 1.9;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.84, { travel: [0.4, 0.15] });
  r.at(0.5, { heading: 150, pitch: 85, twist: 100, ...legR(-12, -8, 5), ...legL(-12, 8, 5), ...armsTight, ...torso(-5, 0, 0), ...head(-20, 30) });
  r.at(0.58, { heading: 215, pitch: 85, twist: 230, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...head(-20, 30) });
  r.at(0.65, { heading: 265, pitch: 70, twist: 340, ...legL(20, 10, 10), ...legR(-15, -10, 5), ...armL(80, 60, 40), ...armR(80, -60, 40), ...head(-20, 10) });
  // Chamber, then the round kick as the body comes up.
  r.at(0.71, { heading: 300, pitch: 45, twist: 360, ...legL(30, 15, 20), ...legR(60, -60, 120, 60), ...armL(80, 90, 40), ...armR(80, -60, 60), ...torso(-5, 5, 0), ...head(-10, 0) });
  r.at(0.77, { heading: 330, pitch: 10, ...legL(35, 15, 30), ...legR(118, 5, 5, 70), ...armL(40, 130, 30), ...armR(60, -20, 70), ...torso(0, 15, -10), ...head(0, 0) });
  r.at(0.84, { heading: 350, pitch: 0, ...legL(25, 8, 25), ...legR(50, -20, 80), ...armsWide, ...torso(8, 0, 0) });
  r.pin("L", 0.84, 1);
  settle(r, "R", 0.9, 0.96, { heading: 360, pitch: 0, twist: 360 });
  r.at(1, { ...armsDown, ...torso(5, 0, 0), ...head(0, 0) });
  return r;
}

/** Butterfly Twist Hyper: the butterfly twist landing in hyper, on the right
 * foot, with the left leg held up and set down after. */
export function buildButterflyTwistHyper(): Rig {
  const D = 1.8;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.8, { travel: [0.4, 0.15] });
  r.at(0.52, { heading: 150, pitch: 85, twist: 90, ...legR(-12, -8, 5), ...legL(-12, 8, 5), ...armsTight, ...torso(-5, 0, 0), ...head(-20, 30) });
  r.at(0.62, { heading: 215, pitch: 85, twist: 200, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...head(-20, 30) });
  r.at(0.7, { heading: 265, pitch: 80, twist: 290, ...legR(20, -10, 10), ...legL(-15, 10, 5), ...armL(80, 60, 40), ...armR(80, -60, 40), ...head(-20, 10) });
  r.at(0.8, { heading: 320, pitch: 30, twist: 360, ...legR(55, -10, 30), ...legL(-20, 20, 10), ...armsWide, ...torso(20, 0, 0), ...head(0, 0) });
  r.pin("R", 0.8, 1);
  r.at(0.84, { ...legL(10, 15, 90, 0, -40) });
  settle(r, "L", 0.88, 0.94, { heading: 360, pitch: 0, twist: 360 });
  r.at(0.88, { ...torso(10, 0, 0) });
  r.at(1, { ...armsDown, ...torso(5, 0, 0) });
  return r;
}

/** Butterfly Twist Swipe: the butterfly twist round whose kick carries on
 * down into a hyper landing on the kicking (right) foot. */
export function buildButterflyTwistSwipe(): Rig {
  const D = 1.9;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.85, { travel: [0.4, 0.15] });
  r.at(0.5, { heading: 150, pitch: 85, twist: 100, ...legR(-12, -8, 5), ...legL(-12, 8, 5), ...armsTight, ...torso(-5, 0, 0), ...head(-20, 30) });
  r.at(0.58, { heading: 215, pitch: 85, twist: 230, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...head(-20, 30) });
  r.at(0.65, { heading: 265, pitch: 70, twist: 340, ...legL(20, 10, 10), ...legR(-15, -10, 5), ...armL(80, 60, 40), ...armR(80, -60, 40), ...head(-20, 10) });
  r.at(0.71, { heading: 300, pitch: 45, twist: 360, ...legL(30, 15, 20), ...legR(60, -60, 120, 60), ...armL(80, 90, 40), ...armR(80, -60, 60), ...torso(-5, 5, 0), ...head(-10, 0) });
  r.at(0.77, { heading: 330, pitch: 10, ...legL(40, 15, 60), ...legR(118, 5, 5, 70), ...armL(40, 130, 30), ...armR(60, -20, 70), ...torso(0, 15, -10), ...head(0, 0) });
  // The swipe: the kicking leg carries on down to land while the left lifts out of its way.
  r.at(0.81, { heading: 345, pitch: 5, ...legL(55, 10, 85, 0, -35), ...legR(55, -10, 45, 30), ...armsWide, ...torso(8, 5, 0) });
  r.at(0.85, { heading: 355, pitch: 0, ...legR(20, -10, 25), ...legL(50, 10, 85, 0, -35), ...armsWide, ...torso(8, 0, 0) });
  r.pin("R", 0.85, 1);
  settle(r, "L", 0.91, 0.96, { heading: 360, pitch: 0, twist: 360 });
  r.at(1, { ...armsDown, ...torso(5, 0, 0), ...head(0, 0) });
  return r;
}

/** Butterfly Twist Axe: the butterfly twist with an axe kick before landing:
 * as the body comes up after the twist the right leg rises straight overhead
 * and is brought down to land first, the left set down after. */
export function buildButterflyTwistAxe(): Rig {
  const D = 1.9;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.84, { travel: [0.4, 0.15] });
  r.at(0.5, { heading: 150, pitch: 85, twist: 100, ...legR(-12, -8, 5), ...legL(-12, 8, 5), ...armsTight, ...torso(-5, 0, 0), ...head(-20, 30) });
  r.at(0.58, { heading: 215, pitch: 85, twist: 230, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...head(-20, 30) });
  r.at(0.65, { heading: 265, pitch: 70, twist: 340, ...legL(20, 10, 10), ...legR(-15, -10, 5), ...armL(80, 60, 40), ...armR(80, -60, 40), ...head(-20, 10) });
  // The axe: the right leg rises straight overhead as the body comes up, then chops down.
  r.at(0.73, { heading: 310, pitch: -5, twist: 360, ...legL(30, 10, 40), ...legR(160, -5, 5), ...armL(80, 90, 30), ...armR(80, -90, 30), ...torso(-10, 0, 0), ...head(-5, 0) });
  r.at(0.79, { heading: 335, pitch: 0, ...legL(45, 10, 70), ...legR(100, -5, 5), ...armsWide, ...torso(10, 0, 0), ...head(0, 0) });
  r.at(0.84, { heading: 350, pitch: 0, ...legR(20, -10, 25), ...legL(50, 10, 85, 0, -35), ...armsWide, ...torso(10, 0, 0) });
  r.pin("R", 0.84, 1);
  settle(r, "L", 0.9, 0.96, { heading: 360, pitch: 0, twist: 360 });
  r.at(1, { ...armsDown, ...torso(5, 0, 0), ...head(0, 0) });
  return r;
}

/** Double Butterfly Twist: the butterfly twist with a second full twist
 * before the left foot lands. */
export function buildDoubleButterflyTwist(): Rig {
  const D = 1.9;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.84, { travel: [0.4, 0.15] });
  r.at(0.5, { heading: 150, pitch: 85, twist: 140, ...legR(-12, -8, 5), ...legL(-12, 8, 5), ...armsTight, ...torso(-5, 0, 0), ...head(-20, 30) });
  r.at(0.58, { heading: 205, pitch: 85, twist: 330, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...armsTight, ...head(-20, 30) });
  r.at(0.66, { heading: 250, pitch: 85, twist: 520, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...armsTight, ...head(-20, 30) });
  r.at(0.75, { heading: 290, pitch: 70, twist: 690, ...legL(20, 10, 10), ...legR(-15, -10, 5), ...armL(80, 60, 40), ...armR(80, -60, 40), ...head(-20, 10) });
  r.at(0.84, { heading: 330, pitch: 30, twist: 720, ...legL(55, 10, 30), ...legR(-20, -20, 10), ...armsWide, ...torso(20, 0, 0), ...head(0, 0) });
  r.pin("L", 0.84, 1);
  r.at(0.87, { ...legR(10, -15, 90, 0, -40) });
  settle(r, "R", 0.91, 0.96, { heading: 360, pitch: 0, twist: 720 });
  r.at(0.91, { ...torso(10, 0, 0) });
  r.at(1, { ...armsDown, ...torso(5, 0, 0) });
  return r;
}

/** Butterfly Twist Doubleleg: the butterfly twist finished with a doubleleg:
 * after the twist both legs swing up round together, straight, before both
 * feet land. */
export function buildButterflyTwistDoubleleg(): Rig {
  const D = 1.9;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.84, { travel: [0.4, 0.15] });
  r.at(0.5, { heading: 150, pitch: 85, twist: 100, ...legR(-12, -8, 5), ...legL(-12, 8, 5), ...armsTight, ...torso(-5, 0, 0), ...head(-20, 30) });
  r.at(0.58, { heading: 215, pitch: 85, twist: 230, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...head(-20, 30) });
  r.at(0.65, { heading: 265, pitch: 70, twist: 340, ...legL(20, 10, 10), ...legR(20, -10, 10), ...armL(80, 60, 40), ...armR(80, -60, 40), ...head(-20, 10) });
  // The doubleleg: both legs fold up together, then swing round straight as one.
  r.at(0.71, { heading: 300, pitch: 35, twist: 360, ...legL(70, 10, 60), ...legR(70, -10, 60), ...armL(110, 60, 10), ...armR(110, -60, 10), ...torso(10, 0, 10), ...head(-10, 10) });
  r.at(0.77, { heading: 330, pitch: 5, ...legL(115, 5, 5), ...legR(115, -5, 5), ...armsWide, ...torso(0, 0, 0), ...head(0, 0) });
  r.at(0.84, { heading: 350, pitch: 0, twist: 360, ...legL(30, 10, 40), ...legR(30, -10, 40), ...armsWide, ...torso(15, 0, 0), ...head(5, 0) });
  r.pin("L", 0.84, 1);
  // Both feet are down: keep their spacing and only soften the knees.
  r.at(1, { heading: 350, pitch: 0, twist: 360, ...legL(30, 10, 45), ...legR(30, -10, 45), ...armsDown, ...torso(5, 0, 0), ...head(0, 0) });
  return r;
}

/** Butterfly Kick Scissor: the butterfly kick with a scissor: after its swing
 * up behind, the right (inside kicking) leg comes through straight-ish into a
 * semi-pike under the body and the right hand grabs its shin, then lets go
 * and the right foot lands as in the butterfly kick. */
export function buildButterflyKickScissor(): Rig {
  const D = 1.8;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.8, { travel: [0.4, 0.15] });
  r.at(0.5, { heading: 160, pitch: 80, ...legR(-30, -40, 10), ...legL(-10, 40, 10), ...armsWide, ...torso(-10, 0, 0), ...head(-30, 0) });
  // The scissor: the right leg semi-piked under the chest, the right hand on its shin.
  r.at(0.58, { heading: 225, pitch: 80, ...legR(105, -10, 15), ...legL(-30, 35, 10), ...armL(80, 90, 20), ...armR(100, -10, 5), ...torso(20, 0, 0), ...head(-20, 0) });
  r.at(0.65, { heading: 270, pitch: 72, ...legR(110, -10, 20), ...legL(-25, 30, 10), ...armL(80, 90, 20), ...armR(100, -10, 5), ...torso(25, 0, 0), ...head(-15, 0) });
  r.at(0.72, { heading: 315, pitch: 50, ...legR(60, -10, 20), ...legL(0, 30, 10), ...armL(70, 90, 20), ...armR(70, -90, 20), ...torso(10, 0, 0), ...head(-10, 0) });
  r.at(0.8, { heading: 345, pitch: 25, ...legR(50, 0, 30), ...legL(-10, 30, 10), ...armL(60, 90, 20), ...armR(60, -90, 20), ...torso(20, 0, 0), ...head(0, 0) });
  r.pin("R", 0.8, 1);
  // The trailing left leg folds as it swings in under the body.
  r.at(0.84, { ...legL(10, 15, 90, 0, -40) });
  settle(r, "L", 0.88, 0.94, { heading: 360, pitch: 0 });
  r.at(0.88, { ...torso(10, 0, 0) });
  r.at(1, { ...armsDown, ...torso(5, 0, 0) });
  return r;
}

/** Butterfly Twist Hawkeye: the butterfly twist whose inside (right) leg, as
 * the body comes up after the twist, hooks against the spin: chambered across
 * the front, it sweeps out straight to the right side, heel first; the left
 * foot lands. */
export function buildButterflyTwistHawkeye(): Rig {
  const D = 1.9;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.84, { travel: [0.4, 0.15] });
  r.at(0.5, { heading: 150, pitch: 85, twist: 100, ...legR(-12, -8, 5), ...legL(-12, 8, 5), ...armsTight, ...torso(-5, 0, 0), ...head(-20, 30) });
  r.at(0.58, { heading: 215, pitch: 85, twist: 230, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...head(-20, 30) });
  r.at(0.65, { heading: 260, pitch: 70, twist: 340, ...legL(20, 10, 10), ...legR(-15, -10, 5), ...armL(80, 60, 40), ...armR(80, -60, 40), ...head(-20, 10) });
  // The right knee crosses in front, then the straight leg hooks out to the right side.
  r.at(0.71, { heading: 285, pitch: 40, twist: 360, ...legL(30, 15, 20), ...legR(80, 35, 120, -20), ...armL(90, 90, 40), ...armR(80, -60, 60), ...torso(5, -5, 10), ...head(-10, 20) });
  r.at(0.77, { heading: 320, pitch: 10, ...legL(35, 15, 30), ...legR(100, -85, 5, 0, 20), ...armL(60, 120, 30), ...armR(50, -110, 40), ...torso(0, 25, 0), ...head(0, -60) });
  r.at(0.84, { heading: 345, pitch: 0, ...legL(25, 8, 25), ...legR(55, -40, 80), ...armsWide, ...torso(8, 0, 0), ...head(0, -20) });
  r.pin("L", 0.84, 1);
  settle(r, "R", 0.9, 0.96, { heading: 360, pitch: 0, twist: 360 });
  r.at(1, { ...armsDown, ...torso(5, 0, 0), ...head(0, 0) });
  return r;
}

/** Double Butterfly Twist Hyper: the double butterfly twist landing in hyper,
 * on the right foot, with the left leg held up and set down after. */
export function buildDoubleButterflyTwistHyper(): Rig {
  const D = 1.9;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.84, { travel: [0.4, 0.15] });
  r.at(0.5, { heading: 150, pitch: 85, twist: 140, ...legR(-12, -8, 5), ...legL(-12, 8, 5), ...armsTight, ...torso(-5, 0, 0), ...head(-20, 30) });
  r.at(0.58, { heading: 205, pitch: 85, twist: 330, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...armsTight, ...head(-20, 30) });
  r.at(0.66, { heading: 250, pitch: 85, twist: 520, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...armsTight, ...head(-20, 30) });
  r.at(0.75, { heading: 290, pitch: 70, twist: 690, ...legR(20, -10, 10), ...legL(-15, 10, 5), ...armL(80, 60, 40), ...armR(80, -60, 40), ...head(-20, 10) });
  r.at(0.84, { heading: 330, pitch: 30, twist: 720, ...legR(55, -10, 30), ...legL(-20, 20, 10), ...armsWide, ...torso(20, 0, 0), ...head(0, 0) });
  r.pin("R", 0.84, 1);
  r.at(0.87, { ...legL(10, 15, 90, 0, -40) });
  settle(r, "L", 0.91, 0.96, { heading: 360, pitch: 0, twist: 720 });
  r.at(0.91, { ...torso(10, 0, 0) });
  r.at(1, { ...armsDown, ...torso(5, 0, 0) });
  return r;
}

/** Triple Butterfly Twist: the butterfly twist with three full twists about
 * the long axis while flat in the air, landing on the left foot (complete). */
export function buildTripleButterflyTwist(): Rig {
  const D = 2.0;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.86, { travel: [0.4, 0.15] });
  r.at(0.49, { heading: 140, pitch: 85, twist: 150, ...legR(-12, -8, 5), ...legL(-12, 8, 5), ...armsTight, ...torso(-5, 0, 0), ...head(-20, 30) });
  r.at(0.56, { heading: 185, pitch: 85, twist: 360, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...armsTight, ...head(-20, 30) });
  r.at(0.63, { heading: 225, pitch: 85, twist: 580, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...armsTight, ...head(-20, 30) });
  r.at(0.7, { heading: 260, pitch: 85, twist: 800, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...armsTight, ...head(-20, 30) });
  r.at(0.78, { heading: 300, pitch: 70, twist: 1050, ...legL(20, 10, 10), ...legR(-15, -10, 5), ...armL(80, 60, 40), ...armR(80, -60, 40), ...head(-20, 10) });
  r.at(0.86, { heading: 335, pitch: 30, twist: 1080, ...legL(55, 10, 30), ...legR(-20, -20, 10), ...armsWide, ...torso(20, 0, 0), ...head(0, 0) });
  r.pin("L", 0.86, 1);
  r.at(0.89, { ...legR(10, -15, 90, 0, -40) });
  settle(r, "R", 0.92, 0.97, { heading: 360, pitch: 0, twist: 1080 });
  r.at(0.92, { ...torso(10, 0, 0) });
  r.at(1, { ...armsDown, ...torso(5, 0, 0) });
  return r;
}

/** Butterfly Twist Hyperhook: the butterfly twist finished with a hyperhook:
 * as the body comes up after the twist, the left leg chambers out to the side
 * and hooks at the target, and the right foot lands first (hyper). */
export function buildButterflyTwistHyperhook(): Rig {
  const D = 1.9;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.84, { travel: [0.4, 0.15] });
  r.at(0.5, { heading: 150, pitch: 85, twist: 100, ...legR(-12, -8, 5), ...legL(-12, 8, 5), ...armsTight, ...torso(-5, 0, 0), ...head(-20, 30) });
  r.at(0.58, { heading: 205, pitch: 85, twist: 230, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...armsTight, ...head(-20, 30) });
  // Coming up out of the twist: chamber the left leg out to the side, then the hook.
  r.at(0.65, { heading: 238, pitch: 55, twist: 340, ...legL(60, 60, 70), ...legR(20, -10, 60), ...armL(70, 20, 90), ...armR(70, -40, 90), ...torso(0, 10, 10), ...head(-10, 30) });
  r.at(0.68, { twist: 360 });
  r.at(0.73, { heading: 265, pitch: 12, ...legL(118, 95, 10, 0, 20), ...legR(20, -10, 60), ...armL(35, 150, 20), ...armR(80, -30, 60), ...torso(0, 25, 0), ...head(0, 20) });
  r.at(0.84, { heading: 335, pitch: 0, ...legL(50, 70, 80), ...legR(20, 0, 30), ...armL(60, 90, 30), ...armR(60, -90, 30), ...torso(8, 10, 0), ...head(0, 0) });
  r.pin("R", 0.84, 1);
  r.at(0.89, { heading: 355, ...legR(15, 0, 30), ...legL(26, 20, 90, 0, -30) });
  stepDownBehind(r, 0.92, 0.96, { heading: 360, pitch: 0, twist: 360 });
  r.at(1, { ...armsDown, ...torso(5, 0, 0) });
  return r;
}

/** Butterfly Twist Double Round: the butterfly twist with two right-leg round
 * kicks as the body comes up, the leg re-chambering between them, before the
 * left foot lands. */
export function buildButterflyTwistDoubleRound(): Rig {
  const D = 2.0;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.85, { travel: [0.4, 0.15] });
  r.at(0.5, { heading: 150, pitch: 85, twist: 110, ...legR(-12, -8, 5), ...legL(-12, 8, 5), ...armsTight, ...torso(-5, 0, 0), ...head(-20, 30) });
  r.at(0.57, { heading: 210, pitch: 85, twist: 250, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...armsTight, ...head(-20, 30) });
  r.at(0.63, { heading: 250, pitch: 65, twist: 345, ...legL(20, 10, 10), ...legR(-15, -10, 5), ...armL(80, 60, 40), ...armR(80, -60, 40), ...head(-20, 10) });
  // Chamber, the first round kick, re-chamber, the second.
  r.at(0.67, { heading: 275, pitch: 40, twist: 360, ...legL(30, 15, 20), ...legR(60, -60, 120, 60), ...armL(80, 90, 40), ...armR(80, -60, 60), ...torso(-5, 5, 0), ...head(-10, 0) });
  r.at(0.71, { heading: 300, pitch: 15, ...legL(35, 15, 30), ...legR(118, 5, 5, 70), ...armL(40, 130, 30), ...armR(60, -20, 70), ...torso(0, 15, -10), ...head(0, 0) });
  r.at(0.75, { heading: 325, pitch: 5, ...legL(35, 15, 30), ...legR(70, -60, 120, 70), ...armL(70, 100, 40), ...armR(70, -50, 60), ...torso(5, 10, 0), ...head(0, 5) });
  r.at(0.8, { heading: 360, pitch: 0, ...legL(30, 12, 30), ...legR(118, 5, 5, 70), ...armL(40, 130, 30), ...armR(60, -20, 70), ...torso(0, 15, -10), ...head(0, 0) });
  r.at(0.85, { heading: 375, pitch: 0, ...legL(25, 8, 25), ...legR(50, -20, 80), ...armsWide, ...torso(8, 0, 0) });
  r.pin("L", 0.85, 1);
  settle(r, "R", 0.91, 0.96, { heading: 385, pitch: 0, twist: 360 });
  r.at(1, { ...armsDown, ...torso(5, 0, 0), ...head(0, 0) });
  return r;
}

/** Double Butterfly Twist Round: the double butterfly twist with a right-leg
 * round kick as the body comes up after the second twist, before the left
 * foot lands. */
export function buildDoubleButterflyTwistRound(): Rig {
  const D = 2.0;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.86, { travel: [0.4, 0.15] });
  r.at(0.49, { heading: 140, pitch: 85, twist: 150, ...legR(-12, -8, 5), ...legL(-12, 8, 5), ...armsTight, ...torso(-5, 0, 0), ...head(-20, 30) });
  r.at(0.56, { heading: 185, pitch: 85, twist: 360, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...armsTight, ...head(-20, 30) });
  r.at(0.63, { heading: 225, pitch: 85, twist: 570, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...armsTight, ...head(-20, 30) });
  r.at(0.69, { heading: 260, pitch: 60, twist: 700, ...legL(20, 10, 10), ...legR(-15, -10, 5), ...armL(80, 60, 40), ...armR(80, -60, 40), ...head(-20, 10) });
  // Chamber, then the round kick as the body comes up.
  r.at(0.73, { heading: 290, pitch: 35, twist: 720, ...legL(30, 15, 20), ...legR(60, -60, 120, 60), ...armL(80, 90, 40), ...armR(80, -60, 60), ...torso(-5, 5, 0), ...head(-10, 0) });
  r.at(0.79, { heading: 325, pitch: 10, ...legL(35, 15, 30), ...legR(118, 5, 5, 70), ...armL(40, 130, 30), ...armR(60, -20, 70), ...torso(0, 15, -10), ...head(0, 0) });
  r.at(0.86, { heading: 350, pitch: 0, ...legL(25, 8, 25), ...legR(50, -20, 80), ...armsWide, ...torso(8, 0, 0) });
  r.pin("L", 0.86, 1);
  settle(r, "R", 0.91, 0.96, { heading: 360, pitch: 0, twist: 720 });
  r.at(1, { ...armsDown, ...torso(5, 0, 0), ...head(0, 0) });
  return r;
}

/** Butterfly Twist Shuriken: the butterfly twist with an outside crescent
 * (shuriken) as the body comes up: the straight left leg sweeps across from
 * the right and comes down to land first (complete), the right set down after. */
export function buildButterflyTwistShuriken(): Rig {
  const D = 1.9;
  const r = new Rig(D);
  butterflyStep(r, 0.42);
  r.flight(0.42, 0.84, { travel: [0.4, 0.15] });
  r.at(0.5, { heading: 150, pitch: 85, twist: 100, ...legR(-12, -8, 5), ...legL(-12, 8, 5), ...armsTight, ...torso(-5, 0, 0), ...head(-20, 30) });
  r.at(0.58, { heading: 205, pitch: 85, twist: 230, ...legR(-10, -5, 5), ...legL(-10, 5, 5), ...armsTight, ...head(-20, 30) });
  r.at(0.65, { heading: 235, pitch: 55, twist: 340, ...legL(40, -20, 30), ...legR(20, -10, 50), ...armL(80, 60, 40), ...armR(80, -60, 40), ...head(-15, 10) });
  r.at(0.68, { twist: 360 });
  // The crescent: the straight left leg sweeps from the right across to the left.
  r.at(0.71, { heading: 255, pitch: 20, ...legL(95, -40, 10), ...legR(40, -10, 80), ...armL(60, 60, 40), ...armR(70, -60, 40), ...torso(5, 0, 10), ...head(0, 20) });
  r.at(0.76, { heading: 300, pitch: 5, ...legL(115, 60, 10), ...legR(35, -10, 70), ...armL(40, 140, 30), ...armR(70, -20, 60), ...torso(5, 15, 0), ...head(0, 10) });
  // The kicking leg comes straight down to land while the right stays tucked up.
  r.at(0.8, { heading: 330, pitch: 0, ...legL(55, 30, 20), ...legR(45, -15, 85), ...armsTight, ...torso(5, 5, 0), ...head(0, 5) });
  r.at(0.84, { heading: 350, pitch: 0, ...legL(20, 8, 30), ...legR(45, -20, 85), ...armL(60, 60, 30), ...armR(60, -60, 30), ...torso(10, 0, 0), ...head(0, 0) });
  r.pin("L", 0.84, 1);
  settle(r, "R", 0.9, 0.96, { heading: 360, pitch: 0, twist: 360 });
  r.at(1, { ...armsDown, ...torso(5, 0, 0), ...head(0, 0) });
  return r;
}

/** Double Aerial Twist: the aerial twist with a second twist about the long
 * axis while upside down, arms and legs pulled in, landing complete on the
 * left foot. */
export function buildDoubleAerialTwist(): Rig {
  const D = 1.8;
  const r = new Rig(D);
  hurdle(r, 0.3);
  r.flight(0.3, 0.76, { travel: [0.9, 0] });
  r.at(0.39, { roll: -120, twist: 60, ...legL(10, 50, 10), ...legR(10, -50, 0), ...torso(0, 5, 0), ...armsTight, ...head(-10, 20, 0) });
  r.at(0.46, { roll: -170, twist: 250, ...legL(0, 8, 0), ...legR(0, -8, 0), ...torso(0, 0, 0), ...armsTight, ...head(-10, 20, 0) });
  r.at(0.53, { roll: -215, twist: 450, ...legL(0, 8, 0), ...legR(0, -8, 0), ...armsTight, ...head(-10, 20, 0) });
  r.at(0.6, { roll: -255, twist: 630, ...legL(0, 8, 0), ...legR(0, -8, 0), ...armsTight, ...head(-10, 20, 0) });
  // The twists end early and the roll comes almost upright before touchdown.
  r.at(0.67, { roll: -300, twist: 710, ...legL(15, 25, 10), ...legR(20, -40, 40), ...armL(90, 90, 20), ...armR(90, -90, 20), ...head(-5, 0, 0) });
  r.at(0.76, { roll: -345, twist: 720, ...legL(15, 20, 15), ...legR(45, -45, 100), ...torso(0, -5, 0), ...armsWide, ...head(0, 0, 0) });
  r.pin("L", 0.76, 1);
  settle(r, "R", 0.85, 0.92, { roll: -360, twist: 720 }, 12);
  r.at(0.85, { ...torso(0, 0, 0) });
  r.at(1, { ...torso(0, 0, 0), ...armsDown, ...head(0, 0, 0) });
  return r;
}

/** Triple Aerial Twist: the aerial twist with two more twists about the long
 * axis while upside down, arms and legs pulled in tight, landing complete on
 * the left foot. */
export function buildTripleAerialTwist(): Rig {
  const D = 1.9;
  const r = new Rig(D);
  hurdle(r, 0.3);
  r.flight(0.3, 0.78, { travel: [0.9, 0] });
  const tight = { ...legL(0, 8, 0), ...legR(0, -8, 0), ...torso(0, 0, 0), ...armsTight, ...head(-10, 20, 0) };
  r.at(0.38, { roll: -115, twist: 80, ...legL(10, 50, 10), ...legR(10, -50, 0), ...torso(0, 5, 0), ...armsTight, ...head(-10, 20, 0) });
  r.at(0.45, { roll: -165, twist: 340, ...tight });
  r.at(0.52, { roll: -210, twist: 600, ...tight });
  r.at(0.59, { roll: -250, twist: 850, ...tight });
  // The twists end early and the roll comes almost upright before touchdown.
  r.at(0.67, { roll: -298, twist: 1050, ...legL(15, 25, 10), ...legR(20, -40, 40), ...armL(90, 90, 20), ...armR(90, -90, 20), ...head(-5, 0, 0) });
  r.at(0.78, { roll: -345, twist: 1080, ...legL(15, 20, 15), ...legR(45, -45, 100), ...torso(0, -5, 0), ...armsWide, ...head(0, 0, 0) });
  r.pin("L", 0.78, 1);
  settle(r, "R", 0.86, 0.93, { roll: -360, twist: 1080 }, 12);
  r.at(0.86, { ...torso(0, 0, 0) });
  r.at(1, { ...torso(0, 0, 0), ...armsDown, ...head(0, 0, 0) });
  return r;
}
