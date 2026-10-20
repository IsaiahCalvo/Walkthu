/** MIT. Same-realm ownership of conditional camera poses and explicit page fixes. */
import { ownStreamingResourcePolicy } from '../ordinal-monocular-streaming-bootstrap/resource-policy.mjs';
import { createStreamingCameraTracker, createStreamingCameraMissRetryTracker } from '../ordinal-monocular-streaming-tracking/tracker.mjs';
import { registerThreeFixPlan, projectThreeFixPlan } from '../ordinal-three-fix-plan-registration/registration.mjs';

const freeze = value => {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
};
function text(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 256 || /[\u0000-\u001f\u007f]/u.test(value)) throw Error('bounded-text-required');
  return value;
}
function data(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Object.getOwnPropertySymbols(value).length) throw Error('data-object-required');
  const fields = Object.getOwnPropertyDescriptors(value);
  if (Object.keys(fields).length !== keys.length || keys.some(key => !fields[key] || !('value' in fields[key]))) throw Error('exact-data-fields');
  return Object.fromEntries(keys.map(key => [key, fields[key].value]));
}
function copyPage(value) {
  const p = data(value, ['documentId', 'assetId', 'pageIndex', 'width', 'height', 'xPct', 'yPct']);
  text(p.documentId); text(p.assetId);
  if (!Number.isSafeInteger(p.pageIndex) || p.pageIndex < 0) throw Error('page-index');
  for (const key of ['width', 'height']) if (typeof p[key] !== 'number' || !Number.isFinite(p[key]) || p[key] <= 0 || p[key] > 1e9) throw Error('page-dimension');
  for (const key of ['xPct', 'yPct']) if (typeof p[key] !== 'number' || !Number.isFinite(p[key]) || p[key] < 0 || p[key] > 1) throw Error('page-point');
  return p;
}
const pageKey = p => JSON.stringify([p.documentId, p.assetId, p.pageIndex, p.width, p.height]);

/** No setter accepts a position, pose, world, registration, or verified-state flag.
 * A confirmation must reference the exact latest event issued by this owner.
 * The UI still owns consent and matching this software event to a genuine tap.
 */
