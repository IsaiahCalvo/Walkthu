/** MIT. Pure two-known-pose geometry; never source, pose or map authority. */
import { array, finite, freeze, integer, owned } from '../ordinal-monocular-vo/contract.mjs';

export const CANDIDATE_POLICY = freeze({
  protocol: 'walkthu-pending-landmark-geometry/v1', maxPairs: 80,
  minimumBaselineGauge: .01, minimumParallaxDegrees: 1,
  minimumDepthGauge: .01, maximumGaugeNorm: 1000,
  maximumReprojectionPx: 1, rotationTolerance: 1e-6,
  usableForPose: false, requiredIndependentFutureViews: 1,
});
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const sub = (a, b) => a.map((x, i) => x - b[i]);
const norm = a => Math.hypot(...a);
const multiply = (R, x) => [0, 1, 2].map(i => dot(R.slice(i * 3, i * 3 + 3), x));
const transpose = R => [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];
const determinant = R => R[0]*(R[4]*R[8]-R[5]*R[7]) - R[1]*(R[3]*R[8]-R[5]*R[6]) + R[2]*(R[3]*R[7]-R[4]*R[6]);

function pose(value) {
  const p = owned(value, ['R', 't']);
  const R = array(p.R, 9).map(finite), t = array(p.t, 3).map(finite);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    if (Math.abs(dot(R.slice(i*3, i*3+3), R.slice(j*3, j*3+3)) - Number(i === j)) > CANDIDATE_POLICY.rotationTolerance) throw Error('non-SO3-known-pose');
  }
  if (Math.abs(determinant(R) - 1) > CANDIDATE_POLICY.rotationTolerance || norm(t) > CANDIDATE_POLICY.maximumGaugeNorm) throw Error('known-pose-bound');
  const Rt = transpose(R);
  return { R, t, Rt, center: multiply(Rt, t).map(x => -x) };
}

function camera(value) {
  const m = owned(value, ['width', 'height', 'K']);
  const width = integer(m.width, 64, 640), height = integer(m.height, 64, 480);
  const K = array(m.K, 9).map(finite);
  if (width * height > 307200 || K[0] <= 0 || K[4] <= 0 || K[0] > 100000 || K[4] > 100000 ||
      K[1] !== 0 || K[3] !== 0 || K[6] !== 0 || K[7] !== 0 || K[8] !== 1 ||
      K[2] < 0 || K[2] >= width || K[5] < 0 || K[5] >= height) throw Error('candidate-camera-bound');
  return { width, height, K };
}
function bearing(point, m, p) {
  const x = [(point[0]-m.K[2])/m.K[0], (point[1]-m.K[5])/m.K[4], 1];
  const ray = multiply(p.Rt, x), length = norm(ray);
  if (ray.some(x => !Number.isFinite(x)) || !Number.isFinite(length) || length === 0) throw Error('nonfinite-bearing-arithmetic');
  return ray.map(v => v/length);
}
function project(point, m, p) {
  const q = multiply(p.R, point).map((x, i) => x + p.t[i]);
  if (q.some(x => !Number.isFinite(x)) || q[2] <= CANDIDATE_POLICY.minimumDepthGauge || norm(q) > CANDIDATE_POLICY.maximumGaugeNorm) return null;
  return [m.K[0]*q[0]/q[2]+m.K[2], m.K[4]*q[1]/q[2]+m.K[5]];
}

/** Both poses must already be independently accepted by the consuming tracker.
 * Returned points stay pending until another independently accepted future pose
 * verifies them. They cannot help authorize the pose at their birth or check.
 * No verified flag or seed setter is accepted, and no physical units are inferred.
 */
export function triangulatePendingLandmarks(input, model, pastPose, currentPose) {
  const m = camera(model), past = pose(pastPose), current = pose(currentPose);
  const ids = new Set(), pastPixels = new Set(), currentPixels = new Set();
  const pairs = array(input, 0, CANDIDATE_POLICY.maxPairs).map(value => {
    const p = owned(value, ['id', 'past', 'current']), id = integer(p.id, 0, 2147483647);
    if (ids.has(id)) throw Error('duplicate-candidate-id');
    ids.add(id);
    const point = value => {
      const result = array(value, 2).map(finite);
      if (result[0] < 0 || result[0] >= m.width || result[1] < 0 || result[1] >= m.height) throw Error('candidate-pixel-bound');
      return result;
    };
    const before = point(p.past), after = point(p.current);
    const beforeKey = JSON.stringify(before), afterKey = JSON.stringify(after);
    if (pastPixels.has(beforeKey) || currentPixels.has(afterKey)) throw Error('duplicate-candidate-pixel');
    pastPixels.add(beforeKey); currentPixels.add(afterKey);
    return { id, past: before, current: after };
  });
  const candidates = [], rejected = {};
  const reject = reason => { rejected[reason] = (rejected[reason] ?? 0) + 1; };
  const baseline = norm(sub(current.center, past.center));
  for (const pair of pairs) {
    if (baseline < CANDIDATE_POLICY.minimumBaselineGauge) { reject('insufficient-baseline'); continue; }
    const a = bearing(pair.past, m, past), b = bearing(pair.current, m, current);
    const cosine = Math.max(-1, Math.min(1, dot(a, b)));
    const parallaxDegrees = Math.acos(cosine)*180/Math.PI;
    if (parallaxDegrees < CANDIDATE_POLICY.minimumParallaxDegrees || parallaxDegrees >= 179) { reject('insufficient-forward-parallax'); continue; }
    const denominator = 1-cosine*cosine;
    const w = sub(past.center, current.center), aw = dot(a, w), bw = dot(b, w);
    const s = (cosine*bw-aw)/denominator, t = (bw-cosine*aw)/denominator;
    if (![s, t].every(Number.isFinite) || s <= 0 || t <= 0) { reject('behind-camera'); continue; }
    const X = a.map((x, i) => (past.center[i]+s*x+current.center[i]+t*b[i])/2);
    if (X.some(x => !Number.isFinite(x)) || norm(X) > CANDIDATE_POLICY.maximumGaugeNorm) { reject('point-gauge-bound'); continue; }
    const before = project(X, m, past), after = project(X, m, current);
    if (!before || !after) { reject('depth-or-camera-bound'); continue; }
    const reprojectionPx = Math.max(norm(sub(before, pair.past)), norm(sub(after, pair.current)));
    if (reprojectionPx > CANDIDATE_POLICY.maximumReprojectionPx) { reject('reprojection'); continue; }
    candidates.push({ id: pair.id, positionInMapGauge: X, parallaxDegrees, reprojectionPx,
      observations: { past: pair.past, current: pair.current }, state: 'pending-independent-future-view', usableForPose: false });
  }
  return freeze({ protocol: CANDIDATE_POLICY.protocol, inputPairs: pairs.length,
    candidates, rejected, baselineGauge: baseline, units: 'existing-map-gauge-not-metres',
    sourceQualified: false, calibrationQualified: false, usableForPose: false,
    physicalUp: null, walkingHeadingRad: null });
}
