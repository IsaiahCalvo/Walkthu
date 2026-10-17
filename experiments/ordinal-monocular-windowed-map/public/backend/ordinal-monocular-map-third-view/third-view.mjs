/** MIT. Later-view geometry only: no tracker, source, pose or map authority. */
import { array, finite, freeze, integer, owned } from '../ordinal-monocular-vo/contract.mjs';
import { CANDIDATE_POLICY, triangulatePendingLandmarks } from '../ordinal-monocular-map-extension/candidates.mjs';

export const THIRD_VIEW_POLICY = freeze({
  protocol: 'walkthu-pending-landmark-third-view/v1',
  candidateProtocol: CANDIDATE_POLICY.protocol,
  maxCandidates: CANDIDATE_POLICY.maxPairs,
  maximumReprojectionPx: CANDIDATE_POLICY.maximumReprojectionPx,
  minimumDepthGauge: CANDIDATE_POLICY.minimumDepthGauge,
  maximumGaugeNorm: CANDIDATE_POLICY.maximumGaugeNorm,
  rotationTolerance: CANDIDATE_POLICY.rotationTolerance,
  maximumReadOrdinal: 1000000,
  usableForPose: false, mapInsertionAuthorized: false,
});
const batches = new WeakMap();
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const mul = (R, x) => [0, 1, 2].map(i => dot(R.slice(3*i, 3*i+3), x));
const determinant = R => R[0]*(R[4]*R[8]-R[5]*R[7]) - R[1]*(R[3]*R[8]-R[5]*R[6]) + R[2]*(R[3]*R[7]-R[4]*R[6]);
const key = value => JSON.stringify(value); // Signed zero is the same geometric coordinate.
function text(value, maximum = 256) {
  if (typeof value !== 'string' || value.length < 1 || value.length > maximum || !value.trim()) throw Error('third-view-text-bound');
  return value;
}
function scope(value) {
  const s = owned(value, ['epoch', 'ownerEpoch', 'worldEpoch', 'imageFrameId', 'pixelTransformId', 'processingImplementationSha256', 'modelKey']);
  const result = {};
  for (const name of ['epoch', 'ownerEpoch', 'worldEpoch', 'imageFrameId', 'pixelTransformId']) result[name] = text(s[name]);
  if (typeof s.processingImplementationSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(s.processingImplementationSha256)) throw Error('third-view-processing-identity');
  result.processingImplementationSha256 = s.processingImplementationSha256;
  result.modelKey = text(s.modelKey, 4096);
  return result;
}
function model(value) {
  const m = owned(value, ['width', 'height', 'K']);
  const width = integer(m.width, 64, 640), height = integer(m.height, 64, 480), K = array(m.K, 9).map(finite);
  if (width*height > 307200 || K[0] <= 0 || K[4] <= 0 || K[0] > 100000 || K[4] > 100000 ||
      K[1] !== 0 || K[3] !== 0 || K[6] !== 0 || K[7] !== 0 || K[8] !== 1 ||
      K[2] < 0 || K[2] >= width || K[5] < 0 || K[5] >= height) throw Error('third-view-camera-bound');
  return { width, height, K };
}
function pose(value) {
  const p = owned(value, ['R', 't']), R = array(p.R, 9).map(finite), t = array(p.t, 3).map(finite);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    if (Math.abs(dot(R.slice(3*i, 3*i+3), R.slice(3*j, 3*j+3)) - Number(i === j)) > THIRD_VIEW_POLICY.rotationTolerance) throw Error('third-view-non-SO3-pose');
  }
  if (Math.abs(determinant(R)-1) > THIRD_VIEW_POLICY.rotationTolerance || Math.hypot(...t) > THIRD_VIEW_POLICY.maximumGaugeNorm) throw Error('third-view-pose-bound');
  return { R, t };
}
function point(value, camera) {
  const p = array(value, 2).map(finite);
  if (p[0] < 0 || p[0] >= camera.width || p[1] < 0 || p[1] >= camera.height) throw Error('third-view-pixel-bound');
  return p;
}

