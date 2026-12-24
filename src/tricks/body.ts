import * as THREE from "three";
import type { BoneKey } from "../character/Character";
import { MAN_SKIN, WOMAN_SKIN, type Skin } from "./skin";

/* The bodies the motion is solved for: joint offsets, the points that touch the
 * floor and how the mass is spread. All lengths in metres. */

type Vec3 = [number, number, number];

const PARENT: Record<BoneKey, BoneKey | null> = {
  hips: null,
  spine: "hips",
  spine1: "spine",
  spine2: "spine1",
  neck: "spine2",
  head: "neck",
  leftShoulder: "spine2",
  leftArm: "leftShoulder",
  leftForeArm: "leftArm",
  leftHand: "leftForeArm",
  rightShoulder: "spine2",
  rightArm: "rightShoulder",
  rightForeArm: "rightArm",
  rightHand: "rightForeArm",
  leftUpLeg: "hips",
  leftLeg: "leftUpLeg",
  leftFoot: "leftLeg",
  leftToe: "leftFoot",
  rightUpLeg: "hips",
  rightLeg: "rightUpLeg",
  rightFoot: "rightLeg",
  rightToe: "rightFoot",
};

export const BONES = Object.keys(PARENT) as BoneKey[];

export type Effector = "L" | "R" | "handL" | "handR";
export const EFFECTORS: Effector[] = ["L", "R", "handL", "handR"];

/** Height of the wrist above the floor while the palm rests on it. */
export const WRIST = 0.045;

/** What differs from body to body. */
type Measures = {
  /** Rest offset of each joint from its parent (T-pose); the right side mirrors the left. */
  joints: Record<Exclude<BoneKey, `right${string}`>, Vec3>;
  /** Share of the body mass of each segment (one of each pair). */
  mass: Record<"head" | "chest" | "belly" | "pelvis" | "upperArm" | "forearm" | "hand" | "thigh" | "shank" | "foot", number>;
  /** Where along a limb its centre of mass lies, from the joint nearer the trunk (0 to 1). */
  centre: Record<"upperArm" | "forearm" | "thigh" | "shank", number>;
  skin: Skin;
};

type Contact = {
  bone: BoneKey;
  /** Points (in bone space) that may touch the floor: heel and ball of the
   * foot, and the wrist with the thickness of the palm (the hand itself is laid
   * flat afterwards, see motion.ts). */
  points: Vec3[];
  /** The point a planted effector turns around: the ball of the foot, the wrist. */
  pivot: Vec3;
  pad: number;
};

export class Body {
  readonly joints: Record<BoneKey, { parent: BoneKey | null; offset: Vec3 }>;
  /** Height of the ankle above the sole. */
  readonly ankle: number;
  readonly thigh: number;
  readonly shin: number;
  readonly upperArm: number;
  readonly forearm: number;
  readonly contacts: Record<Effector, Contact>;
  /** The body as point masses (six per segment) that have the same mass, centre
   * and moments of inertia as the segments. The masses add up to 1. */
  readonly points: { bone: BoneKey; mass: number; at: Vec3 }[];
  /** Points of the skin (in bone space) that may come to lie on the floor. */
  readonly skin: { bone: BoneKey; at: THREE.Vector3 }[];

