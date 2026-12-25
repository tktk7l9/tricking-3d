import * as THREE from "three";
import { FloorRig } from "../floor";
import { DEG, smooth } from "../ik";
import type { Pose } from "../pose";
import { armL, armR, armsDown, head, legL, legR, torso } from "./poses";

/* The power moves of breaking. Seen from above the body goes round to the left,
 * like everything else in the catalogue. */

/** Both legs apart: how far (degrees), turned how much to the front, and bent. */
const straddle = (el: number, az: number, knee = 5): Pose => ({ ...legL(el, az, knee, -az * 0.4, 25), ...legR(el, -az, knee, az * 0.4, 25) });

/** A clip length in full twentieths of a second. */
const tidy = (t: number) => Math.round(Math.ceil(t * 20 - 1e-6) * 5) / 100;

/** Standing still. */
const stand: Pose = { ...legL(3, 60, 4), ...legR(3, -60, 4), ...armsDown };

type Beat = [u: number, turned: { heading: number; pitch: number; twist: number; roll?: number }, ...poses: Pose[]];

/** Repeats the beats of one turn, which moves the body on by some heading and twist.
 * Only the beats between the turns `first` and `last` are used. */
function turns(f: FloorRig, from: number, period: number, first: number, last: number, beats: Beat[], step: { heading: number; twist: number }, base = 90) {
  for (let k = Math.floor(first); k <= last; k++) {
    for (const [u, { heading, pitch, twist, roll = 0 }, ...poses] of beats) {
      if (k + u < first - 1e-6 || k + u > last + 1e-6) continue;
      f.at(from + (k + u) * period, Object.assign({ heading: base + heading + k * step.heading, pitch, roll, twist: twist + k * step.twist }, ...poses));
    }
  }
}

/** NY ("New York"), the way in from the top rock. The right foot steps across, the left one
 * out to the side into a wide stance, and the arms wind up; the weight goes back onto the
 * right foot, the right hand reaches for the floor under the hips and the left leg swings
 * away behind, round to the left. The right leg follows it almost without a push, the left
 * hand comes down in the middle of the turn, and the body is face down over both hands
 * at `NY`. */
const NY = 1.76;
function newYork(f: FloorRig, handsL: number, handsR: number) {
  const at = (t: number, pose: Pose) => f.at(NY + t, pose);
  f.at(0, stand).at(0.14, stand);
  f.at(0.38, { heading: 6, pitch: 4, ...legL(12, -120, 22), ...legR(34, 22, 36), ...armL(38, 80, 35), ...armR(42, -20, 50), ...torso(4, 0, 8) });
  f.at(0.6, { heading: 2, pitch: 5, ...legL(26, 74, 30), ...legR(20, -30, 34), ...armL(45, 60, 30), ...armR(48, -60, 35), ...torso(4) });
  at(-0.86, { heading: -6, pitch: 8, ...legL(38, 74, 26), ...legR(26, -50, 44), ...armL(78, 60, 25), ...armR(92, -100, 20), ...torso(4, 0, -14) });
  at(-0.64, { heading: 0, pitch: 24, ...legL(40, 76, 8), ...legR(60, -44, 86), ...armL(128, 95, 18), ...armR(120, -95, 25), ...torso(10, 0, -8), ...head(-5) });
  at(-0.45, { heading: 18, pitch: 62, ...legL(32, 100, 6), ...legR(80, -34, 88), ...armL(118, 110, 12), ...armR(92, -30, 12), ...torso(16, 0, 22), ...head(-8) });
  at(-0.3, { heading: 38, pitch: 94, ...legL(22, 150, 10), ...legR(88, -24, 72), ...armL(108, 100, 10), ...armR(88, -5, 8), ...torso(12, 0, 26), ...head(-12) });
  at(-0.15, { heading: 58, pitch: 104, ...legL(34, 160, 26), ...legR(46, -25, 26), ...armL(98, 50, 14), ...armR(88, -12, 10), ...torso(4, 0, 16), ...head(-15) });
  at(0, { heading: 80, pitch: 114, twist: 0, ...legL(40, 130, 24), ...legR(26, -80, 10), ...armL(100, 20, 10), ...armR(100, -20, 14), ...torso(0), ...head(-15) });
  f.plant("L", 0, 0.5, { at: [0.1, 0] }).plant("L", NY - 1, NY - 0.5, { at: [0.86, 0.02] });
  f.plant("R", 0, 0.21, { at: [-0.1, 0], load: 0.28 }).plant("R", 0.44, NY - 0.12, { at: [0.3, 0.16], heel: 10 });
  if (handsR > NY - 0.2) f.plant("handR", NY - 0.26, handsR);
  if (handsL > NY) f.plant("handL", NY - 0.1, handsL);
}

/** Chair freeze: the left forearm stands upright on the floor with its elbow under the side
 * of the belly and carries the hips, the side of the head and the right hand keep the
 * balance, and the legs are folded up behind. */
const CHAIR = {
  trunk: { pitch: 117, roll: 0, ...torso(8, 20, -5), ...head(-12, -46, -4) },
  arms: { ...armL(33, -16, 103, 25), ...armR(76, 16, 88, 10) },
  legs: { ...legL(82, 8, 98, 0, 10), ...legR(66, -12, 104, 0, 10) },
};
type Chair = {
  /** Seconds until the body sits on the elbow and until the legs are folded. */
  sits?: number;
  /** When the hands come down for it. */
  left?: number;
  right?: number;
  /** How far the body is on its left side on the way in (degrees). */
  side?: number;
};
/** Seconds the ending poses are held. */
const HOLD = 1.1;
/** Ends the clip in the chair. `from`: face down over the hands, or on the head. */
function chair(f: FloorRig, from: number, heading: number, twist: number, { sits = 0.42, left = 0.1, right = 0, side = 26 }: Chair = {}) {
  const end = f.clipDuration;
  const { arms, legs, trunk } = CHAIR;
  f.at(from + 0.55 * sits, { heading, twist: twist - side, ...trunk, pitch: 126, ...head(-26, -24, -2), ...arms, ...legL(70, 25, 70, 0, 10), ...legR(58, -30, 74, 0, 10) });
  f.at(from + sits, { heading, twist: twist - 52, ...trunk, ...arms, ...legL(84, 9, 92, 0, 10), ...legR(66, -14, 96, 0, 10) });
  for (const t of [from + sits + 0.16, end]) f.at(t, { heading, twist: twist - 52, ...trunk, ...arms, ...legs });
  f.lie(from + 0.45 * sits, end, { load: 0.07 });
  f.plant("handR", from + right, end, { load: 0.07 }).plant("handL", from + left, end, { props: 0.6 });
}
const chairEnd = (from: number, { sits = 0.42 }: Chair = {}) => tidy(from + sits + 0.16 + HOLD);

/** Adds to the channels that have gone round several times what they are wound up by. */
const unwound = (pose: Pose, wound: Pose): Pose => Object.fromEntries(Object.entries(pose).map(([k, v]) => [k, v + ((wound as Record<string, number>)[k] ?? 0)]));

/** From lying face down over the hands the feet come down and are drawn in: squatting
 * over them at `from` + `SQUATS`. */
const SQUATS = 0.8;
function drawIn(f: FloorRig, from: number, heading: number, twist: number, wound: Pose = {}) {
  const prone = { ...armL(85, 15, 15), ...armR(85, -15, 15) };
  f.at(from + 0.4, unwound({ heading, twist, pitch: 98, roll: 0, ...legL(24, 45, 30), ...legR(24, -45, 30), ...prone, ...torso(0), ...head(-15) }, wound));
  f.at(from + SQUATS, unwound({ heading, twist, pitch: 66, ...legL(106, 24, 104), ...legR(106, -24, 104), ...torso(24), ...armL(92, 15, 10), ...armR(92, -15, 10) }, wound));
}

