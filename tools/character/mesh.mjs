// Small helpers for meshes held as flat arrays (xyz triplets and triangle indices).
import * as THREE from "three";

export const vec = (...xyz) => new THREE.Vector3(...xyz);

/** Vertices at the same place (split along texture seams) share one index. */
export function weldIndex(position) {
  const known = new Map();
  return Array.from({ length: position.length / 3 }, (_, i) => {
    const key = [0, 1, 2].map((k) => Math.round(position[i * 3 + k] * 1e4)).join();
    if (!known.has(key)) known.set(key, known.size);
    return known.get(key);
  });
}

/** Normals of the welded surface, one per vertex. */
export function smoothNormals(position, index, weld = weldIndex(position)) {
  const sums = weld.map(() => vec());
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => vec().fromArray(position, index[t + k] * 3));
    const face = b.sub(a).cross(c.sub(a));
    for (let k = 0; k < 3; k++) sums[weld[index[t + k]]].add(face);
  }
  sums.forEach((n) => n.normalize());
  return weld.map((i) => sums[i]);
}

/** Which welded vertices lie on an open border of the surface. */
export function borderOf(index, weld) {
  const edges = new Map();
  for (let t = 0; t < index.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const ends = [weld[index[t + k]], weld[index[t + ((k + 1) % 3)]]].sort((a, b) => a - b);
      const edge = edges.get(ends.join()) ?? { ends, faces: 0 };
      edge.faces++;
      edges.set(ends.join(), edge);
    }
  }
  return new Set([...edges.values()].filter((e) => e.faces === 1).flatMap((e) => e.ends));
}

/** The connected pieces of a mesh, each a list of triangle indices. */
export function pieces(position, index) {
  const weld = weldIndex(position);
  const parent = weld.map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let t = 0; t < index.length; t += 3) {
    for (const k of [1, 2]) parent[find(weld[index[t + k]])] = find(weld[index[t]]);
  }
  const out = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const piece = find(weld[index[t]]);
    if (!out.has(piece)) out.set(piece, []);
    out.get(piece).push(index[t], index[t + 1], index[t + 2]);
  }
  return [...out.values()];
}

/** Smallest box around the vertices of some triangles. */
export function bounds(position, index) {
  return new THREE.Box3().setFromPoints([...new Set(index)].map((i) => vec().fromArray(position, i * 3)));
}

/** The values of a glTF attribute as one flat float array. */
export function values(attribute) {
  const size = attribute.getElementSize();
  const out = new Float32Array(attribute.getCount() * size);
  for (let i = 0; i < attribute.getCount(); i++) out.set(attribute.getElement(i, []), i * size);
  return out;
}

/** Adds an accessor to `doc`. */
export function accessor(doc, type, array) {
  return doc.createAccessor().setType(type).setArray(array).setBuffer(doc.getRoot().listBuffers()[0]);
}

/** Adds a skinned primitive to `mesh`: flat arrays of positions, normals, joints and weights (four each). */
export function addPrimitive(doc, mesh, material, { position, normal, joints, weights, index }) {
  mesh.addPrimitive(
    doc
      .createPrimitive()
      .setMaterial(material)
      .setAttribute("POSITION", accessor(doc, "VEC3", new Float32Array(position)))
      .setAttribute("NORMAL", accessor(doc, "VEC3", new Float32Array(normal)))
      .setAttribute("JOINTS_0", accessor(doc, "VEC4", new Uint8Array(joints)))
      .setAttribute("WEIGHTS_0", accessor(doc, "VEC4", new Float32Array(weights)))
      .setIndices(accessor(doc, "SCALAR", Uint32Array.from(index ?? Array.from({ length: position.length / 3 }, (_, i) => i)))),
  );
}