/** Calls the pinned root birth geometry, never accepts caller-seeded positions.
 * Scope is a declaration to bind consistently, not a hardware/source certificate.
 * The consuming tracker must independently admit both poses and owned frames.
 */
export function prepareThirdViewCandidates(value) {
  const b = owned(value, ['scope', 'pastReadOrdinal', 'birthReadOrdinal', 'pairs', 'model', 'pastPose', 'birthPose']);
  const s = scope(b.scope), m = model(b.model);
  const pastReadOrdinal = integer(b.pastReadOrdinal, 0, THIRD_VIEW_POLICY.maximumReadOrdinal);
  const birthReadOrdinal = integer(b.birthReadOrdinal, 0, THIRD_VIEW_POLICY.maximumReadOrdinal);
  if (pastReadOrdinal >= birthReadOrdinal) throw Error('third-view-birth-chronology');
  const geometry = triangulatePendingLandmarks(b.pairs, m, b.pastPose, b.birthPose);
  if (geometry.protocol !== THIRD_VIEW_POLICY.candidateProtocol || geometry.usableForPose !== false) throw Error('third-view-root-candidate-contract');
  const positions = new Set();
  for (const candidate of geometry.candidates) {
    const k = key(candidate.positionInMapGauge);
    if (positions.has(k)) throw Error('duplicate-pending-world-point');
    positions.add(k);
  }
  // A serialised/structuredClone ticket is not the original local geometry result.
  const ticket = Object.freeze({ protocol: 'walkthu-pending-third-view-local-ticket/v1' });
  batches.set(ticket, { scopeKey: key(s), modelKey: key(m), geometry, s, m, pastReadOrdinal, birthReadOrdinal });
  return freeze({ protocol: THIRD_VIEW_POLICY.protocol, ticket, scope: s,
    pastReadOrdinal, birthReadOrdinal, model: m, geometry, candidates: geometry.candidates,
    units: 'existing-map-gauge-not-metres', usableForPose: false, mapInsertionAuthorized: false });
}

/** Check pose MUST have been admitted without any point in this pending batch.
 * A compatible result never authorizes that pose, a source or map insertion.
 * Missing observations/model/pose are explicit unknown; malformed/conflicting
 * declared context fails the entire call. Repeated pure checks do not consume
 * a ticket or prove new independent support; the tracker owns lifecycle.
 */