/** From standing on the head or hands the legs come down over the front, and the feet are
 * set down behind the hands: squatting over them at `from` + `TIPS`. */
const TIPS = 0.74;
function tipOver(f: FloorRig, from: number, heading: number, twist: number) {
  f.at(from, { heading, twist, pitch: 172, roll: 0, ...legL(45, 40, 25), ...legR(45, -40, 25) });
  f.at(from + 0.3, { pitch: 142, ...legL(95, 20, 45), ...legR(95, -20, 45), ...torso(20), ...armL(118, 25, 40), ...armR(118, -25, 40), ...head(-10) });
  f.at(from + 0.58, { pitch: 100, ...legL(112, 18, 85), ...legR(112, -18, 85), ...torso(28), ...armL(105, 20, 15), ...armR(105, -20, 15) });
  f.at(from + TIPS, { heading, twist, pitch: 70, ...legL(108, 22, 100), ...legR(108, -22, 100), ...torso(26), ...armL(92, 18, 12), ...armR(92, -18, 12) });
}

/** B-boy stance: out of the squat the body stands up, the left foot is thrown out to the
 * side, and the arms are crossed over the chest, the chin up. */
function stance(f: FloorRig, feet: number, squats: number, heading: number, twist: number, wound: Pose = {}) {
  const end = f.clipDuration;
  const at = (t: number, pose: Pose) => f.at(squats + t, unwound({ heading, twist, ...pose }, wound));
  at(0.34, { pitch: 34, ...legL(84, 24, 88), ...legR(84, -24, 88), ...torso(20), ...armL(60, 20, 30), ...armR(60, -20, 30), ...head(-5) });
  at(0.66, { pitch: 8, heading: heading + 10, ...legL(36, 74, 40), ...legR(16, -30, 26), ...torso(8), ...armL(58, 45, 60), ...armR(58, -45, 60), ...head(0) });
  const crossed: Pose = { heading: heading + 16, pitch: -5, ...legL(24, 82, 8), ...legR(20, -70, 12), ...torso(4, 0, 4), ...armL(36, -23, 86, -77), ...armR(39, 15, 78, 70), ...head(-8, 14, 6) };
  at(1, crossed);
  f.at(end, unwound({ heading, twist, ...crossed }, wound));
  f.plant("R", feet, end).plant("L", feet + 0.03, squats + 0.46).plant("L", squats + 0.8, end);
}
const stanceEnd = (squats: number) => tidy(squats + 1 + HOLD);

/** Down in a wide squat, the left forearm over the knee, the right hand on the floor. */
function squat(f: FloorRig, feet: number, squats: number, heading: number, twist: number, wound: Pose = {}) {
  const end = f.clipDuration;
  const low: Pose = { heading: heading + 6, twist, pitch: 42, ...legL(110, 34, 114), ...legR(108, -38, 114), ...torso(22, -6, -8), ...armL(33, 98, 93, 8), ...armR(58, -16, 6), ...head(-34, 24, 0) };
  f.at(squats + 0.2, unwound({ heading: heading + 2, twist, pitch: 52, ...legL(108, 30, 112), ...legR(108, -30, 112), ...torso(24), ...armL(62, 60, 60), ...armR(70, -18, 10), ...head(-14) }, wound));
  for (const t of [squats + 0.5, end]) f.at(t, unwound(low, wound));
  f.plant("R", feet, end, { heel: 6 }).plant("L", feet, end, { heel: 6 }).plant("handR", squats + 0.4, end, { load: 0.2 });
}
const squatEnd = (squats: number) => tidy(squats + 0.5 + HOLD);

/** From the back up to sitting: one knee up with the arm over it, the other leg stretched
 * out, leaning back on the left hand. */
function lounge(f: FloorRig, from: number, heading: number) {
  const end = f.clipDuration;
  f.at(from + 0.3, { heading, roll: 0, twist: -180, pitch: 92, ...legL(98, 20, 60), ...legR(104, -20, 80), ...armL(60, 60, 40), ...armR(70, -30, 40), ...torso(34), ...head(30) });
  f.at(from + 0.58, { heading, twist: -180, pitch: 52, ...legL(84, 16, 24), ...legR(108, -16, 104), ...armL(48, 130, 20), ...armR(74, -20, 40), ...torso(24), ...head(16) });
  for (const t of [from + 0.86, end]) f.at(t, { heading, twist: -180, pitch: 24, ...legL(68, 12, 6), ...legR(106, -14, 122), ...armL(40, 150, 8), ...armR(62, 1, 6), ...torso(12), ...head(2, 22, 0) });
  f.plant("R", from + 0.6, end, { load: 0.15 }).plant("handL", from + 0.66, end, { load: 0.3 });
}
const loungeEnd = (from: number) => tidy(from + 0.86 + HOLD);

/** The way of the trunk over one turn of a windmill: off the hands over the left
 * shoulder, the back and the right shoulder, and face down again. */
type Roll = [u: number, heading: number, pitch: number, twist: number, bend: number];
const ROLL: Roll[] = [
  [0, 0, 135, 12, 0],
  [0.12, 24, 149, -14, 0],
  [0.22, 70, 153, -42, 0],
  [0.32, 115, 148, -78, 0],
  [0.45, 150, 125, -122, 15],
  [0.57, 165, 106, -158, 22],
  [0.67, 170, 100, -190, 22],
  [0.8, 174, 106, -236, 10],
  [0.9, 177, 119, -290, 0],
];
const HALF = { heading: 180, twist: -360 };
/** The arms while the body lies face down between two turns, ready to push. */
const ready: Pose = { ...armR(75, -25, 75), ...armL(70, 30, 85) };

/** The arms and legs of each kind of mill at the beats of the roll. */
type Shape = (i: number) => Pose;

/** `high`: how far the hips go up and down (1 = as in the windmill); `low`: pitch of the
 * trunk on the back; `curl`: least bend of the back. */
function mill({ S, T, N, shape, hands = false, high = 1, low = 100, curl = 0 }: { S: number; T: number; N: number; shape: Shape; hands?: boolean; high?: number; low?: number; curl?: number }): FloorRig {
  const E = S + N * T;
  const f = new FloorRig(chairEnd(E));
  newYork(f, S + 0.18 * T, S + 0.36 * T);
  const beats = ROLL.map(([u, heading, pitch, twist, bend], i): Beat => [u, { heading, pitch: low + (pitch - 100) * high, twist }, torso(Math.max(bend, curl)), shape(i)]);
  turns(f, S, T, 0, N, beats, HALF);
  if (!hands) {
    f.at(S, ready).at(E - 0.1 * T, ready).at(E, ready);
  } else {
    for (let k = 1; k < N; k++) {
      f.plant("handR", S + (k - 0.1) * T, S + (k + 0.36) * T);
      f.plant("handL", S + (k - 0.03) * T, S + (k + 0.22) * T);
    }
  }
  f.lie(S + 0.15 * T, E + 0.3);
  f.carry(S, E);
  chair(f, E, 90 + 180 * N, -360 * N);
  return f;
}

