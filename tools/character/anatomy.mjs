// The see-through figure: the avatar's skin as glass, with a skeleton inside.
// The bones are those of the musculoskeletal models of MyoSim (Apache-2.0),
// which come from OpenSim: x points forward, y up and z to the right, and each
// bone is given about the joint nearer the trunk, the limbs hanging down.
import fs from "node:fs";
import path from "node:path";
import { MeshoptSimplifier } from "meshoptimizer";
import * as THREE from "three";
import { accessor, addPrimitive, bounds, pieces, smoothNormals, values, vec, weldIndex } from "./mesh.mjs";

const { smoothstep, clamp } = THREE.MathUtils;

/* ---------- glass ---------- */

/** Splits every triangle in four, rounding the surface after its normals (Phong tessellation). */
function rounded({ position, joints, weights }, index) {
  const normal = smoothNormals(position, index).flatMap((n) => n.toArray());
  const out = { position: [...position], normal, joints: [...joints], weights: [...weights], index: [] };
  const weld = weldIndex(position);
  const middles = new Map();
  const middle = (a, b) => {
    const edge = [weld[a], weld[b]].sort((x, y) => x - y).join();
    if (middles.has(edge)) return middles.get(edge);
    const [p, q] = [a, b].map((i) => vec().fromArray(position, i * 3));
    const [m, n] = [a, b].map((i) => vec().fromArray(normal, i * 3));
    const point = p.clone().lerp(q, 0.5);
    // Halfway between the planes that touch the surface at both ends.
    const lift = (at, up) => point.clone().addScaledVector(up, -point.clone().sub(at).dot(up));
    point.lerp(lift(p, m).lerp(lift(q, n), 0.5), 0.75);
    out.position.push(...point.toArray());
    out.normal.push(...m.add(n).normalize().toArray());
    // The skin at the middle hangs on the bones of the nearer end.
    out.joints.push(...joints.slice(a * 4, a * 4 + 4));
    out.weights.push(...weights.slice(a * 4, a * 4 + 4));
    middles.set(edge, out.position.length / 3 - 1);
    return middles.get(edge);
  };
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = index.slice(t, t + 3);
    const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
    out.index.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  return out;
}

/** Replaces the avatar's materials by "glass", which the app draws see-through.
 * The vertex colours say how much of a left limb (red) or a right limb (green)
 * each vertex is. */
export function turnToGlass(doc) {
  const glass = doc.createMaterial("glass").setRoughnessFactor(0.25).setMetallicFactor(0).setAlphaMode("BLEND");
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const skin = {
        position: values(prim.getAttribute("POSITION")),
        normal: values(prim.getAttribute("NORMAL")),
        joints: values(prim.getAttribute("JOINTS_0")),
        weights: values(prim.getAttribute("WEIGHTS_0")),
        index: [...prim.getIndices().getArray()],
      };
      const isHead = /head/.test(prim.getMaterial().getName());
      // The largest piece of the head is its skin; the others are the eyes.
      const face = isHead && pieces(skin.position, skin.index).sort((a, b) => b.length - a.length)[0];
      const shape = isHead ? rounded(skin, face) : skin;
      mesh.removePrimitive(prim);
      addPrimitive(doc, mesh, glass, shape);

      const sides = new Float32Array((shape.position.length / 3) * 4);
      for (let i = 0; i < sides.length / 4; i++) {
        const [x, y] = shape.position.slice(i * 3, i * 3 + 2);
        const arm = y > 0.93 ? smoothstep(Math.abs(x), 0.17, 0.23) : 0;
        const leg = 1 - smoothstep(y, 0.8, 0.93);
        sides[i * 4 + (x > 0 ? 0 : 1)] = Math.max(arm, leg);
        sides[i * 4 + 3] = 1;
      }
      mesh.listPrimitives()[0].setAttribute("COLOR_0", accessor(doc, "VEC4", sides));
    }
  }
}

