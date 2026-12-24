import * as THREE from "three";
import { applyRotations, makeSkeleton, massPoints, type Body, type Rotations } from "./body";

/* Rotation in the air. Once the feet have left the floor nothing can speed the
 * body up or slow it down: its angular momentum stays what it was at takeoff.
 * Pulling the arms and legs in makes it turn faster, opening up slows it down.
 *
 * The authored orientation of the hips says which way the body turns, where it
 * starts and where it ends. Two steps make the way between them follow the law:
 *
 *   1. `pace` re-times the poses of a flight, so the whole figure moves on fast
 *      while it is tucked and slowly while it is open.
 *   2. `conserve` then turns the hips so that the angular momentum hardly
 *      changes, while staying close enough to the authored orientation that a
 *      kick still hits what it was aimed at.
 */

export type Turning = { t: number; local: Rotations };

type Q = [number, number, number, number];
type V = [number, number, number];

/** What the pose does between two frames, seen from the hips: the moment of
 * inertia (xx, yy, zz, xy, xz, yz) and the momentum of the limbs themselves. */
type Step = { dt: number; inertia: number[]; limbs: V };

const still = new THREE.Quaternion();

const symMul = (m: number[], x: number, y: number, z: number): V => [
  m[0] * x + m[3] * y + m[4] * z,
  m[3] * x + m[1] * y + m[5] * z,
  m[4] * x + m[5] * y + m[2] * z,
];