/** Windmill: the legs wide apart, the hands down once a turn. */
export function buildWindmill(): FloorRig {
  const poses: Pose[][] = [
    [straddle(64, 85), ready, head(-10)],
    [straddle(66, 82), armR(75, -25, 80), armL(65, 25, 95), head(10)],
    [straddle(66, 78), armR(78, -20, 80), armL(55, 20, 105), head(30)],
    [straddle(66, 70), armR(80, -5, 75), armL(50, 10, 110), head(35)],
    [straddle(68, 60), armR(80, -10, 70), armL(55, 0, 110), head(35)],
    [straddle(76, 42, 12), armR(85, -25, 60), armL(70, -10, 100), head(30)],
    [straddle(80, 32, 22), armR(95, -45, 50), armL(85, 10, 80), head(25)],
    [straddle(72, 60, 5), armR(80, -45, 80), armL(75, 10, 80), head(10)],
    [straddle(66, 78), armR(72, -30, 85), armL(75, 20, 75), head(-8)],
  ];
  return mill({ S: NY + 0.33, T: 0.84, N: 3, hands: true, shape: (i) => Object.assign({}, ...poses[i]) });
}

/** The head bends away from the shoulder that rolls over the floor. */
const tuckAway = (i: number) => [0, -20, -38, -38, -15, 0, 0, 0, 0][i];

/** Nutcracker: the windmill with the hands between the legs, over the head instead. */
export function buildNutcracker(): FloorRig {
  const legs = [straddle(58, 85), straddle(60, 82), straddle(62, 76), straddle(66, 68), straddle(70, 60), straddle(78, 48, 10), straddle(80, 42, 15), straddle(70, 62), straddle(60, 78)];
  const nods = [-30, -10, 25, 35, 35, 30, 20, -5, -30];
  const crotch = { ...armL(28, -35, 48), ...armR(28, 35, 48) };
  return mill({ S: NY + 0.33, T: 0.75, N: 3, high: 0.9, low: 103, shape: (i) => ({ ...legs[i], ...crotch, ...head(nods[i], 0, tuckAway(i)) }) });
}

/** Egg roll: the legs half folded, the arms thrown out wide on the back. */
export function buildEggRoll(): FloorRig {
  const legs = [
    [legL(35, 60, 85), legR(35, -70, 80)],
    [legL(40, 60, 80), legR(35, -70, 75)],
    [legL(50, 60, 70), legR(40, -65, 65)],
    [legL(60, 55, 55), legR(55, -60, 65)],
    [legL(75, 50, 35), legR(80, -50, 75)],
    [legL(80, 45, 25), legR(95, -45, 80)],
    [legL(80, 45, 35), legR(95, -40, 80)],
    [legL(65, 55, 60), legR(75, -50, 85)],
    [legL(45, 60, 80), legR(50, -60, 85)],
  ];
  const arms = [
    [armL(70, 20, 110), armR(70, -20, 110)],
    [armL(60, 20, 115), armR(72, -20, 105)],
    [armL(55, 30, 100), armR(80, -15, 90)],
    [armL(65, 50, 60), armR(85, -10, 60)],
    [armL(78, 80, 15), armR(82, -15, 30)],
    [armL(80, 88, 10), armR(72, -20, 15)],
    [armL(85, 60, 30), armR(75, -40, 20)],
    [armL(85, 20, 70), armR(75, -40, 70)],
    [armL(75, 15, 105), armR(72, -30, 100)],
  ];
  const nods = [-40, -15, 25, 35, 35, 30, 25, 0, -35];
  return mill({ S: NY + 0.33, T: 0.62, N: 4, high: 0.62, low: 108, curl: 15, shape: (i) => Object.assign({}, ...legs[i], ...arms[i], head(nods[i], 0, tuckAway(i))) });
}

/** Baby windmill: knees at the chest, ankles crossed. */
export function buildBabyWindmill(): FloorRig {
  const tuck = (el: number, knee: number) => ({ ...legL(el + 15, 8, knee, 20), ...legR(el + 9, -8, knee + 4, -20) });
  const legs = [tuck(82, 118), tuck(85, 118), tuck(92, 115), tuck(98, 112), tuck(102, 108), tuck(105, 105), tuck(105, 105), tuck(98, 110), tuck(88, 116)];
  const arms = [
    [armL(65, 20, 120), armR(65, -20, 120)],
    [armL(60, 20, 120), armR(68, -20, 115)],
    [armL(65, 15, 110), armR(85, -10, 95)],
    [armL(80, 15, 95), armR(110, -5, 75)],
    [armL(105, 20, 75), armR(125, -10, 60)],
    [armL(115, 30, 65), armR(120, -25, 60)],
    [armL(105, 20, 75), armR(105, -35, 70)],
    [armL(85, 10, 95), armR(85, -30, 90)],
    [armL(70, 15, 115), armR(70, -25, 112)],
  ];
  const nods = [-45, -20, 20, 38, 38, 32, 25, 0, -38];
  return mill({ S: NY + 0.33, T: 0.56, N: 5, high: 0.45, low: 114, curl: 26, shape: (i) => Object.assign({}, legs[i], ...arms[i], head(nods[i], 0, tuckAway(i))) });
}

/** Elio's baby wind: high on the shoulders, the crossed legs kick out over the head
 * from the back and are drawn in again face down. */
export function buildElioWindmill(): FloorRig {
  const cross = (el: number, knee: number) => ({ ...legL(el, 6, knee, 15), ...legR(el - 8, -6, knee - 6, -15) });
  const legs = [cross(70, 118), cross(80, 118), cross(90, 112), cross(95, 105), cross(100, 100), cross(112, 80), cross(120, 55), cross(108, 62), cross(82, 100)];
  const arms = [
    [armL(75, 15, 125), armR(75, -15, 125)],
    [armL(72, 15, 122), armR(80, -15, 118)],
    [armL(85, 25, 110), armR(95, -10, 105)],
    [armL(110, 45, 95), armR(112, -15, 95)],
    [armL(125, 50, 85), armR(120, -30, 85)],
    [armL(115, 50, 80), armR(110, -45, 80)],
    [armL(95, 40, 80), armR(95, -60, 70)],
    [armL(82, 20, 100), armR(80, -55, 85)],
    [armL(76, 15, 120), armR(75, -30, 115)],
  ];
  const nods = [-45, -20, 20, 38, 40, 40, 38, 10, -35];
  return mill({ S: NY + 0.33, T: 0.62, N: 4, high: 0.62, low: 116, curl: 22, shape: (i) => Object.assign({}, legs[i], ...arms[i], head(nods[i], 0, tuckAway(i))) });
}

const SWIPE: Beat[] = [
  [0, { heading: 0, pitch: 80, twist: 235 }, legL(8, 20, 78), legR(38, -20, 60), armL(88, 95, 5), armR(92, -95, 5), torso(-5), head(5)],
  [0.08, { heading: 0, pitch: 70, twist: 212 }, legL(8, 15, 74), legR(42, -15, 40), armL(80, 80, 15), armR(120, -80, 10), torso(-5), head(5, -20)],
  [0.13, { heading: 0, pitch: 64, twist: 178 }, legL(8, 10, 72), legR(45, -15, 25), armL(70, 40, 50), armR(120, -45, 40), torso(0, 0, -25), head(5, -30)],
  [0.17, { heading: 0, pitch: 66, twist: 130 }, legL(15, 0, 66), legR(42, -20, 20), armL(80, 60, 40), armR(95, -60, 20), torso(0, 0, -25), head(0, -20)],
  [0.22, { heading: 0, pitch: 76, twist: 84 }, legL(32, 0, 60), legR(30, -30, 20), armL(95, 90, 10), armR(85, -80, 8), torso(5, 0, -15), head(0)],
  [0.28, { heading: 0, pitch: 90, twist: 45 }, legL(52, 0, 62), legR(18, -70, 35), armL(105, 85, 10), armR(85, -50, 5), torso(12, 0, 0), head(-5)],
  [0.35, { heading: 4, pitch: 100, twist: 18 }, legL(52, 5, 78), legR(18, -110, 50), armL(110, 50, 20), armR(85, -20, 5), torso(18), head(-5)],
  [0.42, { heading: 14, pitch: 114, twist: 2 }, legL(50, 20, 70), legR(25, -120, 35), armL(110, 25, 25), armR(92, -10, 5), torso(18), head(0)],
  [0.49, { heading: 34, pitch: 134, twist: -18 }, legL(60, 40, 40), legR(35, -100, 20), armL(115, 15, 12), armR(110, -10, 5), torso(15), head(0)],
  [0.57, { heading: 72, pitch: 157, twist: -52 }, legL(58, 65, 28), legR(52, -85, 22), armL(135, 20, 6), armR(135, -20, 6), torso(10), head(0)],
  [0.65, { heading: 118, pitch: 160, twist: -78 }, legL(48, 60, 30), legR(52, -95, 35), armL(140, 30, 6), armR(140, -30, 8), torso(8), head(0)],
  [0.75, { heading: 158, pitch: 138, twist: -92 }, legL(38, 30, 32), legR(42, -90, 45), armL(125, 60, 5), armR(110, -40, 20), torso(5), head(0)],
  [0.86, { heading: 174, pitch: 108, twist: -104 }, legL(20, 20, 40), legR(38, -60, 50), armL(108, 80, 5), armR(95, -70, 20), torso(0), head(0)],
  [0.93, { heading: 178, pitch: 90, twist: -114 }, legL(10, 20, 66), legR(38, -35, 58), armL(95, 90, 5), armR(92, -88, 8), torso(-3), head(5)],
];

