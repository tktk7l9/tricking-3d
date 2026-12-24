import type { Pose, Rig } from "../rig";
import type { RunUp, StepIn } from "../runup";
import { armL, armR, armsUp, armsWide, head, legL, legR, torso } from "./poses";

/* How each family of tricks is entered. Every function here keys the pose in
 * which the body leaves the floor at normalized time `u` and says how it gets
 * there: the steps, the pose in which the pushing foot comes down and the one in
 * which the body is loaded most. runup.ts works out the motion in between. */

/** Both legs at the end of a push, `apart` degrees out to the sides. */
export const pushedOff = (apart: number): Pose => ({ ...legL(0, apart, 5, 0, 35), ...legR(0, -apart, 5, 0, 35) });
const pushedL = legL(0, 5, 5, 0, 35);
const pushedR = legR(0, 0, 5, 0, 35);

/** Swing leg behind the body, just off the floor, before it swings through. */
const trailR = legR(-38, -12, 55, 0, 25);
const trailL = legL(-34, 12, 55, 0, 25);

/** Both arms swung back; from here they come forward and up past the hips. */
const swungBack: Pose = { ...armL(-50, -8, 12), ...armR(-50, 8, 12) };

/* ---- Off the left foot, the right leg swinging through ---- */

/** The run of the J-step: it bends to the left like a J, the left foot is
 * planted ahead of the body and the right leg swings through from behind. */
const j: RunUp = {
  off: "L",
  steps: [
    { foot: "R", time: 0.36 },
    { foot: "L", time: 0.32 },
    { foot: "R", time: 0.3 },
  ],
  speed: 2.2,
  direction: 55,
  curve: 75,
  drive: 0.22,
  plant: { heading: 5, pitch: 8, ...trailR, ...armL(-28, -20, 15), ...armR(-42, 22, 20), ...torso(12, 0, -28), ...head(-5, 25) },
  load: { heading: 18, pitch: 2, ...legR(8, -12, 62, 0, 10), ...armL(38, 10, 20), ...armR(26, 0, 25), ...torso(14, 0, -18), ...head(-8, 25) },
};

/** Into the corkscrews: `twist` degrees of the twist are there at the takeoff. */
export const jStep = (r: Rig, u: number, twist: number) =>
  r.takeoff(
    u,
    { heading: 45, pitch: -20, twist, ...pushedL, ...legR(88, -10, 14), ...armL(160, 80, 10), ...armR(140, -40, 15), ...torso(-10, 0, 25), ...head(-25, 30) },
    j,
  );

/** Into the lotus doublelegs: the same run, but the body tips to the side. */
export const lotusStep = (r: Rig, u: number) =>
  r.takeoff(
    u,
    { heading: 40, tilt: 40, ...pushedL, ...legR(88, -5, 14), ...armL(160, 80, 10), ...armR(140, -40, 15), ...torso(-10, 0, 25), ...head(-15, 30) },
    { ...j, direction: 45, low: 0.18 },
  );

/** Into the gainers: a straighter run, both arms and the leg swing through together. */
export const gainerStep = (r: Rig, u: number) =>
  r.takeoff(
    u,
    { pitch: -20, ...pushedL, ...legR(88, -5, 14), ...armsUp, ...torso(-15, 0, 0), ...head(-30, 0) },
    {
      ...j,
      direction: 5,
      curve: 40,
      plant: { heading: -4, pitch: 8, ...trailR, ...armL(-36, -8, 12), ...armR(-36, 8, 12), ...torso(14, 0, -6), ...head(-5, 0) },
      load: { heading: -2, pitch: 4, ...legR(8, -8, 62, 0, 10), ...armL(30, 0, 18), ...armR(30, 0, 18), ...torso(16, 0, -4), ...head(-8, 0) },
    },
  );

/** Into the swing kicks and the lotus: the right leg carries the turn round to
 * heading `to`, and is up in the pose `swing` at the takeoff. */