function mul(a: Q, b: Q): Q {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
const conj = (q: Q): Q => [-q[0], -q[1], -q[2], q[3]];
/** Rotates a vector by a unit quaternion. */
function turn(q: Q, x: number, y: number, z: number): V {
  const tx = 2 * (q[1] * z - q[2] * y);
  const ty = 2 * (q[2] * x - q[0] * z);
  const tz = 2 * (q[0] * y - q[1] * x);
  return [
    x + q[3] * tx + q[1] * tz - q[2] * ty,
    y + q[3] * ty + q[2] * tx - q[0] * tz,
    z + q[3] * tz + q[0] * ty - q[1] * tx,
  ];
}
/** Quaternion of a rotation vector (radians) and back. */
function exp(x: number, y: number, z: number): Q {
  const a = Math.hypot(x, y, z);
  const s = a < 1e-9 ? 0.5 : Math.sin(a / 2) / a;
  return [x * s, y * s, z * s, Math.cos(a / 2)];
}
function log(q: Q): V {
  const sign = q[3] < 0 ? -1 : 1;
  const s = Math.hypot(q[0], q[1], q[2]);
  const k = s < 1e-9 ? 2 * sign : (sign * 2 * Math.atan2(s, sign * q[3])) / s;
  return [q[0] * k, q[1] * k, q[2] * k];
}
const length = (v: V) => Math.hypot(v[0], v[1], v[2]);
const toQ = (q: THREE.Quaternion): Q => [q.x, q.y, q.z, q.w];

function stepsOf(body: Body, frames: Turning[]): Step[] {
  const skel = makeSkeleton(body);
  const points = frames.map((f) => {
    applyRotations(skel, { ...f.local, hips: still });
    return massPoints(body, skel);
  });
  const out: Step[] = [];
  for (let k = 0; k + 1 < frames.length; k++) {
    const a = points[k];
    const b = points[k + 1];
    const dt = Math.max(frames[k + 1].t - frames[k].t, 1e-6);
    const I = [0, 0, 0, 0, 0, 0];
    const h: V = [0, 0, 0];
    for (let i = 0; i < body.points.length; i++) {
      const { mass: m } = body.points[i];
      const j = i * 3;
      const x = (a[j] + b[j]) / 2;
      const y = (a[j + 1] + b[j + 1]) / 2;
      const z = (a[j + 2] + b[j + 2]) / 2;
      const vx = (b[j] - a[j]) / dt;
      const vy = (b[j + 1] - a[j + 1]) / dt;
      const vz = (b[j + 2] - a[j + 2]) / dt;
      I[0] += m * (y * y + z * z);
      I[1] += m * (x * x + z * z);
      I[2] += m * (x * x + y * y);
      I[3] -= m * x * y;
      I[4] -= m * x * z;
      I[5] -= m * y * z;
      h[0] += m * (y * vz - z * vy);
      h[1] += m * (z * vx - x * vz);
      h[2] += m * (x * vy - y * vx);
    }
    out.push({ dt, inertia: I, limbs: h });
  }
  return out;
}

/** Angular momentum (per kg of body mass, world space) in every step of the given orientations. */
function momenta(path: Q[], moves: Step[]): V[] {
  return moves.map((s, k) => {
    const w = log(mul(conj(path[k]), path[k + 1]));
    const L = symMul(s.inertia, w[0] / s.dt, w[1] / s.dt, w[2] / s.dt);
    const middle = mul(path[k], exp(w[0] / 2, w[1] / 2, w[2] / 2));
    return turn(middle, L[0] + s.limbs[0], L[1] + s.limbs[1], L[2] + s.limbs[2]);
  });
}

/** Angular momentum of a stretch of motion, for checks. */
export function angularMomentum(body: Body, frames: Turning[]): THREE.Vector3[] {
  return momenta(frames.map((f) => toQ(f.local.hips)), stepsOf(body, frames)).map((h) => new THREE.Vector3(...h));
}

/** The momentum that fits all steps best when step k has the share `built[k]` of it. */
function mean(H: V[], moves: Step[], built: number[] = moves.map(() => 1)): V {
  const out: V = [0, 0, 0];
  let T = 0;
  H.forEach((h, k) => {
    for (let a = 0; a < 3; a++) out[a] += h[a] * moves[k].dt * built[k];
    T += moves[k].dt * built[k] ** 2;
  });
  return [out[0] / T, out[1] / T, out[2] / T];
}

/** How far a pose may be slowed down or sped up by `pace`. */
const SLOWEST = 1.55;
const FASTEST = 0.6;

/** Seconds from a kick at its highest to the landing: the leg has to come back
 * down, so the kick may not be left until the feet arrive. */
const FOLLOW_THROUGH = 0.17;

/** Moves the last kick of a flight forward when less than FOLLOW_THROUGH is left
 * after it: the poses before it get less time, those after it more. */
function leaveRoom(spans: number[], kicks: number[]) {
  const n = spans.length;
  const strongest = Math.max(...kicks);
  if (strongest < 0.5) return;
  let peak = kicks.length - 1;
  while (kicks[peak] < 0.8 * strongest) peak--;
  while (peak > 0 && kicks[peak - 1] > kicks[peak]) peak--;
  const sum = (from: number, to: number) => spans.slice(from, to).reduce((a, b) => a + b, 0);
  const before = sum(0, peak);
  const after = sum(peak, n);
  const wanted = Math.min(FOLLOW_THROUGH, 0.4 * (before + after));
  if (after >= wanted || peak < 2) return;
  const share = spans.map((_, k) => (k < peak ? (before + after - wanted) / before : wanted / after));
  for (let k = 0; k < n; k++) spans[k] *= smoothed(share, k, 4);
}

/** Average of the values around index k, weighted by a bell curve `width` wide. */
function smoothed(values: number[], k: number, width: number): number {
  let sum = 0;
  let weight = 0;
  for (let j = Math.max(0, k - 3 * width); j <= Math.min(values.length - 1, k + 3 * width); j++) {
    const w = Math.exp(-(((j - k) / width) ** 2));
    sum += w * values[j];
    weight += w;
  }
  return sum / weight;
}

/** Re-times the frames between the first and the last (which keep their times):
 * poses that would need more than the mean momentum get more time, others less.
 * `kicks` says how much of a kick each frame is (0 to 1). */
export function pace(body: Body, frames: Turning[], kicks: number[]) {
  const n = frames.length - 1;
  const t0 = frames[0].t;
  const T = frames[n].t - t0;
  for (let round = 0; round < 2; round++) {
    const moves = stepsOf(body, frames);
    const H = momenta(frames.map((f) => toQ(f.local.hips)), moves);
    const m = mean(H, moves);
    const size = length(m) || 1;
    const share = H.map((h) => (h[0] * m[0] + h[1] * m[1] + h[2] * m[2]) / (size * size));
    // Smooth over about 60 ms so that no pose changes speed abruptly.
    const limited = share.map((r) => Math.min(SLOWEST, Math.max(FASTEST, r)));
    const spans = limited.map((_, k) => smoothed(limited, k, 5) * moves[k].dt);
    if (round === 1) {
      const all = spans.reduce((x, y) => x + y, 0);
      for (let k = 0; k < n; k++) spans[k] *= T / all;
      leaveRoom(spans, kicks);
    }
    const total = spans.reduce((x, y) => x + y, 0);
    let t = t0;
    for (let k = 0; k < n; k++) {
      frames[k].t = t;
      t += (spans[k] * T) / total;
    }
    frames[n].t = t0 + T;
  }
}

/** How strongly the hips stay with the authored orientation: one radian away
 * from it weighs as much as this share of the angular momentum changing. */
const LOYALTY = 0.6;
/** The same while a kick is out: it has to point where it was aimed. */
const AIM = 1.8;
/** How strongly the angular momentum stays with the authored one, in seconds of
 * flight: poses that need little of it must not talk a flip out of turning over. */
const RESOLVE = 0.4;
/** Radians away from the authored orientation at which the pull back has doubled. */
const FAR = 0.5;
/** Furthest a frame is turned in one round (radians). */
const STRIDE = 0.35;

/** Turns the hips between the first and the last frame (both keep their
 * orientation) so that the angular momentum changes as little as possible.
 * `kicks` says how much of a kick each frame is (0 to 1).
 *
 * With `built`, the frames start with the push off the floor: it gives the share
 * of the final momentum the body has in each step (rising to 1 at the takeoff),
 * and the first frame may turn too, because the run-up leads into it. Returns
 * the momentum in the air.
 *
 * Gauss-Newton on the turn away from the authored orientation of every frame. */
export function conserve(body: Body, frames: Turning[], kicks: number[], built?: number[]): THREE.Vector3 {
  const n = frames.length - 1;
  const first = built ? 0 : 1;
  const share = built ?? Array.from({ length: n }, () => 1);
  const moves = stepsOf(body, frames);
  const authored = frames.map((f) => toQ(f.local.hips));
  let path = authored;
  const aim = mean(momenta(authored, moves), moves, share);
  const size = length(aim) + 0.2;
  const settled = (H: V[]): V => {
    const T = moves.reduce((sum, s, k) => sum + s.dt * share[k] ** 2, 0);
    const m = mean(H, moves, share);
    return [0, 1, 2].map((a) => (m[a] * T + aim[a] * RESOLVE) / (T + RESOLVE)) as V;
  };
  // Far from the authored orientation the pull back grows quickly, or a flip
  // could slip round into not turning over at all.
  const loyalty = (k: number, away: V) =>
    (LOYALTY + (AIM - LOYALTY) * kicks[k]) * (1 + (length(away) / FAR) ** 3);
  const span = (k: number) => ((moves[k - 1]?.dt ?? 0) + moves[k].dt) / 2;
  const cost = (p: Q[]) => {
    const H = momenta(p, moves);
    const m = settled(H);
    let sum = (RESOLVE * ((m[0] - aim[0]) ** 2 + (m[1] - aim[1]) ** 2 + (m[2] - aim[2]) ** 2)) / (size * size);
    H.forEach((h, k) => {
      const s = share[k];
      sum += (moves[k].dt * ((h[0] - s * m[0]) ** 2 + (h[1] - s * m[1]) ** 2 + (h[2] - s * m[2]) ** 2)) / (size * size);
    });
    for (let k = first; k < n; k++) {
      const away = log(mul(p[k], conj(authored[k])));
      sum += (loyalty(k, away) * length(away)) ** 2 * span(k);
    }
    return sum;
  };
  let best = cost(path);

  for (let round = 0; round < 14; round++) {
    const H = momenta(path, moves);
    // Unknowns: a small turn d[k] per inner frame and the constant momentum C.
    // Each step asks for H + A d[k] + B d[k + 1] = share C. Normal equations: block
    // tridiagonal in d, bordered by C.
    const diag = path.map(() => new Float64Array(9));
    const next = path.map(() => new Float64Array(9));
    const right = path.map(() => new Float64Array(12)); // columns: known side, then C's x, y, z
    const cc = new Float64Array(12);
    for (let k = 0; k < n; k++) {
      const { dt, inertia } = moves[k];
      const w = dt / (size * size);
      const I = worldInertia(path[k], inertia);
      const [x, y, z] = H[k];
      // Turning the whole step by d carries H along: d x H = -[H] d.
      const half = [0, z / 2, -y / 2, -z / 2, 0, x / 2, y / 2, -x / 2, 0];
      const A = I.map((v, i) => half[i] - v / dt);
      const B = I.map((v, i) => half[i] + v / dt);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          let aa = 0;
          let bb = 0;
          let ab = 0;
          for (let i = 0; i < 9; i += 3) {
            aa += A[i + r] * A[i + c];
            bb += B[i + r] * B[i + c];
            ab += A[i + r] * B[i + c];
          }
          diag[k][r * 3 + c] += w * aa;
          diag[k + 1][r * 3 + c] += w * bb;
          next[k][r * 3 + c] += w * ab;
          right[k][r * 4 + 1 + c] += w * share[k] * A[c * 3 + r];
          right[k + 1][r * 4 + 1 + c] += w * share[k] * B[c * 3 + r];
          right[k][r * 4] -= w * A[c * 3 + r] * H[k][c];
          right[k + 1][r * 4] -= w * B[c * 3 + r] * H[k][c];
        }
        cc[r * 4] += w * share[k] * H[k][r];
        cc[r * 4 + 1 + r] += w * share[k] ** 2;
      }
    }
    for (let r = 0; r < 3; r++) {
      cc[r * 4] += (RESOLVE * aim[r]) / (size * size);
      cc[r * 4 + 1 + r] += RESOLVE / (size * size);
    }
    for (let k = first; k < n; k++) {
      const away = log(mul(path[k], conj(authored[k])));
      const w = loyalty(k, away) ** 2 * span(k);
      for (let r = 0; r < 3; r++) {
        diag[k][r * 3 + r] += w;
        right[k][r * 4] -= w * away[r];
      }
    }
    const d = solveBordered(diag, next, right, cc, first, n);
    const largest = Math.max(...d.map(length));
    // Shorten the step until it helps.
    let step = Math.min(1, STRIDE / largest);
    let tried = path;
    let after = Infinity;
    for (let halving = 0; halving < 5 && after >= best; halving++, step /= 2) {
      tried = path.map((q, k) => (k < first || k === n ? q : mul(exp(d[k][0] * step, d[k][1] * step, d[k][2] * step), q)));
      after = cost(tried);
    }
    if (after >= best) break;
    const gain = best - after;
    path = tried;
    best = after;
    if (gain < 1e-4 * best) break;
  }
  path.forEach((q, k) => {
    if (k >= first && k < n) frames[k].local.hips.set(...q).normalize();
  });
  return new THREE.Vector3(...settled(momenta(path, moves)));
}