/** Swipe: off the left hand and foot, the arms thrown over to the right hand, the legs
 * whipped over after them. */
export function buildSwipes(): FloorRig {
  const [T, N] = [0.95, 3];
  const S = NY - 0.02 - 0.3 * T;
  const E = S + (N + 0.33) * T;
  const f = new FloorRig(stanceEnd(E + SQUATS));
  newYork(f, 0, S + 0.72 * T);
  turns(f, S, T, 0.48, N + 0.36, SWIPE, HALF);
  for (let k = 1; k <= N; k++) {
    f.plant("L", S + (k - 0.11) * T, S + (k + 0.3) * T);
    f.plant("handR", S + (k + 0.23) * T, k < N ? S + (k + 0.72) * T : E + 0.8);
  }
  for (let k = 0; k <= N; k++) f.plant("handL", S + (k + 0.49) * T, k < N ? S + (k + 1.04) * T : E + 0.8);
  drawIn(f, E, 90 + 180 * N, -360 * N);
  stance(f, E + 0.5, E + SQUATS, 90 + 180 * N, -360 * N);
  return f;
}

/** Bends of a leg or an arm that make it point in a direction of the room: `yaw` as the
 * heading, `up` over the horizontal (degrees). */
function aim(at: { heading: number; pitch: number; twist: number }, yaw: number, up: number): { el: number; az: number } {
  const dir = new THREE.Vector3(Math.sin(yaw * DEG) * Math.cos(up * DEG), Math.sin(up * DEG), Math.cos(yaw * DEG) * Math.cos(up * DEG));
  dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), -at.heading * DEG);
  dir.applyAxisAngle(new THREE.Vector3(1, 0, 0), -at.pitch * DEG);
  dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), -at.twist * DEG);
  return { el: Math.acos(-dir.y) / DEG, az: Math.atan2(dir.x, dir.z) / DEG };
}

/** The same direction, written so that it is within half a turn of another. */
const near = (deg: number, other: number) => deg - 360 * Math.round((deg - other) / 360);

/** From the NY on up over the hands, the legs apart. */
function kickUp(f: FloorRig) {
  f.at(NY + 0.2, { heading: 100, pitch: 142, ...legL(48, 100, 16), ...legR(38, -80, 5), ...armL(140, 25, 8), ...armR(140, -25, 8), ...head(-20) });
}

type HeadSpin = {
  /** Turns, and the seconds they take. */
  count: number;
  time: number;
  /** Seconds from the start of the spin at which both hands push off the floor. */
  taps: number[];
  /** Arms and legs `s` seconds after the start. */
  shape: (s: number) => Pose;
  /** The turning the body has `s` seconds after the start, as a share. */
  drive: (s: number) => number;
  /** Ends on the feet instead of in the chair. */
  stands?: boolean;
};
/** Arms next to the head, the hands on the floor. */
const tripod: Pose = { ...armL(112, 78, 88, 80), ...armR(112, -78, 88, -80) };

/** The chair after a spin on the head: the body folds down over the arms. */
const OFF_THE_HEAD: Chair = { sits: 0.6, left: 0.34, right: -0.12 };

function headSpin({ count, time, taps, shape, drive, stands }: HeadSpin): FloorRig {
  const S = NY + 0.43;
  const E = S + time;
  const f = new FloorRig(stands ? stanceEnd(E + TIPS) : chairEnd(E, OFF_THE_HEAD));
  newYork(f, S + 0.14, S + 0.1);
  kickUp(f);
  const start = 125;
  const last = start + 360 * count;
  f.at(NY + 0.38, { heading: start - 8, pitch: 168, twist: 0, ...shape(0), ...tripod, ...torso(0), ...head(0) });
  const steps = Math.ceil(time / 0.1);
  for (let i = 0; i <= steps; i++) {
    const s = (i / steps) * time;
    f.at(S + s, { heading: start + 360 * count * (s / time), pitch: 178 + 3 * Math.sin(s * 5), ...shape(s) });
  }
  f.at(E, tripod);
  for (const s of taps) for (const hand of ["handL", "handR"] as const) f.plant(hand, S + s, S + s + 0.17, { load: 0.25, ease: 0.05, spins: true });
  f.lie(S - 0.18, stands ? E + 0.2 : E + 0.55);
  f.carry(S - 0.1, E, (t) => drive(t - S));
  if (stands) {
    for (const hand of ["handL", "handR"] as const) f.plant(hand, E - 0.12, E + 0.8, { load: 0.5 });
    tipOver(f, E, last, 0);
    stance(f, E + 0.55, E + TIPS, last, 0);
  } else {
    f.plant("handL", E - 0.1, E + 0.12, { load: 0.5 });
    chair(f, E, last + 30, 0, OFF_THE_HEAD);
  }
  return f;
}

const mix = (a: Pose, b: Pose, w: number): Pose => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, ((a as Record<string, number>)[k] ?? 0) * (1 - w) + (v as number) * w])) as Pose;
const wide = (el: number, knee = 5): Pose => ({ ...legL(el, 88, knee, -60), ...legR(el, -88, knee, 60) });
const spread: Pose = { ...armL(88, 88, 8), ...armR(88, -88, 8) };

/** The hands push all the time; the legs stay wide. */
export const buildHeadSpin = () =>
  headSpin({
    count: 5,
    time: 3,
    taps: [0.4, 0.75, 1.1, 1.45, 1.8, 2.15, 2.5],
    drive: (s) => smooth(-0.5, 0.7, s),
    shape: (s) => ({ ...wide(52 + 8 * Math.sin(s * 4)), ...tripod }),
  });

/** Arms and legs stretched out wide, the hands off the floor. */
export const buildHeadSpinOpen = () =>
  headSpin({
    count: 4,
    time: 3.2,
    taps: [0.4, 0.75],
    drive: (s) => smooth(-0.5, 0.9, s) * (1 - 0.12 * smooth(1, 3.2, s)),
    shape: (s) => ({ ...wide(52 + 24 * smooth(0.6, 1.3, s) - 20 * smooth(2.7, 3.1, s)), ...mix(tripod, spread, smooth(0.95, 1.2, s) * (1 - smooth(2.85, 3.08, s))) }),
  });

