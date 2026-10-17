/** Original MIT. New eight-point implementation, not OpenCV five-point or a Basalt VO mode. */
import { createOrdinalFrameOwner, freeze } from '../ordinal-monocular-vo/contract.mjs';
import { svd, nullVector, normalizePoints, transpose, mul, mat3, vec3, det3, inverse3, norm, unit, dot, median, angleDeg } from './linalg.mjs';

export const POLICY = freeze({ protocol: 'ordinal-monocular-eight-point-policy/v2-thin-svd', maxAcceptedFrames: 16,
  minMatches: 24, minInliers: 24, minInlierRatio: .65, ransacIterations: 128, sampsonPx: 1.5,
  homographyPx: 2, planarSupportFraction: .85, rotationSupportFraction: .8, rotationMedianPx: 1,
  minGridCells: 6, minBoundingAreaFraction: .1, minTriangulatedRatio: .75, minParallaxDeg: 2,
  maxReprojectionPx: 2, maxRunnerUpFraction: .2, maxRotationDisagreementDeg: 15, maxArbitraryDepth: 1000 });
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], W = [0, -1, 0, 1, 0, 0, 0, 0, 1];
const diagonal = (a, b, c) => [a, 0, 0, 0, b, 0, 0, 0, c];
const expectedDegeneracy = error => ['degenerate-design', 'zero-image-spread', 'singular-matrix', 'zero-direction'].includes(error.message);
const project = (K, p) => { const q = vec3(K, p); return q[2] > 1e-12 ? [q[0] / q[2], q[1] / q[2]] : null; };
const distance = (a, b) => a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : Infinity;
function essentialRankTwo(E) {
  const { u, v, s } = svd(E, 3, 3);
  if (!(s[1] > 1e-10)) throw Error('degenerate-design');
  const a = (s[0] + s[1]) / 2;
  return mat3(mat3(u, diagonal(a, a, 0)), transpose(v, 3, 3));
}
function fitEssential(pairs, inverseK) {
  const rays = pairs.map(p => [vec3(inverseK, [...p.a, 1]), vec3(inverseK, [...p.b, 1])]);
  const a = normalizePoints(rays.map(p => p[0])), b = normalizePoints(rays.map(p => p[1]));
  const rows = a.points.map(([x, y], i) => {
    const [u, v] = b.points[i]; return [u*x, u*y, u, v*x, v*y, v, x, y, 1];
  });
  const F = nullVector(rows, 9), decomp = svd(F, 3, 3);
  const rank2 = mat3(mat3(decomp.u, diagonal(decomp.s[0], decomp.s[1], 0)), transpose(decomp.v, 3, 3));
  return essentialRankTwo(mat3(mat3(transpose(b.T, 3, 3), rank2), a.T));
}
function fitHomography(pairs) {
  const a = normalizePoints(pairs.map(p => p.a)), b = normalizePoints(pairs.map(p => p.b)), rows = [];
  for (let i = 0; i < pairs.length; i++) {
    const [x, y] = a.points[i], [u, v] = b.points[i];
    rows.push([-x, -y, -1, 0, 0, 0, u*x, u*y, u], [0, 0, 0, -x, -y, -1, v*x, v*y, v]);
  }
  return mat3(mat3(inverse3(b.T), nullVector(rows, 9)), a.T);
}
function essentialErrors(E, pairs, inverseK) {
  const F = mat3(mat3(transpose(inverseK, 3, 3), E), inverseK), Ft = transpose(F, 3, 3);
  return pairs.map(p => {
    const x = [...p.a, 1], y = [...p.b, 1], fx = vec3(F, x), fy = vec3(Ft, y);
    const den = fx[0]**2 + fx[1]**2 + fy[0]**2 + fy[1]**2;
    return den > 1e-24 ? Math.abs(dot(y, fx)) / Math.sqrt(den) : Infinity;
  });
}
function homographyErrors(H, pairs) {
  const inv = inverse3(H);
  const transfer = (m, point) => { const p = vec3(m, [...point, 1]); return Math.abs(p[2]) > 1e-12 ? [p[0]/p[2], p[1]/p[2]] : null; };
  return pairs.map(p => Math.max(distance(transfer(H, p.a), p.b), distance(transfer(inv, p.b), p.a)));
}
function sample(size, count, random) {
  const indices = Array.from({ length: size }, (_, i) => i);
  for (let i = 0; i < count; i++) {
    const j = i + random() % (size - i); [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices.slice(0, count);
}
function ransac(pairs, count, fit, errors, threshold, seed) {
  let state = seed >>> 0 || 1;
  const random = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return state >>> 0; };
  let best = null;
  for (let iteration = 0; iteration < POLICY.ransacIterations; iteration++) {
    try {
      const model = fit(sample(pairs.length, count, random).map(i => pairs[i])), residuals = errors(model);
      const indices = residuals.flatMap((r, i) => r <= threshold ? [i] : []), score = median(indices.map(i => residuals[i]));
      if (!best || indices.length > best.indices.length || indices.length === best.indices.length && score < best.score) best = { model, indices, score };
    } catch (error) { if (!expectedDegeneracy(error)) throw error; }
  }
  if (!best || best.indices.length < count) return null;
  try {
    const refined = fit(best.indices.map(i => pairs[i])), residuals = errors(refined), indices = residuals.flatMap((r, i) => r <= threshold ? [i] : []);
    // Refit can change support; return its actual full-cohort mask rather than retaining old counts.
    return indices.length >= count ? { model: refined, indices, score: median(indices.map(i => residuals[i])) } : null;
  } catch (error) { if (!expectedDegeneracy(error)) throw error; return null; }
}
function spread(points, model) {
  const cells = new Set(points.map(([x, y]) => Math.min(3, Math.floor(x/model.width*4)) + 4*Math.min(2, Math.floor(y/model.height*3))));
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return { cells: cells.size, area: (Math.max(...xs)-Math.min(...xs)) * (Math.max(...ys)-Math.min(...ys)) / (model.width*model.height) };
}
function rotationExplanation(pairs, K, inverseK) {
  const a = pairs.map(p => unit(vec3(inverseK, [...p.a, 1]))), b = pairs.map(p => unit(vec3(inverseK, [...p.b, 1])));
  let selected = pairs.map((_, i) => i), R = I, errors = [];
  for (let iteration = 0; iteration < 4; iteration++) {
    const covariance = Array(9).fill(0);
    for (const i of selected) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) covariance[r*3+c] += b[i][r]*a[i][c];
    const { u, v } = svd(covariance, 3, 3), vt = transpose(v, 3, 3);
    R = mat3(mat3(u, diagonal(1, 1, det3(mat3(u, vt)) < 0 ? -1 : 1)), vt);
    errors = pairs.map((p, i) => distance(project(K, vec3(R, a[i])), p.b));
    selected = errors.map((error, i) => ({ error, i })).sort((x, y) => x.error-y.error || x.i-y.i).slice(0, Math.max(8, Math.floor(pairs.length*.8))).map(x => x.i);
  }
  return { R, medianPx: median(errors), support: errors.filter(x => x <= 1.5).length / pairs.length };
}
function poses(E) {
  const { u, v } = svd(E, 3, 3);
  for (const m of [u, v]) if (det3(m) < 0) for (let r = 0; r < 3; r++) m[r*3+2] *= -1;
  const vt = transpose(v, 3, 3), t = unit([u[2], u[5], u[8]]);
  return [W, transpose(W, 3, 3)].flatMap(w => [1, -1].map(sign => ({ R: mat3(mat3(u, w), vt), t: t.map(x => x*sign) })));
}
function triangulate(pair, pose, K, inverseK) {
  const a = vec3(inverseK, [...pair.a, 1]), b = vec3(inverseK, [...pair.b, 1]), { R, t } = pose;
  const rows = [[-1, 0, a[0], 0], [0, -1, a[1], 0],
    [0,1,2].map(i => b[0]*R[6+i]-R[i]).concat(b[0]*t[2]-t[0]),
    [0,1,2].map(i => b[1]*R[6+i]-R[3+i]).concat(b[1]*t[2]-t[1])];
  const { v } = svd(rows.flat(), 4, 4), h = [v[3], v[7], v[11], v[15]];
  if (Math.abs(h[3]) < 1e-12) return null;
  const point = h.slice(0, 3).map(x => x/h[3]), q = vec3(R, point).map((x, i) => x+t[i]);
  if (![...point, ...q].every(Number.isFinite) || point[2] <= .01 || q[2] <= .01 || norm(point) > POLICY.maxArbitraryDepth) return null;
  const reprojection = Math.max(distance(project(K, point), pair.a), distance(project(K, q), pair.b));
  if (reprojection > POLICY.maxReprojectionPx) return null;
  const center = vec3(transpose(R, 3, 3), t).map(x => -x);
  const parallaxDeg = angleDeg(point, point.map((x, i) => x-center[i]));
  return { id: pair.id, anchorPoint: pair.a, currentPoint: pair.b, positionInAnchorCamera: point, reprojectionPx: reprojection, parallaxDeg };
}