export const swingStep = (r: Rig, u: number, to: number, swing: Pose = legR(95, 45, 60)) =>
  r.takeoff(
    u,
    { heading: to, ...pushedL, ...swing, ...armsUp, ...torso(-5, 0, 30), ...head(-5, 45) },
    {
      ...j,
      steps: [
        { foot: "R", time: 0.36 },
        { foot: "L", time: 0.32 },
        { foot: "R", time: 0.32 },
      ],
      direction: 15,
      curve: 35,
      speed: 1.7,
      drive: 0.3,
      plant: { heading: to - 125, pitch: 6, ...trailR, ...armL(45, 10, 25), ...armR(55, -140, 20), ...torso(12, 0, -32), ...head(0, 30) },
      load: { heading: to - 85, pitch: 4, ...legR(25, -5, 60), ...armL(45, 40, 25), ...armR(50, -110, 25), ...torso(14, 0, -14), ...head(0, 40) },
    },
  );

/** Into the butterflies: a curve to the left, a wide step onto the left foot and
 * the trunk sweeping down from the right to the left over it. */
export const butterflyStep = (r: Rig, u: number) =>
  r.takeoff(
    u,
    { heading: 70, pitch: 75, ...legL(80, 10, 10, 0, 35), ...legR(-25, -30, 10), ...armsWide, ...torso(5, 0, 10), ...head(-30, 20) },
    {
      off: "L",
      steps: [
        { foot: "R", time: 0.36 },
        { foot: "L", time: 0.32 },
        { foot: "R", time: 0.34 },
      ],
      speed: 1.7,
      direction: 65,
      curve: 70,
      drive: 0.27,
      low: 0.13,
      plant: { pitch: 26, ...legR(-20, -25, 35, 0, 15), ...armL(70, -10, 20), ...armR(75, -110, 20), ...torso(28, 0, -34), ...head(-10, 0) },
      load: { heading: 24, pitch: 50, ...legR(-22, -28, 30, 0, 15), ...armL(55, 60, 20), ...armR(60, -60, 20), ...torso(32, 0, -10), ...head(-18, 15) },
    },
  );

/** Into the aerials: along the line of travel, a hurdle on the right foot, a long
 * step onto the left and the chest going down beside it. */
export const hurdle = (r: Rig, u: number) =>
  r.takeoff(
    u,
    { roll: -55, ...legL(55, 80, 25, 0, 35), ...legR(35, -90, 10), ...armL(150, 110, 10), ...armR(120, -60, 20), ...torso(0, 15, 0), ...head(-10, 0, 20) },
    {
      off: "L",
      steps: [
        { foot: "R", time: 0.34 },
        { foot: "L", time: 0.31 },
        { foot: "R", time: 0.36, air: 0.12 },
      ],
      speed: 2.3,
      direction: 90,
      drive: 0.27,
      plant: { heading: 48, pitch: 8, roll: -6, ...legR(-35, -20, 30, 0, 20), ...armL(150, 60, 10), ...armR(150, -60, 10), ...torso(6, 0, 0) },
      load: { heading: 24, pitch: 14, roll: -30, ...legR(-20, -50, 12, 0, 25), ...armL(110, 60, 15), ...armR(120, -70, 15), ...torso(10, 10, 0) },
    },
  );

/* ---- Off the right foot ---- */

/** The run of the cheat step: the left foot steps in and turns, the right foot
 * comes round it and is planted with the back to the target, the left knee drives. */
const cheat = (to: number): RunUp => ({
  off: "R",
  steps: [
    { foot: "R", time: 0.36 },
    { foot: "L", time: 0.36, yaw: 45 },
  ],
  speed: 1.7,
  direction: 12,
  curve: 12,
  drive: 0.27,
  plant: { heading: to - 95, pitch: 4, ...trailL, ...armL(48, 0, 25), ...armR(50, -130, 20), ...torso(14, 0, -30), ...head(0, 40) },
  load: { heading: to - 60, pitch: 2, ...legL(5, 12, 75), ...armL(45, 30, 30), ...armR(48, -100, 25), ...torso(20, 0, -14), ...head(0, 48) },
});

