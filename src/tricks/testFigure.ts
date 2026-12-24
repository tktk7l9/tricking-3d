import * as THREE from "three";
import { mixamoBoneName } from "./authoring";
import { BONES, makeSkeleton, type Body, type Effector, type Skeleton } from "./body";

/* The bare skeleton of a character, for playing clips in tests without
 * loading the model. */

export type Figure = { root: THREE.Group; bones: Skeleton; body: Body };

export function makeFigure(body: Body): Figure {
  const root = new THREE.Group();
  const bones = makeSkeleton(body);
  for (const k of BONES) bones[k].name = mixamoBoneName(k);
  bones.hips.position.set(...body.joints.hips.offset);
  root.add(bones.hips);
  root.updateMatrixWorld(true);
  return { root, bones, body };
}

/** Height of the lowest point of a foot, or of a planted palm, above the floor. */
export function effectorHeight({ bones, body }: Figure, effector: Effector): number {
  const { bone, points, pad } = body.contacts[effector];
  return Math.min(...points.map((p) => bones[bone].localToWorld(new THREE.Vector3(...p)).y)) - pad;
}

/** World position of the point a planted foot or hand turns around. */
export function effectorPivot({ bones, body }: Figure, effector: Effector): THREE.Vector3 {
  const { bone, pivot } = body.contacts[effector];
  return bones[bone].localToWorld(new THREE.Vector3(...pivot));
}
