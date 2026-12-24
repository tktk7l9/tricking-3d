import * as THREE from "three";
import type { BoneKey } from "../character/Character";
import { applyRotations, type Body, type Rotations, type Skeleton } from "./body";

/* Placing limbs: two-bone inverse kinematics for legs and arms, and the small
 * helpers the passes in motion.ts and runup.ts share. */

export const DEG = Math.PI / 180;
export const AX = new THREE.Vector3(1, 0, 0);
export const UP = new THREE.Vector3(0, 1, 0);

export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const smooth = (a: number, b: number, x: number) => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
export const smoother = (u: number) => u * u * u * (u * (6 * u - 15) + 10);
export const rotX = (deg: number) => new THREE.Quaternion().setFromAxisAngle(AX, deg * DEG);

export type Leg = { up: BoneKey; lo: BoneKey; foot: BoneKey; toe: BoneKey };
export const LEGS: Record<"L" | "R", Leg> = {
  L: { up: "leftUpLeg", lo: "leftLeg", foot: "leftFoot", toe: "leftToe" },
  R: { up: "rightUpLeg", lo: "rightLeg", foot: "rightFoot", toe: "rightToe" },
};
export type Arm = { shoulder: BoneKey; up: BoneKey; lo: BoneKey; hand: BoneKey; sign: 1 | -1 };
export const ARMS: Record<"handL" | "handR", Arm> = {
  handL: { shoulder: "leftShoulder", up: "leftArm", lo: "leftForeArm", hand: "leftHand", sign: 1 },
  handR: { shoulder: "rightShoulder", up: "rightArm", lo: "rightForeArm", hand: "rightHand", sign: -1 },
};

export const worldPos = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
export const worldQuat = (o: THREE.Object3D) => new THREE.Quaternion().setFromRotationMatrix(o.matrixWorld);

export function place(skel: Skeleton, local: Rotations, hips: THREE.Vector3) {
  skel.hips.position.copy(hips);
  applyRotations(skel, local);
}

/**
 * Two-bone inverse kinematics: turns the upper bone and folds the joint so the
 * end reaches `target`, keeping the joint folding about the axis it already
 * folds about.
 */
export function reach(
  skel: Skeleton,
  local: Rotations,
  chain: { up: BoneKey; lo: BoneKey; end: BoneKey },
  target: THREE.Vector3,
  kind: { l1: number; l2: number; along: THREE.Vector3; hinge: THREE.Vector3; maxFold: number },
) {
  const root = worldPos(skel[chain.up]);
  const d = target.clone().sub(root);
  const { l1, l2 } = kind;
  const longest = (l1 + l2) * 0.9995;
  const shortest = Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(kind.maxFold * DEG));
  const dist = d.length();
  const len = clamp(dist, shortest, longest);
  d.divideScalar(dist);
  const fold = Math.acos(clamp((len * len - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1));
  const lead = Math.atan2(l2 * Math.sin(fold), l1 + l2 * Math.cos(fold));
  const hinge = kind.hinge.clone().applyQuaternion(worldQuat(skel[chain.up]));
  hinge.addScaledVector(d, -hinge.dot(d)).normalize();
  const dir = d.clone().applyAxisAngle(hinge, -lead);
  // Basis that carries the bone's own direction and hinge onto the solved ones.
  const from = new THREE.Matrix4().makeBasis(kind.along, kind.hinge, kind.along.clone().cross(kind.hinge));
  const to = new THREE.Matrix4().makeBasis(dir, hinge, dir.clone().cross(hinge));
  const q = new THREE.Quaternion().setFromRotationMatrix(to.multiply(from.transpose()));
  local[chain.up].copy(worldQuat(skel[chain.up].parent!).invert().multiply(q));
  local[chain.lo].setFromAxisAngle(kind.hinge, fold);
}

export const legKind = (body: Body) => ({
  l1: body.thigh,
  l2: body.shin,
  along: new THREE.Vector3(0, -1, 0),
  hinge: AX,
  maxFold: 142,
});
export const armKind = (body: Body, sign: 1 | -1) => ({
  l1: body.upperArm,
  l2: body.forearm,
  along: new THREE.Vector3(sign, 0, 0),
  hinge: new THREE.Vector3(0, -sign, 0),
  maxFold: 145,
});

/** Puts a foot at a world position and orientation. */
export function placeFoot(body: Body, skel: Skeleton, local: Rotations, leg: Leg, ankle: THREE.Vector3, q: THREE.Quaternion) {
  reach(skel, local, { up: leg.up, lo: leg.lo, end: leg.foot }, ankle, legKind(body));
  const shin = worldQuat(skel.hips).multiply(local[leg.up]).multiply(local[leg.lo]);
  local[leg.foot].copy(shin.invert().multiply(q));
}

/** Moves the hips no further from the planted ankles than the legs are long. */
export function keepWithinReach(body: Body, hips: THREE.Vector3, q: THREE.Quaternion, held: { leg: Leg; target: THREE.Vector3 }[]) {
  const longest = (body.thigh + body.shin) * 0.998;
  for (let round = 0; round < 6; round++) {
    let moved = 0;
    for (const { leg, target } of held) {
      const joint = new THREE.Vector3(...body.joints[leg.up].offset).applyQuaternion(q).add(hips);
      const d = target.clone().sub(joint);
      const over = d.length() - longest;
      if (over <= 0) continue;
      hips.add(d.setLength(over));
      moved = Math.max(moved, over);
    }
    if (moved < 1e-4) return;
  }
}

/** Orientation of a foot turned the same way but lying flat on the floor. */
export function flattened(q: THREE.Quaternion): THREE.Quaternion {
  const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  return new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(f.x, f.z));
}

/** Lowest point of the sole for a foot at this orientation, relative to its ankle. */
export function soleBelow(body: Body, side: "L" | "R", q: THREE.Quaternion): number {
  return Math.min(...body.contacts[side].points.map((p) => new THREE.Vector3(...p).applyQuaternion(q).y));
}

/** Bends the toes so they stay on the floor while the heel is up. */
export function bendToes(local: Rotations, leg: Leg, q: THREE.Quaternion, low: number) {
  const drop = Math.asin(clamp(-new THREE.Vector3(0, 0, 1).applyQuaternion(q).y, -1, 1)) / DEG;
  local[leg.toe].copy(rotX(-clamp(drop, 0, 55) * (1 - smooth(0.01, 0.07, low))));
}