/** Into the tornados and 540s, the left knee up at heading 230, and into the
 * cheat 720s, which swing the left leg up. */
export const cheatStep = (r: Rig, u: number, to: number, drive: "knee" | "swing") =>
  r.takeoff(
    u,
    {
      heading: to,
      ...(drive === "knee" ? legL(100, 25, 95) : legL(85, 30, 35)),
      ...pushedR,
      ...armL(130, 60, 20),
      ...armR(110, -70, 20),
      ...torso(-5, 0, 30),
      ...head(-5, 50),
    },
    cheat(to),
  );

/** Into the taks: cheated round and laid back over the right foot. */
export const takStep = (r: Rig, u: number) =>
  r.takeoff(
    u,
    { heading: 210, pitch: -20, ...legL(60, 30, 40), ...pushedR, ...armsUp, ...torso(-10, 0, 30), ...head(-20, 40) },
    { ...cheat(210), direction: 40 },
  );

/** Into the raiz (`tilt` 55 or more) and the sideswipe: the left heel drives up
 * behind while the body lays back over the right foot. */
export const outsideStep = (r: Rig, u: number, tilt: number, over: Pose = {}) =>
  r.takeoff(
    u,
    { heading: 185, tilt, ...legL(-40, 10, 20), ...legR(5, 0, 5, 0, 35), ...armL(60, 170, 10), ...armR(170, -60, 10), ...torso(-20, 0, 0), ...head(-20, 10), ...over },
    { ...cheat(over.heading ?? 185), direction: 35 },
  );

/** Into the spyders: cheated round, the trunk going down over the right foot. */
export const spyderStep = (r: Rig, u: number) =>
  r.takeoff(
    u,
    { heading: 230, pitch: 75, ...legL(-25, 30, 10), ...legR(80, -10, 10, 0, 35), ...armsWide, ...torso(5, 0, -10), ...head(-30, -20) },
    { ...cheat(230), direction: 40, low: 0.14 },
  );

/** Into the wraps: the left leg passes behind the right, which turns on the spot
 * and pushes off. */
export const wrapStep = (r: Rig, u: number) =>
  r.takeoff(
    u,
    { heading: 120, pitch: -20, ...legL(10, 10, 70, 0, -50), ...pushedR, ...armsUp, ...torso(-10, 0, 20), ...head(-20, 30) },
    {
      ...cheat(120),
      steps: [
        { foot: "R", time: 0.36 },
        { foot: "L", time: 0.34, yaw: 10 },
      ],
      direction: 50,
      curve: 40,
      speed: 1.6,
      plant: { heading: 42, pitch: 4, ...trailL, ...armL(50, 10, 20), ...armR(50, -150, 20), ...torso(14, 0, -28), ...head(0, 10) },
      load: { heading: 68, pitch: 2, ...legL(-20, -20, 65, 0, -30), ...armL(45, 40, 20), ...armR(48, -130, 20), ...torso(18, 0, -14), ...head(0, 20) },
    },
  );

/** The run of the websters: short, the right foot planted, the left leg left behind. */
const websterRun: RunUp = {
  off: "R",
  steps: [
    { foot: "R", time: 0.36 },
    { foot: "L", time: 0.32 },
  ],
  speed: 2,
  direction: 0,
  drive: 0.24,
  plant: { pitch: 6, ...trailL, ...swungBack, ...torso(14, 0, 0) },
  load: { pitch: 12, ...legL(-25, 6, 55, 0, 20), ...armL(-20, 0, 25), ...armR(-20, 0, 25), ...torso(24, 0, 0) },
};

/** Into the websters. */
export const websterStep = (r: Rig, u: number) =>
  r.takeoff(
    u,
    { pitch: 25, ...legL(-60, 5, 20), ...legR(0, -5, 5, 0, 35), ...armL(110, 20, 10), ...armR(110, -20, 10), ...torso(25, 0, 0), ...head(30, 0) },
    websterRun,
  );