function createSession(options, resourcePolicy, retryEnabled) {
  const resources = ownStreamingResourcePolicy(resourcePolicy);
  const tracker = retryEnabled ? createStreamingCameraMissRetryTracker(options, resources) : createStreamingCameraTracker(options, resources);
  let closed = false, busy = false, level = null, levelRevision = 0;
  let latest = null, anchors = [], registration = null, page = null, reason = 'physical-level-unconfirmed';
  const usedFixIds = new Set();
  const clear = why => { latest = null; anchors = []; registration = null; page = null; reason = why; };
  const state = () => freeze({ protocol: 'walkthu-owned-camera-plan-session/v1', closed,
    level: level === null ? null : { id: level, basis: 'explicit-user-physical-level', revision: levelRevision },
    anchorCount: anchors.length, registrationStatus: registration ? 'conditional-registration' : 'unknown', reason,
    physicalUp: null, floorSensorQualified: false, metricScale: null, walkingHeadingRad: null,
    sourceQualified: false, calibrationQualified: false, hardwareQualified: false, point: null });
  const fail = why => freeze({ ...state(), actionStatus: 'unknown', actionReason: why });
  return Object.freeze({
    model: tracker.model, modelKey: tracker.modelKey,
    setPhysicalLevel(value) {
      if (closed || busy) return fail('session-unavailable');
      let next;
      try { next = value === null ? null : text(value); } catch { return fail('invalid-physical-level'); }
      if (next !== level) { level = next; levelRevision++; clear(next === null ? 'physical-level-unconfirmed' : 'physical-level-changed'); }
      return state();
    },
    accept(raw) {
      if (closed || busy) {
        if (busy) { closed = true; tracker.close(); clear('session-reentrant-input'); }
        return freeze({ ...state(), tracking: null, confirmation: null, projection: null });
      }
      busy = true;
      latest = null;
      try {
        const tracking = tracker.accept(raw);
        if (closed) return freeze({ ...state(), tracking: null, confirmation: null, projection: null });
        if (!tracking.pose) {
          if (['failed', 'lost', 'retired'].includes(tracking.phase)) clear(`tracking-${tracking.phase}`);
          return freeze({ ...state(), tracking, confirmation: null, projection: null });
        }
        const source = tracking.sourceCurrent, seed = tracking.seed;
        const worldKey = JSON.stringify([source.epoch, source.ownerEpoch, source.imageFrameId,
          source.pixelTransformId, source.processingImplementationSha256, source.modelKey,
          seed.anchorReadOrdinal, seed.currentReadOrdinal, seed.currentRequestId]);
        const matrix = tracking.pose.worldFromCurrentCamera;
        const position = [matrix[3], matrix[7], matrix[11]];
        const confirmation = level === null ? null : Object.freeze({ protocol: 'walkthu-current-camera-fix-ticket/v1' });
        latest = { confirmation, worldKey, sequence: source.requestSequence, position,
          source, levelRevision, poseRequestId: tracking.pose.effectiveRequestId };
        let projection = null;
        if (registration && level !== null) projection = projectThreeFixPlan(registration.registration,
          { worldKey, sequence: source.requestSequence, position });
        return freeze({ ...state(), tracking, confirmation, projection });
      } catch {
        // Unreadable source errors must withdraw state without inspecting the error.
        closed = true; clear('session-source-or-tracker-exception');
        try { tracker.close(); } catch { /* State is already withdrawn. */ }
        return freeze({ ...state(), tracking: null, confirmation: null, projection: null });
      } finally { busy = false; }
    },
    confirmHere(value) {
      if (closed || busy || level === null) return fail('current-physical-pose-unavailable');
      let input, point;
      try { input = data(value, ['confirmation', 'fixEventId', 'page']); text(input.fixEventId); point = copyPage(input.page); }
      catch { return fail('invalid-fix-event'); }
      if (!latest || input.confirmation === null || input.confirmation !== latest.confirmation || latest.levelRevision !== levelRevision) return fail('stale-or-foreign-fix-ticket');
      if (usedFixIds.has(input.fixEventId)) return fail('duplicate-fix-event');
      if (usedFixIds.size >= resources.maxSuccessfulFixEvents) return fail('fix-event-capacity-exhausted');
      if (anchors.length >= 3) return fail('three-fix-budget-exhausted-reset-required');
      if (page !== null && pageKey(point) !== pageKey(page)) return fail('same-physical-page-required-not-adjacency');
      if (anchors.length && (anchors.at(-1).worldKey !== latest.worldKey || anchors.at(-1).sequence >= latest.sequence)) return fail('new-current-pose-required');
      const anchor = freeze({ fixEventId: input.fixEventId, worldKey: latest.worldKey,
        sequence: latest.sequence, position: [...latest.position], page: point });
      usedFixIds.add(input.fixEventId); anchors.push(anchor); page = point; latest.confirmation = null;
      reason = 'awaiting-three-current-pose-confirmations';
      if (anchors.length === 3) {
        const result = registerThreeFixPlan({ worldKey: latest.worldKey, anchors });
        registration = result.status === 'conditional-registration' ? result : null;
        reason = registration ? 'conditional-empirical-plane-registration' : result.reason;
      }
      return freeze({ ...state(), actionStatus: registration ? 'conditional-registration' : 'fix-captured',
        fixedSource: anchor.sequence === latest.sequence ? latest.source : null,
        fixedPoseRequestId: latest.poseRequestId, fixEventId: input.fixEventId,
        sourceAuthority: 'internally-captured-current-camera-result-not-hardware-attestation' });
    },
    resetRegistration() {
      if (closed || busy) return fail('session-unavailable');
      clear('explicit-registration-reset');
      return state();
    },
    close() { closed = true; tracker.close(); clear('explicit-close'); return state(); },
    snapshot() { return state(); },
  });
}

export function createPlanTrackingSession(options, resourcePolicy) { return createSession(options, resourcePolicy, false); }

/** Retain private map associations briefly; every missed current pose still withdraws its ticket. */
export function createMissRetryPlanTrackingSession(options, resourcePolicy) { return createSession(options, resourcePolicy, true); }
