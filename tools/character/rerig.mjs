// Moves a Rocketbox avatar (a 3ds Max Biped) onto this app's skeleton: the 22
// Mixamo-named bones the clips drive, plus the finger bones. Every bone of the
// result has no rotation in the T-pose, so a clip written for the skeleton plays
// on it as it is. The vertices stay where the artist put them (an A-pose); the
// inverse bind matrices hold the turn from there to the T-pose.
import * as THREE from "three";
import { accessor, vec } from "./mesh.mjs";

/** The rotation that takes the frame of `a` (exactly) and `b` (as near as possible) to that of `A` and `B`. */
function align(a, b, A, B) {
  const frame = (first, second) => {
    const x = first.clone().normalize();
    const y = second.clone().addScaledVector(x, -second.dot(x)).normalize();
    return new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y));
  };
  return frame(A, B).multiply(frame(a, b).transpose());
}

/** "leftArm" → "mixamorigLeftArm", "leftToe" → "mixamorigLeftToeBase". */
export function mixamoName(bone) {
  return `mixamorig${bone[0].toUpperCase()}${bone.slice(1)}`.replace(/Toe$/, "ToeBase");
}

/** Fingers curl a little when nobody thinks about them (radians, per joint). */
const RELAXED = [0.12, 0.2, 0.2];

/**
 * Re-rigs `doc` in place. Returns the bone names in joint order, each bone's
 * position in the bind pose, and the T-pose offsets from the parent bone.
 */