/** Into the loser: two steps backwards, the left leg swings up behind. */
export const loserStep = (r: Rig, u: number) =>
  r.takeoff(
    u,
    { pitch: 10, ...legL(-55, 5, 20), ...legR(20, -5, 5, 0, 35), ...armL(120, 30, 10), ...armR(120, -30, 10), ...torso(5, 0, 0) },
    { ...websterRun, steps: websterRun.steps.map((step) => ({ ...step, yaw: 0 })), direction: 180, speed: 0.8 },
  );

/* ---- Off both feet ---- */

const wound = (deg: number): Pose => ({ ...armL(48, 5, 25), ...armR(55, -140, 20), ...torso(20, 0, -deg) });
const unwound: Pose = { ...armL(150, 90, 15), ...armR(120, -30, 25), ...torso(-5, 0, 35), ...head(-5, 45) };

/** The way into the pops: a step, a small hop onto both feet, wind up and jump. */
const pop: RunUp = {
  off: "both",
  steps: [
    { foot: "R", time: 0.38, yaw: 0 },
    { foot: "L", time: 0.38, yaw: 12, air: 0.12 },
  ],
  speed: 1.1,
  direction: 5,
  drive: 0.36,
  fall: -1.1,
  low: 0.16,
  plant: { heading: 38, pitch: 6, ...wound(26), ...head(0, 10) },
  load: { heading: 46, pitch: 8, ...wound(34), ...head(5, 0) },
  stance: [0.15, 0],
};

/** Into the pop kicks: side on to the target. */
export const frontsidePop = (r: Rig, u: number, to = 93) => r.takeoff(u, { heading: to, ...pushedOff(8), ...unwound }, pop);

/** Into the backside pops: a half turn on the way in, so that both feet come down
 * with the back to the target. */
export const backsidePop = (r: Rig, u: number, to: number) =>
  r.takeoff(
    u,
    { heading: to, ...pushedOff(10), ...unwound },
    {
      ...pop,
      steps: [
        { foot: "R", time: 0.38, yaw: 12 },
        { foot: "L", time: 0.4, yaw: to - 145, air: 0.12 },
      ],
      plant: { heading: to - 62, pitch: 6, ...wound(24), ...head(0, 40) },
      load: { heading: to - 48, pitch: 8, ...wound(34), ...head(5, 30) },
    },
  );

/** Into the doublelegs: both feet down side on, then squat and throw. */
export const doublelegStep = (r: Rig, u: number) =>
  r.takeoff(
    u,
    { heading: 90, tilt: 25, ...legL(2.5, 15, 5, 0, 32.5), ...legR(2.5, -15, 5, 0, 32.5), ...armL(150, 90, 10), ...armR(130, -30, 20), ...torso(-10, 0, 35), ...head(-10, 40) },
    {
      ...pop,
      steps: [
        { foot: "R", time: 0.38, yaw: 5 },
        { foot: "L", time: 0.38, yaw: 30, air: 0.1 },
      ],
      speed: 1.2,
      direction: 25,
      drive: 0.34,
      plant: { heading: 58, pitch: 6, ...wound(26), ...head(0, 10) },
      load: { heading: 70, pitch: 8, ...wound(32), ...head(0, 10) },
    },
  );

/** The pose in which a backflip leaves the floor, leant back by `lean` degrees. */
export const backflipOff = (lean: number): Pose => ({ pitch: -lean, ...pushedOff(8), ...armsUp, ...torso(-10, 0, 0), ...head(-25, 0) });

/** Into the backflips from a stand: a deep squat with the arms swinging back, then up. */
export const standingLoad = (r: Rig, u: number, lean = 15) =>
  r.takeoff(u, backflipOff(lean), {
    off: "both",
    steps: [],
    speed: 0,
    direction: 0,
    drive: 0.95,
    plant: {},
    load: { pitch: 40, ...swungBack, ...torso(16, 0, 0), ...head(-30, 0) },
    stance: [0.12, 0],
  });

