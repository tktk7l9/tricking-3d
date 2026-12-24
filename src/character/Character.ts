import * as THREE from "three";
import { BONES, centreOfMass, type Body } from "../tricks/body";
import type { Figure } from "./figures";

export type BoneKey =
  | "hips"
  | "spine"
  | "spine1"
  | "spine2"
  | "neck"
  | "head"
  | "leftShoulder"
  | "leftArm"
  | "leftForeArm"
  | "leftHand"
  | "rightShoulder"
  | "rightArm"
  | "rightForeArm"
  | "rightHand"
  | "leftUpLeg"
  | "leftLeg"
  | "leftFoot"
  | "leftToe"
  | "rightUpLeg"
  | "rightLeg"
  | "rightFoot"
  | "rightToe";

export type Bones = Record<BoneKey, THREE.Object3D>;

/** The performer. The figure it appears as can be changed at any time. */
export class Character {
  readonly root = new THREE.Group();
  private worn: Figure;
  private mirrored = false;

  constructor(figure: Figure) {
    this.worn = figure;
    this.wear(figure);
  }

  get figure(): Figure {
    return this.worn;
  }

  get bones(): Bones {
    return this.worn.bones;
  }

  get body(): Body {
    return this.worn.body;
  }

  wear(figure: Figure) {
    this.root.remove(this.worn.object);
    this.worn = figure;
    this.root.add(figure.object);
    this.setMirrored(this.mirrored);
    this.resetPose();
  }

  /** Shows the mirror image. Its left arm and leg are the model's right ones, so they take the left's colour. */
  setMirrored(mirrored: boolean) {
    this.mirrored = mirrored;
    this.root.scale.x = mirrored ? -1 : 1;
    this.worn.swapSides(mirrored);
  }

  /** Puts the figure back into its rest pose (T-pose, no turned joints). */
  resetPose() {
    for (const key of BONES) {
      this.bones[key].position.set(...this.body.joints[key].offset);
      this.bones[key].quaternion.identity();
    }
  }

  /** Centre of mass of the current pose, in world space. */
  getCentreOfMass(target = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateWorldMatrix(true, true);
    return centreOfMass(this.body, this.bones, target);
  }
}