/** The knees bent over the hips, the shins crossed, the arms wide. */
export const buildHeadSpinEndless = () => {
  const folded: Pose = { ...legL(48, 72, 100, -50), ...legR(42, -72, 104, 50) };
  return headSpin({
    count: 5.5,
    time: 3.3,
    taps: [0.4, 0.75],
    drive: (s) => smooth(-0.5, 0.9, s) * (1 - 0.12 * smooth(1, 3.3, s)),
    shape: (s) => {
      const on = smooth(0.7, 1.3, s) * (1 - smooth(2.8, 3.2, s));
      return { ...mix(wide(56), folded, on), ...mix(tripod, spread, smooth(0.95, 1.2, s) * (1 - smooth(2.95, 3.18, s))) };
    },
  });
};

/** Curled up like an egg, the hands on the shins. */
export const buildHeadSpinEgg = () => {
  const egg: Pose = { ...legL(118, 18, 138, 0, 20), ...legR(118, -18, 138, 0, 20), ...armL(88, -2, 62), ...armR(88, 2, 62), ...torso(28) };
  const open: Pose = { ...wide(58), ...tripod, ...torso(0) };
  return headSpin({
    count: 6.5,
    time: 3.3,
    taps: [0.4, 0.75],
    drive: (s) => smooth(-0.5, 0.9, s) * (1 - 0.15 * smooth(1, 3.3, s)),
    shape: (s) => mix(open, egg, smooth(0.95, 1.4, s) * (1 - smooth(2.7, 3.1, s))),
  });
};

/** One leg stretched out while the other is folded, taking turns like a sweeping beam. */
export const buildHeadSpinRadar = () =>
  headSpin({
    count: 5.5,
    time: 3.6,
    taps: [0.4, 0.75],
    drive: (s) => smooth(-0.5, 0.9, s) * (1 - 0.12 * smooth(1, 3.6, s)),
    shape: (s) => {
      const on = smooth(0.7, 1.3, s) * (1 - smooth(3.1, 3.5, s));
      const w = 0.5 - 0.5 * Math.cos(((s - 0.7) / 1.2) * Math.PI);
      const radar = mix({ ...legL(68, 75, 12, -50), ...legR(52, -62, 108, 50) }, { ...legL(52, 62, 108, -50), ...legR(68, -75, 12, 50) }, w);
      return { ...mix(wide(56), radar, on), ...mix(tripod, spread, smooth(0.95, 1.2, s) * (1 - smooth(3.25, 3.48, s))) };
    },
  });

/** Drill: opened wide, then closed to a straight line, which makes the spin shoot up. */
export const buildDrill = () => {
  const thin: Pose = { ...legL(3, 60, 0), ...legR(3, -60, 0), ...armL(62, -18, 128), ...armR(62, 18, 128) };
  const open: Pose = { ...wide(66), ...tripod };
  return headSpin({
    count: 7,
    time: 3,
    taps: [0.42],
    stands: true,
    drive: (s) => smooth(-0.5, 0.6, s) * (1 - 0.25 * smooth(0.8, 3, s)),
    shape: (s) => mix(open, thin, smooth(0.62, 1.05, s) * (1 - smooth(2.35, 2.75, s))),
  });
};

/** The way of the body around the head or hands, upside down and leaning: from leaning over
 * the front (both hands down) it turns over the left side to leaning over the back, and
 * tips over the middle to the front again. The next turn is the same with the other
 * way of leaning, so that two of them bring the numbers back to the start. */
type Lap = [u: number, heading: number, lean: number, ...poses: Pose[]];
function laps(f: FloorRig, from: number, period: number, first: number, last: number, beats: Lap[], base: number) {
  for (let k = Math.floor(first); k <= last; k++) {
    for (const [u, heading, lean, ...poses] of beats) {
      if (k + u < first - 1e-6 || k + u > last + 1e-6) continue;
      const turned = heading + 180 * k;
      f.at(from + (k + u) * period, Object.assign({ heading: base + turned, twist: -turned, roll: 0, pitch: 180 + (k % 2 === 0 ? lean : -lean) }, ...poses));
    }
  }
}

function halo(period: number, count: number, legs: (i: number) => Pose): FloorRig {
  const S = NY + 0.53;
  const E = S + (count + 0.12) * period;
  const f = new FloorRig(chairEnd(E, OFF_THE_HEAD));
  newYork(f, S - 0.28 * period, S + 0.3 * period);
  f.plant("handL", S - 0.1 * period, S + 0.5 * period, { load: 0.5, ease: 0.07 });
  kickUp(f);
  const reachOut = { ...armL(105, 60, 60, 60), ...armR(110, -70, 55, -60) };
  const beats: Lap[] = [
    [0, 0, -24, legs(0), tripod, head(-8), torso(8)],
    [0.18, 4, -32, legs(1), tripod, head(-12), torso(8)],
    [0.34, 38, -36, legs(2), armL(105, 70, 95, 70), armR(80, -60, 70, -60), head(-5, 0, 12), torso(4)],
    [0.48, 92, -34, legs(3), armL(80, 60, 100, 50), armR(62, -30, 80, -40), head(10, 0, 18), torso(0)],
    [0.62, 142, -30, legs(4), armL(62, 40, 90, 30), armR(80, -60, 50, -40), head(22, 0, 8), torso(-5)],
    [0.76, 170, -20, legs(5), armL(80, 60, 60, 50), reachOut, head(12), torso(-6)],
    [0.89, 178, 0, legs(6), reachOut, head(0), torso(4)],
  ];
  laps(f, S, period, 0, count + 0.12, beats, 100);
  for (let k = 1; k <= count; k++) {
    if (k < count) f.plant("handR", S + (k - 0.2) * period, S + (k + 0.3) * period, { load: 0.5, ease: 0.07 });
    f.plant("handL", S + (k - 0.12) * period, k < count ? S + (k + 0.48) * period : E + 0.12, { load: 0.5, ease: 0.07 });
  }
  f.lie(S - 0.12, E + 0.55);
  f.carry(S, E);
  chair(f, E, 100 + 180 * count, -180 * count, { ...OFF_THE_HEAD, right: -0.32 * period });
  return f;
}

/** A-trax: around on the edge of the head, the legs wide open. */
export const buildATrax = () => {
  const legs = [wide(56), wide(60), { ...legL(62, 80, 5, -50), ...legR(52, -95, 5, 60) }, { ...legL(60, 60, 8, -40), ...legR(42, -100, 10, 60) }, { ...legL(52, 60, 10, -40), ...legR(45, -80, 12, 50) }, wide(58), wide(66)];
  return halo(0.85, 4, (i) => legs[i]);
};

/** A-trax with the right leg wrapped: it folds in while the body turns over the back. */
export const buildATraxWrapped = () => {
  const legs = [
    wide(62),
    wide(68),
    { ...legL(60, 75, 8, -50), ...legR(48, -80, 40, 50) },
    { ...legL(48, 55, 45, -40), ...legR(50, -45, 95, 40) },
    { ...legL(50, 45, 95, -40), ...legR(58, -35, 118, 40) },
    { ...legL(52, 50, 108, -45), ...legR(55, -50, 112, 45) },
    { ...legL(56, 68, 55, -50), ...legR(55, -70, 70, 50) },
  ];
  return halo(0.85, 4, (i) => legs[i]);
};

/** Standing on the hands, upside down. */
const handstand: Pose = { ...armL(168, 60, 12), ...armR(168, -60, 12) };

