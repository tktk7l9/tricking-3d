/* Least squares along a motion: finds the values at every frame, and a few others
 * that hold for many frames, that come closest to everything that is asked of them.
 * A demand may link neighbouring frames (up to two apart) and any of the others. */

/** How many frames away a demand may reach. */
const BAND = 2;

export class Fit {
  private band: Float64Array[];
  private side: Float64Array[];
  private corner: Float64Array[];
  private right: Float64Array;

  constructor(
    private frames: number,
    private others = 0,
  ) {
    this.band = Array.from({ length: frames }, () => new Float64Array(BAND + 1));
    this.side = Array.from({ length: frames }, () => new Float64Array(others));
    this.corner = Array.from({ length: others }, () => new Float64Array(others));
    this.right = new Float64Array(frames + others);
  }

  /** Adds weight · (sum of coefficient · unknown − value)² to what is made small.
   * The unknowns are numbered: first the frames, then the others. */
  ask(terms: [number, number][], value: number, weight: number) {
    const n = this.frames;
    for (const [i, p] of terms) {
      this.right[i] += weight * p * value;
      for (const [j, q] of terms) {
        if (j < i) continue;
        const add = weight * p * q;
        if (i >= n) this.corner[i - n][j - n] += add;
        else if (j >= n) this.side[i][j - n] += add;
        else this.band[i][j - i] += add;
      }
    }
  }

  solve(): number[] {
    const { frames: n, others: m, band, side, corner, right } = this;
    // Nobody asks anything of some unknowns: they stay near zero.
    for (let i = 0; i < n; i++) band[i][0] += 1e-9;
    for (let i = 0; i < m; i++) corner[i][i] += 1e-9;
    for (let k = 0; k < n; k++) {
      const pivot = band[k][0];
      for (let d = 1; d <= BAND && k + d < n; d++) {
        const f = band[k][d] / pivot;
        if (f === 0) continue;
        for (let e = d; e <= BAND; e++) if (k + e < n) band[k + d][e - d] -= f * band[k][e];
        for (let j = 0; j < m; j++) side[k + d][j] -= f * side[k][j];
        right[k + d] -= f * right[k];
      }
      for (let i = 0; i < m; i++) {
        const f = side[k][i] / pivot;
        if (f === 0) continue;
        for (let j = i; j < m; j++) corner[i][j] -= f * side[k][j];
        right[n + i] -= f * right[k];
      }
    }
    for (let k = 0; k < m; k++) {
      for (let i = k + 1; i < m; i++) {
        const f = corner[k][i] / corner[k][k];
        for (let j = i; j < m; j++) corner[i][j] -= f * corner[k][j];
        right[n + i] -= f * right[n + k];
      }
    }
    const x = new Array<number>(n + m);
    for (let k = m - 1; k >= 0; k--) {
      let v = right[n + k];
      for (let j = k + 1; j < m; j++) v -= corner[k][j] * x[n + j];
      x[n + k] = v / corner[k][k];
    }
    for (let k = n - 1; k >= 0; k--) {
      let v = right[k];
      for (let d = 1; d <= BAND && k + d < n; d++) v -= band[k][d] * x[k + d];
      for (let j = 0; j < m; j++) v -= side[k][j] * x[n + j];
      x[k] = v / band[k][0];
    }
    return x;
  }
}