  constructor({ joints, mass, centre, skin }: Measures) {
    this.joints = Object.fromEntries(
      BONES.map((k) => {
        const [x, y, z] = joints[k.replace("right", "left") as keyof Measures["joints"]];
        return [k, { parent: PARENT[k], offset: [k.startsWith("right") ? 0 - x : x, y, z] }];
      }),
    ) as Body["joints"];
    this.thigh = -joints.leftLeg[1];
    this.shin = -joints.leftFoot[1];
    this.upperArm = joints.leftForeArm[0];
    this.forearm = joints.leftHand[0];
    this.ankle = joints.hips[1] - this.thigh - this.shin;

    const foot = (bone: BoneKey, x: 1 | -1): Contact => ({
      bone,
      points: [[0, -this.ankle, -0.06], [x * 0.01, -this.ankle, 0.15]],
      pivot: [x * 0.01, -this.ankle, 0.12],
      pad: 0,
    });
    const hand = (bone: BoneKey): Contact => ({ bone, points: [[0, 0, 0]], pivot: [0, 0, 0], pad: WRIST });
    this.contacts = {
      L: foot("leftFoot", 1),
      R: foot("rightFoot", -1),
      handL: hand("leftHand"),
      handR: hand("rightHand"),
    };

    this.skin = (Object.entries(skin) as [BoneKey, Vec3[]][]).flatMap(([bone, points]) =>
      points.flatMap(([x, y, z]) => {
        const at = new THREE.Vector3(x, y, z).divideScalar(100);
        const other = { bone: bone.replace("left", "right") as BoneKey, at: at.clone().setX(-at.x) };
        return bone.startsWith("left") ? [{ bone, at }, other] : [{ bone, at }];
      }),
    );

    // Centres and radii of gyration (along x, y, z) of the segments. The trunk's
    // are those of a man with 0.2 m from the chest joint to the neck.
    const trunk = joints.neck[1] / 0.2;
    const { thigh, shin, upperArm, forearm } = this;
    const segments: { bone: BoneKey; mass: number; at: Vec3; spread: Vec3 }[] = [
      { bone: "head", mass: mass.head, at: [0, 0.09, 0.02], spread: [0.06, 0.08, 0.06] },
      { bone: "spine2", mass: mass.chest, at: [0, 0.08 * trunk, 0], spread: [0.11 * trunk, 0.07 * trunk, 0.06] },
      { bone: "spine1", mass: mass.belly, at: [0, 0.02, 0.01], spread: [0.1 * trunk, 0.06 * trunk, 0.06] },
      { bone: "hips", mass: mass.pelvis, at: [0, 0.02, 0], spread: [0.11, 0.05, 0.07] },
    ];
    for (const [side, x] of [["left", 1], ["right", -1]] as const) {
      segments.push(
        { bone: `${side}Arm`, mass: mass.upperArm, at: [x * centre.upperArm * upperArm, 0, 0], spread: [0.28 * upperArm, 0.025, 0.025] },
        { bone: `${side}ForeArm`, mass: mass.forearm, at: [x * centre.forearm * forearm, 0, 0], spread: [0.277 * forearm, 0.02, 0.02] },
        { bone: `${side}Hand`, mass: mass.hand, at: [x * 0.08, 0, 0], spread: [0.05, 0.02, 0.02] },
        { bone: `${side}UpLeg`, mass: mass.thigh, at: [0, -centre.thigh * thigh, 0], spread: [0.05, 0.3 * thigh, 0.05] },
        { bone: `${side}Leg`, mass: mass.shank, at: [0, -centre.shank * shin, 0], spread: [0.03, 0.277 * shin, 0.03] },
        { bone: `${side}Foot`, mass: mass.foot, at: [0, -0.06, 0.05], spread: [0.02, 0.02, 0.07] },
      );
    }
    const total = segments.reduce((sum, s) => sum + s.mass, 0);
    this.points = segments.flatMap(({ bone, mass, at, spread }) =>
      [0, 1, 2].flatMap((axis) =>
        [1, -1].map((sign) => {
          const p: Vec3 = [...at];
          p[axis] += sign * spread[axis] * Math.sqrt(3);
          return { bone, mass: mass / total / 6, at: p };
        }),
      ),
    );
  }
}

/* The joints are those of the character models (tools/character prints them), the
 * masses and centres those de Leva (1996) measured on men and on women. */

export const MAN = new Body({
  joints: {
    hips: [0, 0.8952, 0],
    spine: [0, 0.1203, -0.0016],
    spine1: [0, 0.153, -0.0069],
    spine2: [0, 0.1528, -0.0111],
    neck: [0, 0.1996, 0.0075],
    head: [0, 0.0662, 0.0203],
    leftShoulder: [0.0728, 0.1382, -0.0039],
    leftArm: [0.1376, -0.0313, -0.0018],
    leftForeArm: [0.2858, 0, 0],
    leftHand: [0.2709, 0, 0],
    leftUpLeg: [0.0884, 0, 0],
    leftLeg: [0, -0.399, 0],
    leftFoot: [0, -0.3967, 0],
    leftToe: [0.0096, -0.0992, 0.1377],
  },
  mass: {
    head: 0.0694,
    chest: 0.1596,
    belly: 0.1633,
    pelvis: 0.1117,
    upperArm: 0.0271,
    forearm: 0.0162,
    hand: 0.0061,
    thigh: 0.1416,
    shank: 0.0433,
    foot: 0.0137,
  },
  centre: { upperArm: 0.577, forearm: 0.457, thigh: 0.41, shank: 0.446 },
  skin: MAN_SKIN,
});