/** The run into the punch: a low hurdle, both feet down together. */
const punchRun: RunUp = {
  off: "both",
  steps: [
    { foot: "R", time: 0.34 },
    { foot: "L", time: 0.31 },
    { foot: "R", time: 0.36, air: 0.18 },
  ],
  speed: 2.4,
  direction: 0,
  drive: 0.24,
  fall: -1.3,
  low: 0.12,
  plant: { pitch: 4, ...armL(-40, -8, 25), ...armR(-40, 8, 25), ...torso(12, 0, 0) },
  load: { pitch: 6, ...armL(-20, 0, 40), ...armR(-20, 0, 40), ...torso(20, 0, 0) },
};

/** Into the front flips. */
export const punch = (r: Rig, u: number) =>
  r.takeoff(u, { pitch: 15, ...pushedOff(8), ...armsUp, ...torso(15, 0, 0), ...head(20, 0) }, punchRun);

/** Into the side flips: the punch, running to the left. */
export const sidePunch = (r: Rig, u: number) =>
  r.takeoff(
    u,
    { roll: -10, ...pushedOff(8), ...armL(160, 60, 10), ...armR(170, -60, 10), ...torso(-5, 10, 0), ...head(-10, 0, -15) },
    { ...punchRun, direction: 90 },
  );

/** Into the janitors: the punch into a dive, the chest already going down. */
export const divePunch = (r: Rig, u: number) =>
  r.takeoff(
    u,
    { heading: 8, pitch: 60, ...legL(58, 0, 4, 0, 38), ...legR(58, 0, 4, 0, 38), ...armL(100, 40, 10), ...armR(80, -20, 20), ...torso(10, 0, 15), ...head(-25, 15) },
    {
      ...punchRun,
      speed: 1.5,
      low: 0.08,
      plant: { pitch: 30, ...armL(20, 20, 30), ...armR(20, -40, 30), ...torso(18, 0, -14), ...head(-10, 0) },
      load: { heading: 2, pitch: 46, ...armL(40, 30, 25), ...armR(40, -60, 25), ...torso(20, 0, -10), ...head(-15, 5) },
    },
  );

/* ---- Down onto a hand ----
 * These are not thrown into the air from the foot: the steps lead into the pose
 * in which that foot has just been planted. */

const reachUp: Pose = { ...armL(150, 15, 12), ...armR(150, -15, 12) };

/** The lunge into the cartwheels: walk in, the arms go up, a long step onto the left foot. */
export const lunge: StepIn = {
  steps: [
    { foot: "R", time: 0.4 },
    { foot: "L", time: 0.38 },
    { foot: "R", time: 0.4, yaw: 50, pose: { ...reachUp, ...torso(0, 0, 0) } },
  ],
  speed: 1.3,
  direction: 90,
};

/** The hurdle into the roundoff: run, skip on the right foot with the arms going up, a long step. */
export const skip: StepIn = {
  steps: [
    { foot: "L", time: 0.34 },
    { foot: "R", time: 0.42, air: 0.15, pose: { ...reachUp, ...torso(4, 0, 0) } },
    { foot: "R", time: 0.36, yaw: 50, pose: reachUp },
  ],
  speed: 2.4,
  direction: 90,
};

/** The cheat step of the gumbi and the sailor moons: it turns the back to the
 * way it goes, and the body leans on over the right foot. */
export const leanBackStep: StepIn = {
  steps: [
    { foot: "R", time: 0.36 },
    { foot: "L", time: 0.36, yaw: 135 },
  ],
  speed: 2,
  direction: 115,
  curve: 25,
};

/** Two steps into the crouch of the scoots, round to the left. */
export const scootStep: StepIn = {
  steps: [
    { foot: "R", time: 0.36 },
    { foot: "L", time: 0.34 },
  ],
  speed: 1.4,
  direction: 40,
  curve: 40,
};