export function rerig(doc) {
  const root = doc.getRoot();

  const source = Object.fromEntries(root.listNodes().map((n) => [n.getName().replace("Bip01 ", ""), n]));
  const worldMatrix = (name) => new THREE.Matrix4().fromArray(source[name].getWorldMatrix());
  const at = (name) => vec().setFromMatrixPosition(worldMatrix(name));

  /** name → { source joint, parent, turn from the bind pose to the T-pose, T-pose position } */
  const bones = new Map();
  const add = (name, joint, parent, turn) => {
    const position = parent
      ? bones.get(parent).position.clone().add(at(joint).sub(at(bones.get(parent).joint)).applyMatrix4(bones.get(parent).turn))
      : at(joint);
    bones.set(name, { joint, parent, turn, position });
  };

  const upright = new THREE.Matrix4();
  add("hips", "Pelvis", null, upright);
  add("spine", "Spine", "hips", upright);
  add("spine1", "Spine1", "spine", upright);
  add("spine2", "Spine2", "spine1", upright);
  add("neck", "Neck", "spine2", upright);
  add("head", "Head", "neck", upright);

  for (const [side, prefix, x] of [["left", "L ", 1], ["right", "R ", -1]]) {
    const shoulder = at(`${prefix}UpperArm`);
    const elbow = at(`${prefix}Forearm`);
    const wrist = at(`${prefix}Hand`);
    const upper = elbow.clone().sub(shoulder);
    const fore = wrist.clone().sub(elbow);
    const hinge = upper.clone().cross(fore); // the elbow's axis, vertical in the T-pose
    const out = vec(x, 0, 0);
    const down = vec(0, -x, 0);
    const hand = align(at(`${prefix}Finger2`).sub(wrist), at(`${prefix}Finger1`).sub(at(`${prefix}Finger4`)), out, vec(0, 0, 1));
    add(`${side}Shoulder`, `${prefix}Clavicle`, "spine2", upright);
    add(`${side}Arm`, `${prefix}UpperArm`, `${side}Shoulder`, align(upper, hinge, out, down));
    add(`${side}ForeArm`, `${prefix}Forearm`, `${side}Arm`, align(fore, hinge, out, down));
    add(`${side}Hand`, `${prefix}Hand`, `${side}ForeArm`, hand);
    for (let finger = 0; finger < 5; finger++) {
      for (let j = 0; j < 3; j++) {
        const parent = j === 0 ? `${side}Hand` : `${side}Finger${finger}${j - 1}`;
        add(`${side}Finger${finger}${j}`, `${prefix}Finger${finger}${j || ""}`, parent, hand);
      }
    }
  }
  for (const [side, prefix, x] of [["left", "L ", 1], ["right", "R ", -1]]) {
    const hip = at(`${prefix}Thigh`);
    const knee = at(`${prefix}Calf`);
    const ankle = at(`${prefix}Foot`);
    const down = vec(0, -1, 0);
    const forward = vec(0, 0, 1);
    const toes = at(`${prefix}Toe0`).sub(ankle).setY(0).normalize();
    const kneeCap = toes.clone().add(forward).normalize(); // between straight ahead and the toes
    const foot = align(vec(0, 1, 0), toes, vec(0, 1, 0), vec(x * 0.07, 0, 1).normalize());
    add(`${side}UpLeg`, `${prefix}Thigh`, "hips", align(knee.clone().sub(hip), kneeCap, down, forward));
    add(`${side}Leg`, `${prefix}Calf`, `${side}UpLeg`, align(ankle.clone().sub(knee), kneeCap, down, forward));
    add(`${side}Foot`, `${prefix}Foot`, `${side}Leg`, foot);
    add(`${side}Toe`, `${prefix}Toe0`, `${side}Foot`, foot);
  }

  const names = [...bones.keys()];
  const joints = Object.fromEntries(names.map((n) => [n, at(bones.get(n).joint)]));
  const offsetOf = (n) => {
    const { position, parent } = bones.get(n);
    return parent ? position.clone().sub(bones.get(parent).position) : position.clone();
  };
  const nodes = {};
  for (const n of names) {
    nodes[n] = doc.createNode(mixamoName(n)).setTranslation(offsetOf(n).toArray());
    const finger = /^(left|right)Finger([1-4])(\d)$/.exec(n);
    if (finger) {
      const curl = RELAXED[finger[3]] * (finger[1] === "left" ? -1 : 1);
      nodes[n].setRotation(new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), curl).toArray());
    }
    const { parent } = bones.get(n);
    if (parent) nodes[parent].addChild(nodes[n]);
  }
  const character = doc.createNode("character").addChild(nodes.hips);

  // Each source joint moves the vertices of the nearest bone that is kept.
  const kept = new Map(names.map((n) => [source[bones.get(n).joint], n]));
  const boneOf = (joint) => {
    for (let n = joint; n; n = n.getParentNode()) if (kept.has(n)) return names.indexOf(kept.get(n));
    return 0;
  };

  const skinned = root.listNodes().filter((n) => n.getMesh());
  for (const node of skinned) {
    const mesh = node.getMesh();
    const oldSkin = node.getSkin();
    const oldJoints = oldSkin.listJoints();
    const firstInverse = oldSkin.getInverseBindMatrices().getElement(0, []);
    // Out of the quantised mesh space, into metres in the bind pose.
    const toMetres = worldMatrix(oldJoints[0].getName().replace("Bip01 ", "")).multiply(new THREE.Matrix4().fromArray(firstInverse));
    const boneIndex = oldJoints.map(boneOf);
    for (const prim of mesh.listPrimitives()) {
      for (const target of prim.listTargets()) prim.removeTarget(target);
      const position = prim.getAttribute("POSITION");
      const normal = prim.getAttribute("NORMAL");
      const oldBones = prim.getAttribute("JOINTS_0");
      const oldWeights = prim.getAttribute("WEIGHTS_0");
      const count = position.getCount();
      const positions = new Float32Array(count * 3);
      const normals = new Float32Array(count * 3);
      const indices = new Uint8Array(count * 4);
      const weights = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        vec(...position.getElement(i, [])).applyMatrix4(toMetres).toArray(positions, i * 3);
        vec(...normal.getElement(i, [])).transformDirection(toMetres).toArray(normals, i * 3);
        const share = new Map();
        const w = oldWeights.getElement(i, []);
        oldBones.getElement(i, []).forEach((j, k) => {
          if (w[k] > 0) share.set(boneIndex[j], (share.get(boneIndex[j]) ?? 0) + w[k]);
        });
        const total = [...share.values()].reduce((sum, x) => sum + x, 0);
        [...share].forEach(([bone, weight], k) => {
          indices[i * 4 + k] = bone;
          weights[i * 4 + k] = weight / total;
        });
      }
      prim
        .setAttribute("POSITION", accessor(doc, "VEC3", positions))
        .setAttribute("NORMAL", accessor(doc, "VEC3", normals))
        .setAttribute("JOINTS_0", accessor(doc, "VEC4", indices))
        .setAttribute("WEIGHTS_0", accessor(doc, "VEC4", weights));
    }
    const inverseBind = new Float32Array(16 * names.length);
    const skin = doc.createSkin(mesh.getName()).setSkeleton(nodes.hips);
    names.forEach((n, i) => {
      const back = new THREE.Matrix4().makeTranslation(joints[n].clone().negate());
      bones.get(n).turn.clone().multiply(back).toArray(inverseBind, i * 16);
      skin.addJoint(nodes[n]);
    });
    skin.setInverseBindMatrices(accessor(doc, "MAT4", inverseBind));
    mesh.setExtras({}).setWeights([]);
    character.addChild(doc.createNode(mesh.getName()).setMesh(mesh).setSkin(skin));
  }

  const scene = root.listScenes()[0];
  for (const child of scene.listChildren()) scene.removeChild(child);
  scene.addChild(character);
  for (const node of skinned) node.dispose();
  for (const animation of root.listAnimations()) animation.dispose();

  const offsets = Object.fromEntries(
    names.filter((n) => !n.includes("Finger")).map((n) => [n, offsetOf(n).toArray().map((v) => +v.toFixed(4))]),
  );
  return { names, joints, offsets };
}
