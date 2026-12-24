// Measures where the skin of the figures lies around their joints and writes
// src/tricks/skin.ts, so that a back, a shoulder or a head can rest on the floor:
//
//   npm install
//   node skin.mjs
//
// For every joint that can come to lie on the floor it keeps the outermost points
// of the skin that moves with it, looking from 42 sides, in the space of the joint
// (centimetres). Hands and feet are left out: body.ts says where they stand.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import * as THREE from "three";

const MODELS = fileURLToPath(new URL("../../src/character/models/", import.meta.url));
const OUT = fileURLToPath(new URL("../../src/tricks/skin.ts", import.meta.url));
/** Points closer than this to one that is kept already are left out (metres). */
const APART = 0.02;
const JOINTS = ["hips", "spine", "spine1", "spine2", "neck", "head", "leftShoulder", "leftArm", "leftForeArm", "leftUpLeg", "leftLeg"];

const bone = (name) => {
  const key = name.replace("mixamorig", "").replace("ToeBase", "Toe");
  return key[0].toLowerCase() + key.slice(1);
};
const sides = new THREE.IcosahedronGeometry(1, 1).getAttribute("position");
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

async function skinOf(file) {
  const doc = await io.read(MODELS + file);
  const found = {};
  for (const node of doc.getRoot().listNodes()) {
    const [mesh, skin] = [node.getMesh(), node.getSkin()];
    if (!mesh || !skin) continue;
    const joints = skin.listJoints();
    const inverse = joints.map((_, j) => new THREE.Matrix4().fromArray(skin.getInverseBindMatrices().getElement(j, [])));
    for (const part of mesh.listPrimitives()) {
      const [at, ids, weights] = ["POSITION", "JOINTS_0", "WEIGHTS_0"].map((name) => part.getAttribute(name));
      for (let i = 0; i < at.getCount(); i++) {
        const w = weights.getElement(i, []);
        const j = ids.getElement(i, [])[w.indexOf(Math.max(...w))];
        const p = new THREE.Vector3().fromArray(at.getElement(i, [])).applyMatrix4(inverse[j]);
        (found[bone(joints[j].getName())] ??= []).push(p);
      }
    }
  }
  const out = {};
  for (const key of JOINTS) {
    const points = found[key];
    const kept = [];
    for (let i = 0; i < sides.count; i++) {
      const side = new THREE.Vector3().fromBufferAttribute(sides, i);
      const far = points.reduce((a, b) => (b.dot(side) > a.dot(side) ? b : a));
      if (!kept.some((p) => p.distanceTo(far) < APART)) kept.push(far);
    }
    out[key] = kept.map((p) => p.toArray().map((x) => Math.round(x * 1000) / 10 + 0));
  }
  return out;
}

const table = (skin) =>
  Object.entries(skin)
    .map(([key, points]) => `  ${key}: ${JSON.stringify(points)},`)
    .join("\n");
fs.writeFileSync(
  OUT,
  `import type { BoneKey } from "../character/Character";

/* Written by tools/character/skin.mjs: the outermost points of the skin around
 * the joints of the figures, in the space of the joint (centimetres). The right
 * side mirrors the left. */

export type Skin = Partial<Record<BoneKey, [number, number, number][]>>;

export const MAN_SKIN: Skin = {
${table(await skinOf("man.glb"))}
};

export const WOMAN_SKIN: Skin = {
${table(await skinOf("woman.glb"))}
};
`,
);
