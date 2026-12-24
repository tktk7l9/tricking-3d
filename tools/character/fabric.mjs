// Turns the sculpted clothes of an avatar into the smooth surface of a
// stretched suit: fabric spans a hollow instead of following it.
import * as THREE from "three";
import { borderOf, smoothNormals, vec, weldIndex } from "./mesh.mjs";

const { smoothstep, lerp } = THREE.MathUtils;

/** Directions around the trunk and height of a row, for measuring it. */
const DIRECTIONS = 96;
const ROW = 0.01;
/** Hollows lower than twice this (metres) are spanned. */
const SPAN = 0.06;

const direction = (k) => {
  const a = (k / DIRECTIONS) * 2 * Math.PI;
  return vec(Math.sin(a), 0, Math.cos(a));
};

/** Radius of the convex outline around a row of measured radii. */
function outline(radii) {
  const points = radii.map((r, k) => direction(k).multiplyScalar(r));
  const cross = (o, a, b) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const sorted = [...points].sort((a, b) => a.x - b.x || a.z - b.z);
  const half = (list) => {
    const hull = [];
    for (const p of list) {
      while (hull.length > 1 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
      hull.push(p);
    }
    return hull.slice(0, -1);
  };
  const hull = [...half(sorted), ...half(sorted.reverse())];
  return radii.map((r, k) => {
    const d = direction(k);
    let out = r;
    hull.forEach((a, i) => {
      const b = hull[(i + 1) % hull.length];
      const [ex, ez] = [b.x - a.x, b.z - a.z];
      const det = d.z * ex - d.x * ez;
      if (Math.abs(det) < 1e-12) return;
      const at = (a.z * ex - a.x * ez) / det;
      const along = (d.x * a.z - d.z * a.x) / det;
      if (at > 0 && along >= -1e-6 && along <= 1 + 1e-6) out = Math.max(out, at);
    });
    return out;
  });
}

/** Spans hollows along a list of values: a dilation followed by an erosion. */
function closed(values, reach) {
  const pass = (list, pick) => list.map((_, i) => pick(...list.slice(Math.max(0, i - reach), i + reach + 1)));
  return pass(pass(values, Math.max), Math.min);
}

function blurred(values, width, wrap) {
  const n = values.length;
  return values.map((_, i) => {
    let sum = 0;
    let weight = 0;
    for (let j = -3 * width; j <= 3 * width; j++) {
      const k = wrap ? (i + j + n) % n : Math.min(n - 1, Math.max(0, i + j));
      const w = Math.exp(-((j / width) ** 2) / 2);
      sum += w * values[k];
      weight += w;
    }
    return sum / weight;
  });
}

/**
 * Stretches a suit over the trunk. `bottom` and `top` are the heights between
 * which the fabric is taut; it blends into the body over the next few
 * centimetres. `onTrunk(i)` says how much of vertex i belongs to the trunk.
 */
export function stretch(position, normal, index, { bottom, top, axis, onTrunk }) {
  const trunk = [];
  for (let t = 0; t < index.length; t += 3) {
    const corners = [index[t], index[t + 1], index[t + 2]];
    if (corners.every((i) => onTrunk(i) > 0.5)) trunk.push(...corners);
  }
  const geometry = new THREE.BufferGeometry().setIndex(trunk);
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(position), 3));
  const surface = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const caster = new THREE.Raycaster();

  const rows = Math.round((top - bottom) / ROW) + 1;
  let radius = Array.from({ length: rows }, (_, row) => {
    const measured = Array.from({ length: DIRECTIONS }, (_, k) => {
      caster.set(vec(0, bottom + row * ROW, axis), direction(k));
      return caster.intersectObject(surface).pop()?.distance ?? 0;
    });
    // Where the arm leaves the trunk there is no surface: carry on from the side.
    const known = measured.map((r) => r > 0);
    return outline(measured.map((r, k) => {
      if (known[k]) return r;
      let [a, b] = [1, 1];
      while (!known[(k - a + DIRECTIONS) % DIRECTIONS] && a < DIRECTIONS) a++;
      while (!known[(k + b) % DIRECTIONS] && b < DIRECTIONS) b++;
      return lerp(measured[(k - a + DIRECTIONS) % DIRECTIONS], measured[(k + b) % DIRECTIONS], a / (a + b));
    }));
  });
  const columns = Array.from({ length: DIRECTIONS }, (_, k) => {
    const column = radius.map((row) => row[k]);
    return blurred(closed(column, Math.round(SPAN / ROW)), 2, false);
  });
  radius = radius.map((_, row) => blurred(columns.map((column) => column[row]), 2, true));

  const weld = weldIndex(position);
  const border = borderOf(index, weld);
  const rim = weld.flatMap((g, i) => (border.has(g) ? [vec().fromArray(position, i * 3)] : []));
  /** Radius of the fabric in a direction (in columns) at a height (in rows). */
  const at = (column, row) => {
    const k = ((Math.floor(column) % DIRECTIONS) + DIRECTIONS) % DIRECTIONS;
    const r = Math.min(rows - 2, Math.max(0, Math.floor(row)));
    const across = (list) => lerp(list[k], list[(k + 1) % DIRECTIONS], column - Math.floor(column));
    return lerp(across(radius[r]), across(radius[r + 1]), Math.min(1, Math.max(0, row - r)));
  };
  for (let i = 0; i < weld.length; i++) {
    const p = vec().fromArray(position, i * 3);
    let weight = onTrunk(i) * smoothstep(p.y, bottom, bottom + 0.06) * (1 - smoothstep(p.y, top - 0.06, top));
    if (weight <= 0) continue;
    // The edge of the collar stays on the neck it is sewn to.
    weight *= smoothstep(Math.min(...rim.map((q) => q.distanceTo(p))), 0, 0.05);
    const angle = Math.atan2(p.x, p.z - axis);
    const column = (angle / (2 * Math.PI)) * DIRECTIONS;
    const row = (p.y - bottom) / ROW;
    const wanted = at(column, row);
    const scale = lerp(1, wanted / Math.max(Math.hypot(p.x, p.z - axis), 1e-6), weight);
    position[i * 3] = p.x * scale;
    position[i * 3 + 2] = axis + (p.z - axis) * scale;
    // The normal comes from the fabric, not from the triangles: those in a
    // hollow end up folded over each other.
    const turn = ((at(column + 1, row) - at(column - 1, row)) * DIRECTIONS) / (4 * Math.PI);
    const rise = (at(column, row + 1) - at(column, row - 1)) / (2 * ROW);
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const outward = vec(turn * sin + wanted * cos, 0, turn * cos - wanted * sin).cross(vec(rise * sin, 1, rise * cos)).normalize();
    vec().fromArray(normal, i * 3).lerp(outward, Math.min(1, weight * 1.5)).normalize().toArray(normal, i * 3);
  }
}