function handSpin(count: number, time: number, both: boolean, arms: Pose, legs: Pose): FloorRig {
  const S = NY + 0.58;
  const E = S + time;
  const f = new FloorRig(stanceEnd(E + TIPS));
  const start = 150;
  const last = start + 360 * count;
  newYork(f, both ? S : E - 0.2, S - 0.1);
  kickUp(f);
  f.at(NY + 0.43, { heading: start - 10, pitch: 172, twist: 0, ...wide(70), ...handstand, ...torso(0), ...head(-25) });
  for (let i = 0; i <= 12; i++) {
    const s = (i / 12) * time;
    const on = smooth(0.05, 0.35, s) * (1 - smooth(time - 0.45, time - 0.1, s));
    f.at(S + s, { heading: start + (360 * count * s) / time, pitch: 178 + 2 * Math.sin(s * 6), ...mix(wide(66), legs, on), ...mix(handstand, arms, on), ...head(-15) });
  }
  if (both) f.plant("handL", S + 0.12, E - 0.22, { spins: true }).plant("handR", S + 0.18, E - 0.22, { spins: true, over: "handL" });
  for (const hand of ["handL", "handR"] as const) f.plant(hand, E - (hand === "handL" ? 0.08 : 0.14), E + 0.8);
  f.carry(S - 0.12, E, (t) => smooth(S - 0.4, S + 0.25, t) * (1 - 0.3 * smooth(S + 0.3, E, t)));
  tipOver(f, E, last, 0);
  stance(f, E + 0.55, E + TIPS, last, 0);
  return f;
}

/** 1990: the spin on one hand. */
export const build1990 = () => handSpin(3.5, 1.7, false, { ...armL(172, 30, 6), ...armR(70, -25, 95) }, { ...legL(28, 40, 45, -20), ...legR(34, -30, 70, 20) });
/** 2000: the spin on both hands, laid over each other. */
export const build2000 = () => handSpin(3.5, 1.7, true, { ...armL(160, -12, 42, -40), ...armR(160, 12, 42, 40) }, { ...legL(30, 55, 60, -30), ...legR(30, -55, 60, 30) });

/** The same after the forearms. */
const OFF_THE_ELBOWS: Chair = { sits: 0.62, left: 0.46, right: 0.44 };

/** Air flare: from the left hand through the air to the right one, once around each time.
 * On the elbows the same with the forearms on the floor. */
function airFlare(period: number, count: number, low: boolean): FloorRig {
  const S = NY + 0.53;
  const E = S + (count + 0.12) * period;
  const f = new FloorRig(low ? chairEnd(E, OFF_THE_ELBOWS) : stanceEnd(E + TIPS));
  newYork(f, low ? S - 0.24 : S + 0.44 * period, low ? S - 0.38 : S + 0.18 * period);
  kickUp(f);
  const down = { ...armL(150, 25, 8), ...armR(150, -25, 8) };
  const azimuth: Record<number, number> = { 1: 40, [-1]: -40 };
  const beats = ([
    [0, 0, -26, wide(62), down, head(-42), torso(8)],
    [0.14, 6, -34, { ...legL(72, 60, 5, -40), ...legR(48, -100, 5, 60) }, down, head(-42), torso(10)],
    [0.28, 34, -40, { ...legL(70, 82, 5, -50), ...legR(50, -88, 8, 60) }, armL(152, 45, 5), armR(110, -70, 20), head(-38), torso(5)],
    [0.42, 82, -38, { ...legL(58, 90, 5, -60), ...legR(58, -80, 8, 50) }, armL(155, 60, 5), armR(95, -100, 15), head(-10, -25), torso(-4)],
    [0.54, 124, -30, { ...legL(50, 82, 5, -50), ...legR(60, -75, 5, 50) }, armL(120, 85, 12), armR(128, -95, 8), head(0, -30), torso(-10)],
    [0.68, 158, -20, { ...legL(52, 75, 8, -50), ...legR(58, -80, 5, 50) }, armL(110, 75, 15), armR(155, -70, 5), head(-5, -20), torso(-8)],
    [0.84, 174, -4, { ...legL(60, 80, 5, -50), ...legR(52, -82, 8, 50) }, armL(145, 45, 8), armR(155, -40, 6), head(-36), torso(0)],
  ] as Lap[]).map(([u, heading, lean, ...poses]): Lap => {
    if (!low) return [u, heading, lean, ...poses];
    // The upper arm that carries the body stands upright under its shoulder; the free one
    // is held out to the side, off the floor.
    const under = (sign: number, up: number, elbow: number) => {
      const { el, az } = aim({ heading, pitch: 180 + 0.75 * lean, twist: -heading }, heading + 90 * sign, up);
      azimuth[sign] = near(az, azimuth[sign]);
      return [el, azimuth[sign], elbow] as const;
    };
    return [u, heading, 0.75 * lean, ...poses, armL(...(u < 0.5 || u > 0.8 ? under(1, -80, 90) : under(1, -40, 110))), armR(...(u < 0.2 || u > 0.6 ? under(-1, -80, 90) : under(-1, -40, 110)))];
  });
  laps(f, S, period, 0, count + 0.12, beats, 100);
  if (low) {
    // The last time the left elbow comes down later; until then its arm waits as it is.
    const waits = Object.assign({}, ...beats[beats.length - 1].slice(3)) as Record<string, number>;
    f.at(S + (count - 0.04) * period, { "armL.el": waits["armL.el"], "armL.az": waits["armL.az"] });
  }
  const [left, right] = low ? (["elbowL", "elbowR"] as const) : (["handL", "handR"] as const);
  for (let k = low ? 0 : 1; k <= count; k++) {
    const out = k < count;
    f.plant(right, S + (k - (low && !out ? 0.44 : 0.4)) * period, out ? S + (k + (low ? 0.12 : 0.24)) * period : E + (low ? 0.14 : 0.8), { ease: 0.06 });
    f.plant(left, S + (k - (low && !out ? 0.04 : low && k === 0 ? 0.1 : 0.2)) * period, out ? S + (k + 0.46) * period : E + (low ? 0.24 : 0.8), { ease: 0.06 });
  }
  f.carry(S, E);
  const [heading, twist] = [100 + 180 * count, -180 * count];
  if (low) {
    f.lie(E + 0.02, E + 0.55);
    chair(f, E, heading, twist, OFF_THE_ELBOWS);
  } else {
    tipOver(f, E, heading, twist);
    stance(f, E + 0.55, E + TIPS, heading, twist);
  }
  return f;
}
export const buildAirTrax = () => airFlare(0.8, 4, false);
export const buildElbowAirTrax = () => airFlare(0.76, 4, true);

type Flare = { period: number; count: number; /** Lean of the trunk with the legs in front, at the side and behind. */ lean: [number, number, number]; /** Degrees each leg is away from the middle of the two. */ open: number; high: number; low: number };

/** Circles of the legs around the hands, which make way for them one after the other. The
 * body faces the same way all the time and leans away from the legs. */
