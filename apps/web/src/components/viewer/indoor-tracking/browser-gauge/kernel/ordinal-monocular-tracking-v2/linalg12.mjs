/** Original MIT adapter; the unchanged selected JSfeat retains its own MIT notice. */
import cv from '../../../../../../../../../experiments/ordinal-monocular-vo/vendor/jsfeat-linalg.cjs';
import {validateThinSVD} from '../ordinal-monocular-vo-v2/linalg.mjs';
export { transpose, mul, mat3, vec3, det3, inverse3, norm, dot, unit, median, angleDeg, normalizePoints } from '../ordinal-monocular-vo/linalg.mjs';

/** New bounded12-column adapter; frozen bootstrap's9-column adapter is untouched. */
export function svd12(values, rows, cols) {
  if (!Number.isSafeInteger(rows) || !Number.isSafeInteger(cols) || rows < 3 || rows > 160 || cols < 3 || cols > 12 ||
      values.length !== rows*cols || values.some(v => !Number.isFinite(v))) throw Error('pnp-svd-input-bound');
  const A = new cv.matrix_t(cols, rows, cv.F64_t | cv.C1_t), S = new cv.matrix_t(1, cols, cv.F64_t | cv.C1_t);
  const U = new cv.matrix_t(rows, rows, cv.F64_t | cv.C1_t), V = new cv.matrix_t(cols, cols, cv.F64_t | cv.C1_t);
  A.data.set(values); cv.linalg.svd_decompose(A, S, U, V, 0);
  const active=Math.min(rows,cols),u=Array.from({length:rows*active},(_,i)=>U.data[Math.floor(i/active)*rows+i%active]);
  const v=Array.from(V.data).slice(0,cols*cols),s=Array.from(S.data).slice(0,cols);
  return validateThinSVD(values,rows,cols,{u,v,s});
}

/** Actual symmetric solve via SVD, with no unavailable native solver fallback. */
export function solve6(H, g) {
  const {u,v,s}=svd12(H,6,6);
  if (!(s[0]>0) || s[5]/s[0]<1e-12) throw Error('pnp-singular-step');
  return Array.from({length:6},(_,i) => s.reduce((sum,value,k) => {
    let projected=0; for(let j=0;j<6;j++) projected+=u[j*6+k]*g[j];
    return sum+v[i*6+k]*projected/value;
  },0));
}