/** Evens out small relief (Taubin smoothing). `weightOf(i)` says how much vertex
 * i may move; the borders of the mesh stay where they are. */
export function iron(position, normal, index, weightOf, rounds = 60) {
  const weld = weldIndex(position);
  const count = Math.max(...weld) + 1;
  let place = Array.from({ length: count }, () => vec());
  const weight = new Float64Array(count);
  weld.forEach((g, i) => {
    place[g].fromArray(position, i * 3);
    weight[g] = weightOf(i);
  });
  const around = Array.from({ length: count }, () => new Set());
  for (let t = 0; t < index.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [weld[index[t + k]], weld[index[t + ((k + 1) % 3)]]];
      around[a].add(b);
      around[b].add(a);
    }
  }
  for (const g of borderOf(index, weld)) weight[g] = 0;
  for (let round = 0; round < rounds; round++) {
    for (const step of [0.6, -0.62]) {
      place = place.map((p, g) => {
        if (weight[g] === 0 || around[g].size === 0) return p;
        const mean = vec();
        for (const other of around[g]) mean.add(place[other]);
        return p.clone().lerp(mean.divideScalar(around[g].size), step * weight[g]);
      });
    }
  }
  weld.forEach((g, i) => place[g].toArray(position, i * 3));
  smoothNormals(position, index, weld).forEach((n, i) => {
    const w = weight[weld[i]];
    if (w > 0) vec().fromArray(normal, i * 3).lerp(n, w).normalize().toArray(normal, i * 3);
  });
}
