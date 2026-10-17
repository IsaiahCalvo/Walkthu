/** Original MIT adapter to the exact retained JSfeat SVD; no native/Node math fallback. */
import cv from '../../../../../../../../../experiments/ordinal-monocular-vo/vendor/jsfeat-linalg.cjs';
export const transpose = (a, rows, cols) => Array.from({ length: a.length }, (_, i) => a[(i % rows) * cols + Math.floor(i / rows)]);
export function mul(a, b, rows, inner, cols) {
  return Array.from({ length: rows * cols }, (_, i) => {
    const r = Math.floor(i / cols), c = i % cols; let sum = 0;
    for (let k = 0; k < inner; k++) sum += a[r * inner + k] * b[k * cols + c];
    return sum;
  });
}
export const mat3 = (a, b) => mul(a, b, 3, 3, 3);
export const vec3 = (a, b) => mul(a, b, 3, 3, 1);
export const norm = a => Math.hypot(...a);
export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
export const unit = a => { const n = norm(a); if (!(n > 1e-12)) throw Error('zero-direction'); return a.map(x => x / n); };
export const det3 = a => a[0] * (a[4] * a[8] - a[5] * a[7]) - a[1] * (a[3] * a[8] - a[5] * a[6]) + a[2] * (a[3] * a[7] - a[4] * a[6]);
export function inverse3(a) {
  const d = det3(a); if (!Number.isFinite(d) || Math.abs(d) < 1e-12) throw Error('singular-matrix');
  return [a[4]*a[8]-a[5]*a[7],a[2]*a[7]-a[1]*a[8],a[1]*a[5]-a[2]*a[4],
    a[5]*a[6]-a[3]*a[8],a[0]*a[8]-a[2]*a[6],a[2]*a[3]-a[0]*a[5],
    a[3]*a[7]-a[4]*a[6],a[1]*a[6]-a[0]*a[7],a[0]*a[4]-a[1]*a[3]].map(v => v / d);
}
export function svd(values, rows, cols) {
  if (rows < 3 || rows > 160 || cols < 3 || cols > 9 || values.length !== rows * cols || values.some(v => !Number.isFinite(v))) throw Error('svd-input-bound');
  const A = new cv.matrix_t(cols, rows, cv.F64_t | cv.C1_t), W = new cv.matrix_t(1, cols, cv.F64_t | cv.C1_t);
  const U = new cv.matrix_t(rows, rows, cv.F64_t | cv.C1_t), V = new cv.matrix_t(cols, cols, cv.F64_t | cv.C1_t);
  A.data.set(values); cv.linalg.svd_decompose(A, W, U, V, 0);
  // Return only the thin factor that participates in A=UΣVᵀ. The vendor's unused
  // tall left complement is neither returned nor claimed orthogonal.
  const active = Math.min(rows, cols);
  const u = Array.from({ length: rows * active }, (_, i) => U.data[Math.floor(i / active) * rows + i % active]);
  const v = Array.from(V.data).slice(0, cols * cols), s = Array.from(W.data).slice(0, cols);
  return validateThinSVD(values, rows, cols, { u, v, s });
}
/** Arithmetic validator; the real solver always obtains factors from the retained vendor. */
export function validateThinSVD(values, rows, cols, { u, v, s }) {
  const active = Math.min(rows, cols);
  if (u.length !== rows * active || v.length !== cols * cols || s.length !== cols) throw Error('svd-factor-shape');
  if ([...u, ...v, ...s].some(x => !Number.isFinite(x)) || s.some((x, i) => x < 0 || i > 0 && x > s[i - 1] + 1e-10)) throw Error('svd-invalid-output');
  // JSfeat uses a binary32-sized stopping epsilon even with F64 storage. These checks
  // bound arithmetic residual only; they are not a physical covariance/confidence claim.
  for (const [m, height, n] of [[u, rows, active], [v, cols, cols]]) {
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      let q = 0; for (let k = 0; k < height; k++) q += m[k * n + i] * m[k * n + j];
      if (Math.abs(q - (i === j ? 1 : 0)) > 1e-4) throw Error('svd-nonorthogonal');
    }
  }
  let residual = 0, scale = 0;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    let reconstructed = 0;
    for (let k = 0; k < active; k++) reconstructed += u[i * active + k] * s[k] * v[j * cols + k];
    residual += (reconstructed - values[i * cols + j]) ** 2; scale += values[i * cols + j] ** 2;
  }
  if (Math.sqrt(residual / Math.max(scale, 1e-24)) > 1e-4) throw Error('svd-reconstruction');
  return { u, v, s, uRows: rows, uCols: active, unusedTallLeftComplementQualified: false };
}
export function nullVector(rows, columns) {
  const result = svd(rows.flat(), rows.length, columns);
  if (!(result.s[0] > 0) || result.s[columns - 2] / result.s[0] < 1e-5 ||
      result.s[columns - 1] > result.s[columns - 2] * .5) throw Error('degenerate-design');
  return Array.from({ length: columns }, (_, i) => result.v[i * columns + columns - 1]);
}
export const median = values => { const a = [...values].sort((x, y) => x - y); return a.length ? (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2 : Infinity; };
export const angleDeg = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))) * 180 / Math.PI;
export function normalizePoints(points) {
  const center = [0, 1].map(i => points.reduce((s, p) => s + p[i], 0) / points.length);
  const mean = points.reduce((s, p) => s + Math.hypot(p[0] - center[0], p[1] - center[1]), 0) / points.length;
  if (!(mean > 1e-10)) throw Error('zero-image-spread');
  const scale = Math.SQRT2 / mean;
  return { T: [scale, 0, -scale * center[0], 0, scale, -scale * center[1], 0, 0, 1],
    points: points.map(p => [(p[0] - center[0]) * scale, (p[1] - center[1]) * scale]) };
}