/** Pure geometry entry for independent controls/reference comparison. It is not an ownership gate. */
export function solveTwoView(pairs, model, seed = 1) {
  if (!Array.isArray(pairs) || pairs.length < POLICY.minMatches || pairs.length > 80) return { accepted: false, reason: 'insufficient-common-features', checks: { matches: Array.isArray(pairs) ? pairs.length : 0 } };
  const checks = { matches: pairs.length }, reject = reason => ({ accepted: false, reason, checks });
  for (const key of ['a', 'b']) {
    const s = spread(pairs.map(p => p[key]), model);
    checks[key+'GridCells'] = s.cells; checks[key+'BoundingAreaFraction'] = s.area;
    if (s.cells < POLICY.minGridCells || s.area < POLICY.minBoundingAreaFraction) return reject('insufficient-image-spread');
  }
  const K = model.K, inverseK = inverse3(K), rotation = rotationExplanation(pairs, K, inverseK);
  checks.rotationSupport = rotation.support; checks.rotationMedianPx = rotation.medianPx;
  if (rotation.support >= POLICY.rotationSupportFraction && rotation.medianPx <= POLICY.rotationMedianPx) return reject('rotation-explains-motion');
  const homography = ransac(pairs, 4, fitHomography, H => homographyErrors(H, pairs), POLICY.homographyPx, seed ^ 0x7f4a7c15);
  checks.homographyInliers = homography?.indices.length ?? 0;
  if (!homography) return reject('homography-model-unavailable');
  if (checks.homographyInliers / pairs.length >= POLICY.planarSupportFraction) return reject('homography-dominant');
  const essential = ransac(pairs, 8, p => fitEssential(p, inverseK), E => essentialErrors(E, pairs, inverseK), POLICY.sampsonPx, seed ^ 0x6d2b79f5);
  checks.essentialInliers = essential?.indices.length ?? 0;
  if (!essential || checks.essentialInliers < POLICY.minInliers || checks.essentialInliers/pairs.length < POLICY.minInlierRatio) return reject('essential-support-insufficient');
  const inliers = essential.indices.map(i => pairs[i]);
  // Outliers must not dilute a planar explanation of the actual essential support.
  const homographySupport = new Set(homography.indices);
  checks.homographyEssentialInlierSupport = essential.indices.filter(i => homographySupport.has(i)).length;
  if (checks.homographyEssentialInlierSupport / inliers.length >= POLICY.planarSupportFraction) return reject('homography-dominant-inlier-support');
  checks.inlierSpread = ['a', 'b'].map(key => spread(inliers.map(p => p[key]), model));
  if (checks.inlierSpread.some(s => s.cells < POLICY.minGridCells || s.area < POLICY.minBoundingAreaFraction)) return reject('insufficient-inlier-spread');
  const hypotheses = poses(essential.model).map((pose, index) => ({ ...pose, index,
    points: inliers.map(p => triangulate(p, pose, K, inverseK)).filter(p => p !== null) })).sort((a, b) => b.points.length-a.points.length || a.index-b.index);
  const best = hypotheses[0]; checks.poseSupportCounts = hypotheses.map(h => ({ hypothesis: h.index, count: h.points.length })); checks.triangulated = best.points.length;
  if (best.points.length < POLICY.minInliers || best.points.length/inliers.length < POLICY.minTriangulatedRatio ||
      hypotheses[1].points.length > best.points.length*POLICY.maxRunnerUpFraction) return reject('cheirality-or-pose-ambiguity');
  checks.triangulatedSpread = ['anchorPoint', 'currentPoint'].map(key => spread(best.points.map(p => p[key]), model));
  if (checks.triangulatedSpread.some(s => s.cells < POLICY.minGridCells || s.area < POLICY.minBoundingAreaFraction)) return reject('insufficient-triangulated-spread');
  checks.medianParallaxDeg = median(best.points.map(p => p.parallaxDeg));
  if (checks.medianParallaxDeg < POLICY.minParallaxDeg) return reject('insufficient-parallax');
  const relative = mat3(transpose(rotation.R, 3, 3), best.R);
  checks.rotationDisagreementDeg = Math.acos(Math.max(-1, Math.min(1, (relative[0]+relative[4]+relative[8]-1)/2))) * 180/Math.PI;
  if (checks.rotationDisagreementDeg > POLICY.maxRotationDisagreementDeg || Math.abs(det3(best.R)-1) > 1e-4) return reject('rotation-disagreement');
  const Rt = transpose(best.R, 3, 3), center = vec3(Rt, best.t).map(x => -x);
  return { accepted: true, reason: 'conditional-camera-two-view-bootstrap', checks, essential: essential.model,
    currentFromAnchor: { R: best.R, t: best.t }, worldFromCurrentCamera: [Rt[0],Rt[1],Rt[2],center[0],Rt[3],Rt[4],Rt[5],center[1],Rt[6],Rt[7],Rt[8],center[2],0,0,0,1],
    points: best.points };
}

