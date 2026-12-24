import * as THREE from "three";
import { mixamoBoneName } from "./authoring";
import { BONES, makeSkeleton, type Body, type Effector, type Rotations, type Skeleton } from "./body";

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

/** The keyframes of a built clip: every bone of the body, all at the same times. */
export function framesOf(clip: THREE.AnimationClip): { t: number; local: Rotations; hips: THREE.Vector3 }[] {
  const track = Object.fromEntries(clip.tracks.map((t) => [t.name, t]));
  const hips = track[`${mixamoBoneName("hips")}.position`].values;
  return Array.from(clip.tracks[0].times, (t, i) => ({
    t,
    local: Object.fromEntries(
      BONES.map((k) => [k, new THREE.Quaternion().fromArray(track[`${mixamoBoneName(k)}.quaternion`].values, i * 4)]),
    ) as Rotations,
    hips: new THREE.Vector3().fromArray(hips, i * 3),
  }));
}