function worldInertia(q: Q, I: number[]): number[] {
  const cols = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map(([x, y, z]) => {
    const b = turn(conj(q), x, y, z);
    return turn(q, ...symMul(I, ...b));
  });
  return [0, 1, 2].flatMap((r) => cols.map((c) => c[r]));
}

/** Solves the bordered block tridiagonal system of `conserve` for frames first..n-1. */
function solveBordered(
  diag: Float64Array[],
  next: Float64Array[],
  right: Float64Array[],
  cc: Float64Array,
  first: number,
  n: number,
): V[] {
  // Forward elimination.
  const D: number[][] = [];
  const R: Float64Array[] = [];
  for (let k = first; k < n; k++) {
    const a = diag[k].slice();
    const r = right[k].slice();
    if (k > first) {
      // Rows of frame k: transpose(next[k-1]) d[k-1] + diag d[k] + ...
      const inv = D[k - 1];
      const up = next[k - 1];
      const L = product(transpose3(up), inv, 3);
      const f = product(L, up, 3);
      const g = product(L, R[k - 1], 4);
      for (let i = 0; i < 9; i++) a[i] -= f[i];
      for (let i = 0; i < 12; i++) r[i] -= g[i];
    }
    D[k] = inverse3(a);
    R[k] = r;
  }
  // Back substitution, keeping the dependence on C as three extra columns.
  const X: Float64Array[] = [];
  for (let k = n - 1; k >= first; k--) {
    const r = R[k].slice();
    if (k < n - 1) {
      const g = product(next[k], X[k + 1], 4);
      for (let i = 0; i < 12; i++) r[i] -= g[i];
    }
    X[k] = product(D[k], r, 4);
  }
  // C from its own rows: sum over steps of w (C - H - A d - B d') = 0.
  const M = new Float64Array(9);
  const b = [cc[0], cc[4], cc[8]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i * 3 + j] = cc[i * 4 + 1 + j];
  for (let k = first; k < n; k++) {
    for (let i = 0; i < 3; i++) {
      for (let r = 0; r < 3; r++) {
        const w = right[k][r * 4 + 1 + i];
        b[i] += w * X[k][r * 4];
        for (let j = 0; j < 3; j++) M[i * 3 + j] -= w * X[k][r * 4 + 1 + j];
      }
    }
  }
  const inv = inverse3(M);
  const C = [0, 1, 2].map((i) => inv[i * 3] * b[0] + inv[i * 3 + 1] * b[1] + inv[i * 3 + 2] * b[2]);
  return diag.map((_, k): V => {
    const x = X[k];
    if (!x) return [0, 0, 0];
    const at = (r: number) => x[r * 4] + x[r * 4 + 1] * C[0] + x[r * 4 + 2] * C[1] + x[r * 4 + 3] * C[2];
    return [at(0), at(1), at(2)];
  });
}

/** 3x3 times 3xm, row by row. */
function product(a: ArrayLike<number>, b: ArrayLike<number>, m: number): Float64Array {
  const out = new Float64Array(3 * m);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < m; c++) out[r * m + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[m + c] + a[r * 3 + 2] * b[2 * m + c];
  return out;
}
const transpose3 = (a: ArrayLike<number>) => [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]];
function inverse3(m: ArrayLike<number>): number[] {
  const a = m[4] * m[8] - m[5] * m[7];
  const b = m[5] * m[6] - m[3] * m[8];
  const c = m[3] * m[7] - m[4] * m[6];
  const det = m[0] * a + m[1] * b + m[2] * c;
  return [
    a / det,
    (m[2] * m[7] - m[1] * m[8]) / det,
    (m[1] * m[5] - m[2] * m[4]) / det,
    b / det,
    (m[0] * m[8] - m[2] * m[6]) / det,
    (m[2] * m[3] - m[0] * m[5]) / det,
    c / det,
    (m[1] * m[6] - m[0] * m[7]) / det,
    (m[0] * m[4] - m[1] * m[3]) / det,
  ];
}