export function checkThirdViewCandidates(ticket, value) {
  const b = batches.get(ticket);
  if (!b) throw Error('third-view-unissued-or-foreign-ticket');
  const c = owned(value, ['scope', 'readOrdinal', 'model', 'worldToCamera', 'observations']);
  const s = scope(c.scope), readOrdinal = integer(c.readOrdinal, 0, THIRD_VIEW_POLICY.maximumReadOrdinal);
  if (key(s) !== b.scopeKey) throw Error('third-view-owner-world-frame-model-conflict');
  if (readOrdinal <= b.birthReadOrdinal) throw Error('third-view-check-not-later-than-birth');
  const m = c.model === null ? null : model(c.model);
  if (m !== null && key(m) !== b.modelKey) throw Error('third-view-numerical-model-conflict');
  const p = c.worldToCamera === null ? null : pose(c.worldToCamera);
  const observations = new Map(), pixels = new Set();
  if (c.observations !== null) {
    for (const value of array(c.observations, 0, THIRD_VIEW_POLICY.maxCandidates)) {
      const o = owned(value, ['id', 'point']), id = integer(o.id, 0, 2147483647), pixel = point(o.point, b.m), pixelKey = key(pixel);
      if (observations.has(id) || pixels.has(pixelKey)) throw Error('duplicate-third-view-id-or-pixel');
      observations.set(id, pixel); pixels.add(pixelKey);
    }
  }
  const rows = [], compatible = [], rejected = {}, unknown = {};
  const pendingIds = new Set(b.geometry.candidates.map(v => v.id));
  const add = (id, status, reason, extra = {}) => {
    const candidate = b.geometry.candidates.find(value => value.id === id);
    rows.push({ id, state: status === 'compatible' ? 'future-view-supported-candidate' : status, status, reason,
      positionInMapGauge: [...candidate.positionInMapGauge], birthGeometry: candidate,
      birth: { pastReadOrdinal: b.pastReadOrdinal, birthReadOrdinal: b.birthReadOrdinal, featureId: id },
      checkReadOrdinal: readOrdinal, observation: observations.has(id) ? [...observations.get(id)] : null,
      usableForPose: false, mapInsertionAuthorized: false, ...extra });
    const counts = status === 'unknown' ? unknown : status === 'rejected' ? rejected : null;
    if (counts) counts[reason] = (counts[reason] ?? 0)+1;
  };
  for (const candidate of b.geometry.candidates) {
    if (m === null || p === null || c.observations === null) {
      add(candidate.id, 'unknown', m === null ? 'check-model-unavailable' : p === null ? 'check-pose-unavailable' : 'check-observations-unavailable'); continue;
    }
    const observed = observations.get(candidate.id);
    if (!observed) { add(candidate.id, 'unknown', 'feature-not-observed'); continue; }
    const q = mul(p.R, candidate.positionInMapGauge).map((x, i) => x+p.t[i]);
    if (q.some(x => !Number.isFinite(x))) { add(candidate.id, 'unknown', 'nonfinite-projection-arithmetic'); continue; }
    if (q[2] <= THIRD_VIEW_POLICY.minimumDepthGauge) { add(candidate.id, 'rejected', 'nonpositive-or-near-depth'); continue; }
    if (Math.hypot(...q) > THIRD_VIEW_POLICY.maximumGaugeNorm) { add(candidate.id, 'rejected', 'camera-gauge-bound'); continue; }
    const projected = [m.K[0]*q[0]/q[2]+m.K[2], m.K[4]*q[1]/q[2]+m.K[5]];
    if (projected.some(x => !Number.isFinite(x))) { add(candidate.id, 'unknown', 'nonfinite-projection-arithmetic'); continue; }
    if (projected[0] < 0 || projected[0] >= m.width || projected[1] < 0 || projected[1] >= m.height) { add(candidate.id, 'rejected', 'projection-outside-image'); continue; }
    const reprojectionPx = Math.hypot(projected[0]-observed[0], projected[1]-observed[1]);
    if (!Number.isFinite(reprojectionPx)) { add(candidate.id, 'unknown', 'nonfinite-projection-arithmetic'); continue; }
    if (reprojectionPx > THIRD_VIEW_POLICY.maximumReprojectionPx) { add(candidate.id, 'rejected', 'third-view-reprojection'); continue; }
    add(candidate.id, 'compatible', 'later-view-reprojection-compatible', { reprojectionPx });
    compatible.push({ id: candidate.id, positionInMapGauge: [...candidate.positionInMapGauge],
      observation: [...observed], reprojectionPx, birthReadOrdinal: b.birthReadOrdinal, checkReadOrdinal: readOrdinal,
      state: 'future-view-supported-candidate', usableForPose: false, mapInsertionAuthorized: false });
  }
  return freeze({ protocol: THIRD_VIEW_POLICY.protocol, scope: s,
    pastReadOrdinal: b.pastReadOrdinal, birthReadOrdinal: b.birthReadOrdinal, checkReadOrdinal: readOrdinal,
    birthInputPairs: b.geometry.inputPairs, birthRejected: { ...b.geometry.rejected },
    pendingCandidateCount: b.geometry.candidates.length, suppliedObservations: observations.size,
    unusedObservations: [...observations.keys()].filter(id => !pendingIds.has(id)).length,
    candidates: rows, compatible, rejected, unknown, rows,
    units: 'existing-map-gauge-not-metres', sourceQualified: false, calibrationQualified: false,
    usableForPose: false, mapInsertionAuthorized: false, checkPoseIndependenceQualified: false,
    physicalUp: null, walkingHeadingRad: null });
}