/* ---------- bones ---------- */

/** A binary STL file as an indexed mesh. */
function readStl(file) {
  const data = fs.readFileSync(file);
  const known = new Map();
  const position = [];
  const index = [];
  for (let t = 0; t < data.readUInt32LE(80); t++) {
    const corners = [0, 1, 2].map((k) => {
      const at = 84 + t * 50 + 12 + k * 12;
      const v = [0, 4, 8].map((o) => data.readFloatLE(at + o));
      const key = v.map((x) => Math.round(x * 2e4)).join();
      if (!known.has(key)) {
        known.set(key, position.length / 3);
        position.push(...v);
      }
      return known.get(key);
    });
    if (new Set(corners).size === 3) index.push(...corners);
  }
  return { position, index };
}

/** Where the bones of a hand sit in the source: carpals from the wrist, the
 * others from the bone before them (x to the thumb, y up the arm, z to the palm). */
const CARPALS = {
  lunate: [0, 0, 0],
  scaphoid: [0.0123, -0.0045, -0.0013],
  pisiform: [-0.0134, -0.0099, -0.0106],
  triquetrum: [-0.0108, -0.0075, -0.0013],
  capitate: [0.004, -0.0151, 0.0023],
  trapezium: [0.0276, -0.009, -0.0116],
  trapezoid: [0.0131, -0.0191, -0.0001],
  hamate: [-0.007, -0.0175, 0.0016],
};
const FINGERS = [
  { bones: ["1mc", "thumbprox", "thumbdist"], at: [[0.0348, -0.0144, -0.0141], [0.0165, -0.0292, -0.0127], [0.014, -0.0259, -0.0101]] },
  { bones: ["2mc", "2proxph", "2midph", "2distph"], at: [[0.0187, -0.0527, 0.0074], [0.0035, -0.0282, 0.0036], [0.0075, -0.0413, 0.0073], [0.0033, -0.0249, 0.0012]] },
  { bones: ["3mc", "3proxph", "3midph", "3distph"], at: [[0.0045, -0.0543, 0.0097], [0.0002, -0.0263, 0.0018], [0.0017, -0.0442, 0.0062], [0.0014, -0.029, 0.002]] },
  { bones: ["4mc", "4proxph", "4midph", "4distph"], at: [[-0.0081, -0.0556, 0.0058], [-0.0018, -0.0237, -0.0002], [-0.0035, -0.0403, 0.0013], [-0.0023, -0.0248, 0.0006]] },
  { bones: ["5mc", "5proxph", "5midph", "5distph"], at: [[-0.0179, -0.0497, -0.0019], [-0.0016, -0.0214, -0.0015], [-0.0053, -0.0356, -0.0029], [-0.0029, -0.0207, -0.0022]] },
];

/** The shoulder joint in the trunk's frame of the source. */
const SOURCE_SHOULDER = vec(0.0032, 0.3715, 0.17);