function flare({ period, count, lean, open, high, low }: Flare): FloorRig {
  const base = 80;
  const S = NY + 0.2;
  const E = S + count * period;
  const f = new FloorRig(squatEnd(E + SQUATS));
  newYork(f, S + 0.55 * period, S + 0.14 * period);
  f.at(NY, { pitch: 94 });
  let last: Pose = {};
  const steps = 24;
  for (let i = 0; i <= steps * count; i++) {
    // The middle of the legs goes round from behind over the right side to the front.
    const u = i / steps;
    const side = 360 * u;
    const [c, z] = [Math.cos(side * DEG), Math.sin(side * DEG)];
    const pitch = c > 0 ? lean[1] + (lean[2] - lean[1]) * c ** 2 : lean[1] + (lean[0] - lean[1]) * c ** 2;
    const at = { heading: base + side, pitch, twist: -side };
    const to = (yaw: number, up: number, before: number) => {
      const { el, az } = aim(at, base + yaw, up);
      return { el, az: near(az, before) };
    };
    const old = last as Record<string, number>;
    const L = to(180 + side - open * c, low + (high - low) * Math.max(0, z < 0 ? -z : 0) ** 1.5, old["L.az"] ?? 30);
    const R = to(180 + side + open * c, low + (high - low) * Math.max(0, z) ** 1.5, old["R.az"] ?? -30);
    // A hand is off the floor while the legs pass on its side.
    const freeL = smooth(0.5, 0.62, u % 1) * (1 - smooth(0.82, 0.96, u % 1));
    const freeR = smooth(0.04, 0.16, u % 1) * (1 - smooth(0.36, 0.48, u % 1));
    const AL = to(90 + 60 * freeL * Math.cos((u % 1) * 2 * Math.PI), -80 + 62 * freeL, old["armL.az"] ?? 15);
    const AR = to(-90 - 60 * freeR * -Math.cos((u % 1) * 2 * Math.PI), -80 + 62 * freeR, old["armR.az"] ?? -15);
    last = { ...legL(L.el, L.az, 3, 0), ...legR(R.el, R.az, 3, 0), ...armL(AL.el, AL.az, 6 + 25 * freeL), ...armR(AR.el, AR.az, 6 + 25 * freeR) };
    f.at(S + u * period, { ...at, roll: 0, ...last, ...torso(4 - 6 * c), ...head(-12 * c) });
  }
  for (let k = 0; k < count; k++) {
    f.plant("handR", S + (k + 0.47) * period, k < count - 1 ? S + (k + 1.07) * period : E + 0.75, { ease: 0.07 });
    f.plant("handL", S + (k + 0.93) * period, k < count - 1 ? S + (k + 1.55) * period : E + 0.75, { ease: 0.07 });
  }
  const back = (ch: string, goal: number) => (last as Record<string, number>)[ch] - near((last as Record<string, number>)[ch], goal);
  const wound: Pose = { "L.az": back("L.az", 30), "R.az": back("R.az", -30), "armL.az": back("armL.az", 15), "armR.az": back("armR.az", -15) };
  drawIn(f, E, base + 360 * count, -360 * count, wound);
  squat(f, E + 0.56, E + SQUATS, base + 360 * count, -360 * count, wound);
  return f;
}
/** Thomas flare: the legs wide apart, one high while the other sweeps under. */
export const buildFlare = () => flare({ period: 0.98, count: 4, lean: [46, 39, 68], open: 52, high: 72, low: 7 });
/** Marshall: the same circle with the legs closed, low over the floor. */
export const buildClosedFlare = () => flare({ period: 0.9, count: 4, lean: [40, 42, 68], open: 5, high: 6, low: 5 });

type Glide = {
  /** Seconds and turns of the whole spin. */
  time: number;
  count: number;
  /** Lean of the trunk (90 = level, less = head up). */
  pitch: number;
  /** When which hand is down, in seconds after the start, and how much it carries (1 = a full share). */
  hands: [hand: "handL" | "handR", from: number, to: number, load?: number][];
  shape: (s: number) => Pose;
  roll?: number;
  /** Height of the shoulders over the hands, in lengths of the forearm. */
  props?: number;
};

/** Around on the hands, face down and level, nothing else on the floor. */
function glide({ time, count, pitch, hands, shape, roll = 0, props }: Glide): FloorRig {
  const S = NY + 0.3;
  const E = S + time;
  const f = new FloorRig(chairEnd(E));
  const start = 125;
  const last = start + 360 * count;
  newYork(f, NY + 0.1, NY + 0.22);
  f.at(NY, { pitch: 98 });
  const steps = Math.ceil(time / 0.08);
  for (let i = 0; i <= steps; i++) {
    const s = (i / steps) * time;
    f.at(S + s, { heading: start + (360 * count * s) / time, pitch, roll, twist: 0, ...shape(s) });
  }
  for (const [hand, from, to, load] of hands) f.plant(hand, S + from, S + to, { spins: true, ease: 0.05, props, load });
  f.carry(S - 0.1, E, (t) => smooth(S - 0.35, S + 0.3, t));
  chair(f, E, last + 20, 0, { left: 0.02, right: 0.12 });
  return f;
}

/** The arm whose elbow sits in the side of the belly, the forearm upright under it. */
const stabL = armL(8, 10, 66, -22);
const stabR = armR(8, -10, 66, 22);
/** The same for one arm alone: its hand is under the middle of the body. */
const stab = armL(12, -20, 65, -30);

/** Beats of `every` seconds: the hand is down for the first `down` seconds of each. */
const beats = (hand: "handL" | "handR", first: number, every: number, down: number, until: number): [typeof hand, number, number][] =>
  Array.from({ length: Math.floor((until - first - down) / every + 1e-6) + 1 }, (_, k) => [hand, first + k * every, first + k * every + down]);

/** Cricket: hops on the left hand, the elbow in the belly; the right hand pushes each time. */
export const buildCricket = () => {
  const hop = 0.38;
  const time = 8 * hop;
  const push = beats("handR", 0.04, hop, 0.2, time - 0.2).map(([hand, from, to]): Glide["hands"][number] => [hand, from, to, 0.3]);
  return glide({
    time,
    count: 4,
    pitch: 95,
    props: 1.2,
    roll: -5,
    hands: [...beats("handL", 0, hop, 0.27, time - 0.05), ...push],
    shape: (s) => {
      const kick = 0.5 + 0.5 * Math.cos(((s - 0.29) / hop) * 2 * Math.PI);
      return { ...stab, ...armR(72 + 14 * kick, -28 - 22 * kick, 32 + 30 * kick), ...legL(16 + 16 * kick, 30, 68 + 34 * kick, 0, -20), ...legR(14 + 14 * kick, -30, 62 + 40 * kick, 0, -20), ...torso(6 * kick), ...head(-32) };
    },
  });
};

/** Jackhammer: the cricket on one hand, the other arm on the back. */
export const buildJackhammer = () => {
  const hop = 0.43;
  const time = 7 * hop;
  return glide({
    time,
    count: 3.5,
    pitch: 95,
    props: 1.2,
    roll: -8,
    hands: beats("handL", 0, hop, 0.32, time - 0.05),
    shape: (s) => {
      const kick = 0.5 + 0.5 * Math.cos(((s - 0.34) / hop) * 2 * Math.PI);
      const free = smooth(0, 0.3, s);
      return { ...stab, ...mix(armR(80, -40, 40), armR(58, -148, 78, 0), free), ...legL(14 + 18 * kick, 25, 58 + 38 * kick, 0, -20), ...legR(10 + 14 * kick, -40, 52 + 44 * kick, 0, -20), ...torso(6 * kick), ...head(-28) };
    },
  });
};

/** Turtle: both elbows in the belly, the hands step round in turn. */
export const buildTurtle = () => {
  const step = 0.42;
  const time = 8 * step;
  return glide({
    time,
    count: 4,
    pitch: 94,
    props: 1.2,
    hands: [...beats("handL", 0, step, 0.27, time - 0.05), ...beats("handR", step / 2, step, 0.27, time - 0.05)],
    shape: (s) => {
      const w = 0.5 + 0.5 * Math.sin((s / (2 * step)) * 2 * Math.PI);
      return { ...stabL, ...stabR, ...legL(10 + 62 * w, 40, 25 + 60 * w, -20, -20), ...legR(8 + 10 * (1 - w), -45, 20 + 35 * (1 - w), 20, -20), ...head(-32) };
    },
  });
};

/** Air turtle: up on nearly straight arms, the hands hop round together, the feet stay
 * just off the floor. */