/** One bounded bootstrap proposal per fresh owner; no tracking engine, floor plane or automatic restart. */
export function createOrdinalMonocularInitializer(options) {
  const owner = createOrdinalFrameOwner(options); let anchor = null, phase = 'waiting', accepted = 0, calls = 0, failure = null;
  const base = () => ({ protocol: 'walkthu-ordinal-monocular-bootstrap/v2', phase, receivedCalls: calls, acceptedRequests: accepted,
    consumed: owner.snapshot(), proposal: null, visualMapReady: false, captureClock: null, nativeFrameId: null,
    metricPose: null, positionM: null, physicalUp: null, walkingHeadingRad: null, calibrationQualified: false,
    translationScaleQualified: false, nativeQualified: false, hardwareQualified: false });
  return Object.freeze({
    modelKey: owner.modelKey,
    accept(raw) {
      if (calls === 1000000) { phase = 'failed'; failure = 'call-counter-bound'; owner.close(failure); return freeze({ ...base(), reason: failure }); }
      calls++;
      if (phase === 'completed' || phase === 'retired' || phase === 'failed') return freeze({ ...base(), reason: failure ?? 'initializer-not-active' });
      try {
        if (accepted >= POLICY.maxAcceptedFrames) { phase = 'retired'; failure = 'bootstrap-frame-budget'; owner.close(failure); return freeze({ ...base(), reason: failure }); }
        const current = owner.accept(raw); accepted++;
        if (anchor === null) {
          if (current.features.length < POLICY.minMatches) return freeze({ ...base(), reason: 'waiting-for-initial-features' });
          anchor = current; return freeze({ ...base(), reason: 'anchor-owned-no-pose' });
        }
        const byId = new Map(current.features.map(p => [p.id, p.point]));
        const pairs = anchor.features.filter(p => byId.has(p.id)).map(p => ({ id: p.id, a: p.point, b: byId.get(p.id) }));
        const result = solveTwoView(pairs, owner.model, current.readOrdinal+1);
        if (!result.accepted) return freeze({ ...base(), reason: result.reason, checks: result.checks });
        phase = 'completed'; owner.close('bootstrap-proposal-produced');
        return freeze({ ...base(), reason: result.reason, checks: result.checks, proposal: {
          kind: 'arbitrary-scale-camera-two-view-seed/v1', axes: owner.model.axes, scale: 'unit-baseline-gauge-not-metres',
          modelKey: owner.modelKey, anchor, current, ...result, requiresActualVOSeedConsumption: true,
          geometricEvidenceOnly: true, metricScale: null, planeRegistration: null } });
      } catch (error) {
        phase = 'failed'; failure = error instanceof Error ? error.message : 'initializer-failure'; owner.close(failure);
        return freeze({ ...base(), reason: failure });
      }
    },
    close() { phase = 'retired'; failure = 'explicit-close'; owner.close(failure); },
    snapshot() { return freeze({ ...base(), reason: failure }); },
  });
}