export const WOMAN = new Body({
  joints: {
    hips: [0, 0.9233, 0],
    spine: [0, 0.1203, -0.0016],
    spine1: [0, 0.1241, -0.0028],
    spine2: [0, 0.1212, -0.0132],
    neck: [0, 0.165, -0.0541],
    head: [0, 0.0686, 0.0156],
    leftShoulder: [0.0765, 0.114, -0.0386],
    leftArm: [0.0956, -0.0228, -0.0043],
    leftForeArm: [0.2527, 0, 0],
    leftHand: [0.2402, 0, 0],
    leftUpLeg: [0.0884, 0, 0],
    leftLeg: [0, -0.4261, 0],
    leftFoot: [0, -0.4005, 0],
    leftToe: [0.0095, -0.0973, 0.1351],
  },
  mass: {
    head: 0.0668,
    chest: 0.1545,
    belly: 0.1465,
    pelvis: 0.1247,
    upperArm: 0.0255,
    forearm: 0.0138,
    hand: 0.0056,
    thigh: 0.1478,
    shank: 0.0481,
    foot: 0.0129,
  },
  centre: { upperArm: 0.575, forearm: 0.456, thigh: 0.361, shank: 0.442 },
  skin: WOMAN_SKIN,
});

export type Rotations = Record<BoneKey, THREE.Quaternion>;
/** The posable joints of a body. */
export type Skeleton = Record<BoneKey, THREE.Object3D>;
/** Where an effector touches: its lowest point (y) and its pivot (xz). */
export type Touch = { xz: THREE.Vector2; y: number };

/** A bare skeleton with the hips at the origin. */
export function makeSkeleton(body: Body): Skeleton {
  const nodes = {} as Skeleton;
  for (const k of BONES) {
    nodes[k] = new THREE.Object3D();
    nodes[k].name = k;
  }
  for (const k of BONES) {
    const { parent, offset } = body.joints[k];
    if (parent) nodes[parent].add(nodes[k]);
    nodes[k].position.set(...offset);
  }
  nodes.hips.position.set(0, 0, 0);
  return nodes;
}

export function applyRotations(skel: Skeleton, local: Rotations) {
  for (const k of BONES) skel[k].quaternion.copy(local[k]);
  skel.hips.updateMatrixWorld(true);
}

const tmp = new THREE.Vector3();

/** Lowest point and pivot of each effector in the skeleton's world space. */
export function contactPositions(body: Body, skel: Skeleton): Record<Effector, Touch> {
  const out = {} as Record<Effector, Touch>;
  for (const e of EFFECTORS) {
    const c = body.contacts[e];
    const m = skel[c.bone].matrixWorld;
    let y = Infinity;
    for (const p of c.points) y = Math.min(y, tmp.set(...p).applyMatrix4(m).y - c.pad);
    tmp.set(...c.pivot).applyMatrix4(m);
    out[e] = { xz: new THREE.Vector2(tmp.x, tmp.z), y };
  }
  return out;
}

/** Centre of mass of the posed skeleton in world space. */
export function centreOfMass(body: Body, skel: Skeleton, out = new THREE.Vector3()): THREE.Vector3 {
  out.set(0, 0, 0);
  for (const p of body.points) out.addScaledVector(tmp.set(...p.at).applyMatrix4(skel[p.bone].matrixWorld), p.mass);
  return out;
}

/** Positions (xyz triplets) of the point masses about the centre of mass, in the skeleton's world space. */
export function massPoints(body: Body, skel: Skeleton): Float64Array {
  const out = new Float64Array(body.points.length * 3);
  const c = centreOfMass(body, skel);
  body.points.forEach((p, i) => tmp.set(...p.at).applyMatrix4(skel[p.bone].matrixWorld).sub(c).toArray(out, i * 3));
  return out;
}