export const buildAirTurtle = () => {
  const step = 0.3;
  const time = 11 * step;
  return glide({
    time,
    count: 4,
    pitch: 72,
    hands: [...beats("handL", 0, step, 0.18, time - 0.1), ...beats("handR", 0.05, step, 0.18, time - 0.1)],
    shape: (s) => {
      const kick = 0.5 + 0.5 * Math.cos(((s - 0.26) / step) * 2 * Math.PI);
      return { ...armL(4, 10, 44, -15), ...armR(4, -10, 44, 15), ...legL(8 + 6 * kick, 165, 42 + 16 * kick, 0, -30), ...legR(6 + 6 * kick, -165, 34 + 16 * kick, 0, -30), ...head(-18), ...torso(-4) };
    },
  });
};

/** UFO: crouched over straight arms, the knees outside of them; the hands walk round. */
export const buildUfo = () => {
  const step = 0.36;
  const time = 9 * step;
  return glide({
    time,
    count: 4,
    pitch: 80,
    hands: [...beats("handL", 0, step, 0.25, time - 0.05), ...beats("handR", step / 2, step, 0.25, time - 0.05)],
    shape: (s) => {
      const w = Math.sin((s / (2 * step)) * 2 * Math.PI);
      return { ...armL(58, -4, 6, 0), ...armR(58, 4, 6, 0), ...legL(78 + 8 * w, 42, 100, -10, -20), ...legR(78 - 8 * w, -42, 100, 10, -20), ...torso(22), ...head(-22) };
    },
  });
};

type Stay = { S: number; T: number; /** Beats of the roll at which the spin begins. */ from: number; time: number; count: number; way: { pitch: number; twist: number; roll?: number }; shape: (s: number) => Pose; drive: (s: number) => number };

/** Rolls as in a windmill, but stays on one part of the back, spins there and sits up. */
function stay({ S, T, from, time, count, way, shape, drive }: Stay): FloorRig {
  const A = S + from * T;
  const B = A + time;
  const f = new FloorRig(loungeEnd(B));
  newYork(f, S + 0.22 * T, S + 0.36 * T);
  const roll = (u: number): Pose => {
    const i = Math.max(1, ROLL.findIndex((b) => b[0] >= u));
    const [a, b] = [ROLL[i - 1], ROLL[i]];
    const w = (u - a[0]) / (b[0] - a[0]);
    const [, heading, pitch, twist, bend] = a.map((v, k) => v + (b[k] - v) * w);
    return { heading: 90 + heading, pitch, twist, ...torso(bend) };
  };
  for (const [u] of ROLL) if (u < from - 0.05) f.at(S + u * T, { ...roll(u), ...straddle(64, 82), ...(u < 0.1 ? ready : { ...armR(78, -20, 80), ...armL(58, 20, 100) }), ...head(u < 0.1 ? -10 : 25, 0, u < 0.1 ? 0 : -34) });
  const begin = (roll(from) as Record<string, number>).heading;
  const steps = Math.ceil(time / 0.1);
  for (let i = 0; i <= steps; i++) {
    const s = (i / steps) * time;
    f.at(A + s, { heading: begin + (360 * count * s) / time, roll: 0, ...way, ...shape(s) });
  }
  f.lie(S + 0.15 * T, f.clipDuration);
  f.carry(S, B, (t) => drive(t - A));
  lounge(f, B, begin + 360 * count + 40);
  return f;
}

/** Backspin: rolled up on the upper back, the hands on the shins. */
export const buildBackSpin = () => {
  const ball: Pose = { ...legL(112, 14, 105, 0, 10), ...legR(112, -14, 105, 0, 10), ...armL(92, -8, 38), ...armR(92, 8, 38), ...torso(34), ...head(38) };
  const open: Pose = { ...straddle(78, 48, 12), ...armR(85, -25, 60), ...armL(70, -10, 100), ...torso(22), ...head(30) };
  return stay({ S: NY + 0.33, T: 0.84, from: 0.57, time: 3, count: 4.5, way: { pitch: 112, twist: -180 }, drive: (s) => 1 - 0.4 * smooth(0.3, 3, s), shape: (s) => mix(open, ball, smooth(0, 0.35, s) * (1 - smooth(2.6, 2.95, s))) });
};

/** Shoulder spin: on the left shoulder, its arm along the floor, the hips up over it. */
export const buildShoulderSpin = () =>
  stay({
    S: NY + 0.33,
    T: 0.84,
    from: 0.32,
    time: 2.9,
    count: 4.5,
    way: { pitch: 140, twist: -92 },
    drive: (s) => 1 - 0.25 * smooth(0.3, 2.9, s),
    shape: (s) => ({ ...legL(66 + 8 * Math.sin(s * 5), 62, 8, -40), ...legR(40 + 10 * Math.sin(s * 5 + 1), -72, 14, 40), ...armL(48, 62, 28, 20), ...armR(98, -62, 78, -30), ...head(28, 0, -38), ...torso(6) }),
  });

/** The chair out of a spin on the left side: the hands push the body up over the elbow. */
const UNROLLED: Chair = { sits: 0.6, left: 0.16, right: 0.04, side: 74 };

/** Side spin: curled up on the left side, knees drawn in. */
export function buildSideSpin(): FloorRig {
  const [A, time, count] = [NY + 0.63, 3, 4.25];
  const B = A + time;
  const f = new FloorRig(chairEnd(B, UNROLLED));
  newYork(f, NY + 0.2, NY + 0.44);
  f.at(NY, { pitch: 96, twist: 4 });
  f.at(NY + 0.2, { heading: 125, pitch: 78, twist: -28, ...legL(75, 25, 70), ...legR(45, -60, 20), ...armL(75, 40, 45), ...armR(90, -5, 20), ...torso(8) });
  f.at(NY + 0.42, { heading: 195, pitch: 80, twist: -72, ...legL(85, 10, 80), ...legR(70, -20, 45), ...armL(75, 15, 95), ...armR(95, 20, 45), ...torso(18), ...head(5, 0, -20) });
  const curled: Pose = { ...legL(96, 4, 108, 0, 10), ...legR(90, 2, 100, 0, 10), ...armL(72, -12, 125), ...armR(62, 12, 118), ...torso(26), ...head(14, 0, -24) };
  const steps = 30;
  for (let i = 0; i <= steps; i++) {
    const s = (i / steps) * time;
    f.at(A + s, { heading: 275 + (360 * count * s) / time, pitch: 90, roll: 0, twist: -90, ...curled });
  }
  f.lie(NY + 0.36, B + 0.4);
  f.carry(NY + 0.08, B, (t) => smooth(NY - 0.02, NY + 0.58, t) * (1 - 0.4 * smooth(A + 0.3, B, t)));
  chair(f, B, 275 + 360 * count + 60, 0, UNROLLED);
  return f;
}

export const POWER: Record<string, () => FloorRig> = {
  swipes: buildSwipes,
  windmill: buildWindmill,
  nutcracker: buildNutcracker,
  "egg-roll": buildEggRoll,
  "baby-windmill": buildBabyWindmill,
  "elio-windmill": buildElioWindmill,
  headspin: buildHeadSpin,
  "headspin-open": buildHeadSpinOpen,
  "headspin-endless": buildHeadSpinEndless,
  "headspin-egg": buildHeadSpinEgg,
  "headspin-radar": buildHeadSpinRadar,
  drill: buildDrill,
  "back-spin": buildBackSpin,
  "shoulder-spin": buildShoulderSpin,
  "side-spin": buildSideSpin,
  flare: buildFlare,
  "closed-flare": buildClosedFlare,
  cricket: buildCricket,
  jackhammer: buildJackhammer,
  turtle: buildTurtle,
  "air-turtle": buildAirTurtle,
  ufo: buildUfo,
  "a-trax": buildATrax,
  "a-trax-wrapped": buildATraxWrapped,
  "1990": build1990,
  "2000": build2000,
  "air-trax": buildAirTrax,
  "elbow-air-trax": buildElbowAirTrax,
};