/** Adds the skeleton to the T-pose of the avatar; `folder` holds the STL files. */
export async function addBones(doc, rig, folder) {
  await MeshoptSimplifier.ready;
  const { names, offsets } = rig;
  const nodes = Object.fromEntries(doc.getRoot().listNodes().map((n) => [n.getName(), n]));
  const node = (n) => nodes[`mixamorig${n[0].toUpperCase()}${n.slice(1)}`.replace(/Toe$/, "ToeBase")];
  /** Each joint in the T-pose. */
  const T = Object.fromEntries(
    names.map((n) => {
      const p = vec();
      for (let at = node(n); at; at = at.getParentNode()) p.add(vec(...at.getTranslation()));
      return [n, p];
    }),
  );

  const all = { position: [], normal: [], joints: [], weights: [], index: [] };
  /** Adds a mesh: `place` takes a point of the source to the T-pose, `hold`
   * says which bones carry a point there ([[name, share], ...]). */
  const add = ({ position, index }, place, hold, most) => {
    let kept = new Uint32Array(index);
    if (kept.length / 3 > most) kept = MeshoptSimplifier.simplify(kept, new Float32Array(position), 3, most * 3, 0.02)[0];
    const placed = [];
    for (let i = 0; i < position.length; i += 3) placed.push(place(vec(position[i], position[i + 1], position[i + 2])));
    // Mirrored bones are inside out: turn their triangles round.
    let volume = 0;
    for (let t = 0; t < kept.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => placed[kept[t + k]]);
      volume += a.dot(b.clone().cross(c));
    }
    if (volume < 0) kept = kept.map((_, i) => kept[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]);

    const used = [...new Set(kept)];
    const renumbered = new Map(used.map((i, k) => [i, k]));
    const flat = used.flatMap((i) => placed[i].toArray());
    const triangles = [...kept].map((i) => renumbered.get(i));
    const first = all.position.length / 3;
    all.position.push(...flat);
    all.normal.push(...smoothNormals(flat, triangles).flatMap((n) => n.toArray()));
    all.index.push(...triangles.map((i) => i + first));
    for (const i of used) {
      const held = hold(placed[i]).filter(([, share]) => share > 0.001);
      for (let k = 0; k < 4; k++) {
        all.joints.push(held[k] ? names.indexOf(held[k][0]) : 0);
        all.weights.push(held[k]?.[1] ?? 0);
      }
    }
  };
  const bone = (name) => readStl(path.join(folder, `${name}.stl`));
  const by = (name) => () => [[name, 1]];

  /* Trunk and head. */
  const spine = [
    ["hips", T.hips.y + 0.05],
    ["spine", T.spine.y + 0.03],
    ["spine1", T.spine1.y + 0.03],
    ["spine2", T.spine2.y],
    ["neck", T.neck.y - 0.02],
    ["head", T.head.y],
  ];
  /** Shares a point of the spine between the joints below and above it. */
  const bySpine = (from, to) => (p) => {
    const part = spine.slice(spine.findIndex(([n]) => n === from), spine.findIndex(([n]) => n === to) + 1);
    const above = part.findIndex(([, y]) => p.y < y);
    if (above === 0) return [[from, 1]];
    if (above < 0) return [[to, 1]];
    const [[low, y0], [high, y1]] = [part[above - 1], part[above]];
    const share = (p.y - y0) / (y1 - y0);
    return [[low, 1 - share], [high, share]];
  };

  const pelvis = (v) => vec(-v.z * 1.06, T.hips.y + (v.y + 0.0661) * 1.05, (v.x + 0.0707) * 1.05);
  for (const name of ["r_pelvis", "l_pelvis", "sacrum"]) add(bone(name), pelvis, by("hips"), 1200);

  // The source stands with a flatter back: the trunk is moved along the avatar's spine.
  const SCALE = 1.125;
  const BASE = 1.049;
  const back = (y) => (y < 0.2 ? -0.031 + y * 0.1 : -0.011 + clamp((y - 0.2) / 0.3, 0, 1) * 0.03);
  const trunk = (v) => vec(-v.z * SCALE, BASE + v.y * SCALE, v.x * SCALE + back(v.y));
  add(bone("hat_lumbar"), trunk, bySpine("hips", "spine1"), 1500);
  add(bone("hat_thoracic"), trunk, bySpine("spine1", "neck"), 2400);
  add(bone("hat_cervical"), trunk, bySpine("spine2", "head"), 1000);
  const skull = (v) => vec(-v.z * 1.1, BASE + v.y * SCALE, v.x * 1.1 + 0.022);
  add(bone("hat_skull"), skull, by("head"), 2600);
  add(bone("hat_jaw"), skull, by("head"), 900);

  // One file holds the ribs, the breastbone, the collarbones, the shoulder
  // blades and the maker's emblem (the piece with most triangles, left out).
  const chest = bone("hat_ribs_scap");
  const [, ...parts] = pieces(chest.position, chest.index).sort((a, b) => b.length - a.length);
  const ribs = [];
  for (const part of parts) {
    const { min, max } = bounds(chest.position, part);
    const middle = (min.z + max.z) / 2;
    const side = middle > 0 ? "right" : "left";
    const outward = Math.abs(middle);
    const isBlade = outward > 0.1 && max.x < 0.04;
    const isCollarbone = min.y > 0.36 && outward > 0.06;
    if (!isBlade && !isCollarbone) {
      ribs.push(...part);
      continue;
    }
    // The avatar's shoulders are wider, lower and further back than the source's.
    const joint = T[`${side}Arm`];
    const wanted = joint.clone().sub(trunk(SOURCE_SHOULDER.clone().setZ(Math.sign(middle) * SOURCE_SHOULDER.z)));
    const [inner, outer] = isBlade ? [0.083, 0.16] : [0.011, 0.13];
    const reach = (z) => clamp((Math.abs(z) - inner) / (outer - inner), 0, 1);
    const place = (v) => {
      const t = reach(v.z);
      const share = isBlade ? vec(1, 1, t) : vec(t, t, t);
      const moved = trunk(v).add(wanted.clone().multiply(share));
      if (!isBlade) return moved;
      // This skin leaves less room for the blade, above all for its tip.
      moved.z += 0.016 * clamp((joint.y - moved.y) / 0.13, 0, 1);
      return joint.clone().lerp(moved, 0.86);
    };
    // The blade is carried by the arm at the socket and lies on the ribs at its lower tip.
    const hold = (p) => {
      const share = isBlade ? 1 - 0.85 * clamp((joint.y - p.y) / 0.13, 0, 1) : reach(p.x / SCALE);
      return [[`${side}Shoulder`, share], ["spine2", 1 - share]];
    };
    add({ position: chest.position, index: part }, place, hold, 800);
  }
  add({ position: chest.position, index: ribs }, trunk, bySpine("spine1", "spine2"), 4200);

  /* Limbs: worked out on the right side, mirrored for the left. */
  for (const [side, mirror] of [["right", 1], ["left", -1]]) {
    const out = (v) => v.setX(v.x * mirror);
    const joint = (n) => out(T[side + n].clone());
    const [hip, knee, ankle] = [joint("UpLeg"), joint("Leg"), joint("Foot")];
    const [shoulder, elbow, wrist] = [joint("Arm"), joint("ForeArm"), joint("Hand")];

    const thigh = -offsets.leftLeg[1];
    const femur = (v) => out(vec(hip.x - v.z, hip.y + v.y * 1.01, hip.z + v.x - (v.y / thigh) * 0.0036));
    add(bone("r_femur"), femur, by(`${side}UpLeg`), 1200);
    const shank = (v) => out(vec(knee.x - v.z, knee.y + (v.y * -offsets.leftFoot[1]) / 0.4, knee.z + v.x));
    for (const name of ["r_tibia", "r_fibula"]) add(bone(name), shank, by(`${side}Leg`), 1200);
    const kneeCap = (v) => out(vec(knee.x - v.z * 0.95, knee.y - 0.012 + v.y * 0.95, knee.z + 0.043 + v.x));
    add(bone("r_patella"), kneeCap, () => [[`${side}UpLeg`, 0.5], [`${side}Leg`, 0.5]], 1200);
    add(bone("r_talus"), (v) => out(vec(ankle.x - v.z, ankle.y + v.y * 1.2, ankle.z + v.x)), by(`${side}Foot`), 1200);
    /** `forward`: how far the part of the foot lies ahead of the heel in the source. */
    const foot = (forward) => (v) =>
      out(vec(ankle.x - v.z - 0.0079, ankle.y - 0.058 + (v.y - forward * 0.011) * 1.3, ankle.z - 0.0488 + (v.x + forward) * 0.93));
    add(bone("r_foot"), foot(0), by(`${side}Foot`), 900);
    add(bone("r_bofoot"), foot(0.1788), by(`${side}Toe`), 800);

    // The arm hangs in the source and points sideways here.
    const sideways = (from, x, y, z) => out(vec(from.x + y, from.y + z, from.z + x));
    const upper = offsets.leftForeArm[0] / 0.2904;
    const humerus = (v) => {
      const t = clamp(-v.y / 0.2904, 0, 1);
      return sideways(shoulder, (v.x - 0.0061 * t) * upper, v.y * upper, (v.z + 0.0123 * t) * upper);
    };
    add(bone("humerus"), humerus, by(`${side}Arm`), 1200);
    const lower = offsets.leftHand[0] / 0.2535;
    const forearm = (x, y, z) => (v) => {
      const t = clamp(-(v.y + y) / 0.2535, 0, 1.05);
      return sideways(elbow, (v.x + x - 0.0184 * t) * lower, (v.y + y) * lower, (v.z + z - 0.045 * t) * lower);
    };
    add(bone("ulna"), forearm(0, 0, 0), by(`${side}ForeArm`), 1200);
    add(bone("radius"), forearm(0.0004, -0.0115, 0.02), by(`${side}ForeArm`), 1200);

    // Hand: every bone is turned and scaled onto the avatar's joints.
    const inHand = ([x, y, z]) => vec(y, z, x);
    for (const [name, at] of Object.entries(CARPALS)) {
      const carpal = (v) => out(inHand(v.toArray()).add(inHand(at)).multiplyScalar(1.1).add(wrist));
      add(bone(name), carpal, by(`${side}Hand`), 60);
    }
    FINGERS.forEach(({ bones, at }, finger) => {
      const joints = [0, 1, 2].map((k) => joint(`Finger${finger}${k}`));
      /** Takes a bone that runs along `source` from `start` to one that runs along `target` from `origin`. */
      const fit = (source, target, origin, start = vec()) => {
        const size = target.length() / source.length();
        const turn = new THREE.Quaternion().setFromUnitVectors(source.clone().normalize(), target.clone().normalize());
        return (v) => out(inHand(v.toArray()).add(start).multiplyScalar(size).applyQuaternion(turn).add(origin));
      };
      const hasPalmBone = bones.length === 4; // the thumb's is its first joint
      if (hasPalmBone) {
        const start = inHand(at[0]);
        add(bone(bones[0]), fit(start.clone().add(inHand(at[1])), joints[0].clone().sub(wrist), wrist, start), by(`${side}Hand`), 140);
      }
      const phalanges = hasPalmBone ? bones.slice(1) : bones;
      phalanges.forEach((name, k) => {
        // The last bone has no joint after it and follows the one before.
        const from = Math.min(k, 1);
        const source = inHand(at[from + (hasPalmBone ? 2 : 1)]);
        add(bone(name), fit(source, joints[from + 1].clone().sub(joints[from]), joints[k]), by(`${side}Finger${finger}${k}`), 110);
      });
    });
  }

  const material = doc.createMaterial("bone").setBaseColorFactor([0.68, 0.6, 0.47, 1]).setRoughnessFactor(0.6).setMetallicFactor(0);
  const inverseBind = new Float32Array(16 * names.length);
  const skin = doc.createSkin("bones").setSkeleton(node("hips"));
  names.forEach((n, i) => {
    new THREE.Matrix4().makeTranslation(T[n].clone().negate()).toArray(inverseBind, i * 16);
    skin.addJoint(node(n));
  });
  skin.setInverseBindMatrices(accessor(doc, "MAT4", inverseBind));
  const mesh = doc.createMesh("bones");
  addPrimitive(doc, mesh, material, all);
  nodes.character.addChild(doc.createNode("bones").setMesh(mesh).setSkin(skin));
}
