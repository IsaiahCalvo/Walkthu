// SPDX-License-Identifier: MIT
import { createPlanTrackingSession } from './kernel/ordinal-monocular-plan-session/session.mjs';
import { createStreamingFrameOwner } from './kernel/ordinal-monocular-streaming-bootstrap/frame-owner.mjs';

import { BROWSER_GAUGE_PROTOCOL } from './protocol.mjs';
export { BROWSER_GAUGE_PROTOCOL };
const text = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 512;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const freeze = value => { if (value && typeof value === 'object') { for (const child of Object.values(value)) freeze(child); Object.freeze(value); } return value; };
const clone = value => JSON.parse(JSON.stringify(value));
const diagnosticText = value => typeof value === 'string' && value.length > 0 && value.length <= 200 ? value : null;
const featureCount = value => Number.isSafeInteger(value) && value >= 0 && value <= 80 ? value : null;
function frontendDiagnostics(observations) {
  const q = observations.quality;
  const quality = plain(q) && ['seeded','previous','forwardAccepted','retained'].every(key => featureCount(q[key]) !== null) &&
    (q.retainedRatio === null || finite(q.retainedRatio) && q.retainedRatio >= 0 && q.retainedRatio <= 1) ?
    Object.fromEntries(['seeded','previous','forwardAccepted','retained','retainedRatio'].map(key => [key, q[key]])) : null;
  const resets = observations.continuityResetReasons;
  return { state: observations.state, reason: diagnosticText(observations.reason),
    inputState: ['unknown','seeded','tracked'].includes(observations.inputState) ? observations.inputState : null,
    inputReason: diagnosticText(observations.inputReason),
    inputReadAttempt: Number.isSafeInteger(observations.inputReadAttempt) && observations.inputReadAttempt >= 0 ? observations.inputReadAttempt : null,
    observationCount: observations.observations.length, quality,
    retiredFeatureCount: Array.isArray(observations.retiredFeatureIds) ? featureCount(observations.retiredFeatureIds.length) : null,
    continuityResetReasons: Array.isArray(resets) && resets.length <= 8 && resets.every(value => diagnosticText(value) !== null) ? [...resets] : null,
    authority: 'reported-upstream-frontend-diagnostics-not-pose-or-calibration' };
}

/** Worker realm only. Confirmation tickets and pose/registration authority never cross the boundary. */
export function createBrowserGaugeRuntime(options = {}) {
  const now = options.now ?? (() => performance.now());
  let owner = null, source = null, ingressOwner = null, plan = null, latest = null, closed = false;
  let lastOrdinal = -1, sequence = 0, numericalSequence = 0, lastNumericalOrdinal = -1, lastPnPCalls = 0, lastNumericalPhase = 'waiting';
  const withdraw = reason => { closed = true; latest = null; try { ingressOwner?.close(reason); } catch {} try { plan?.close(); } catch {} return { kind: 'withdrawn', reason, canConfirmCurrent: false, currentSource: null, conditionalPlan: null }; };
  const state = (reason, result = null) => ({ kind: 'status', reason, canConfirmCurrent: false, currentSource: null,
    conditionalPlan: null, planState: result ?? plan?.snapshot() ?? null });
  function held(message) { if (!owner || !equal(message.owner, owner)) throw Error('browser-owner-conflict'); }
  return Object.freeze({
    accept(message) {
      let response;
      try {
        if (!plain(message) || message.protocol !== BROWSER_GAUGE_PROTOCOL || !text(message.id)) throw Error('browser-worker-message');
        if (closed) throw Error('browser-worker-retired');
        if (message.op === 'init') {
          if (owner !== null || !plain(message.owner) || !['ownerId','walkthroughId','sessionId','ownerEpoch'].every(k => text(message.owner[k]))) throw Error('browser-explicit-owner');
          const s = message.source;
          if (!plain(s) || s.protocol !== 'walkthu-browser-camera-source/v1' || !text(s.epoch) || !text(s.frameId) || !text(s.imageTransformId) || !text(s.featureStreamId) ||
              !Number.isSafeInteger(s.width) || !Number.isSafeInteger(s.height) || s.width < 64 || s.height < 64 || s.width > 640 || s.height > 480 ||
              s.receiptClockId !== 'browser-performance-receipt' || s.receiptClockDomain !== 'dom-performance' || s.ordinalOrigin !== 'browser-callback-sequence-minus-one' ||
              !/^[a-f0-9]{64}$/.test(message.processingImplementationSha256)) throw Error('browser-source-construction');
          if (message.model.width !== s.width || message.model.height !== s.height) throw Error('browser-model-grid-conflict');
          owner = clone(message.owner); source = clone(s);
          const construction = { epoch: s.epoch, ownerEpoch: owner.ownerEpoch, imageFrameId: s.frameId,
            pixelTransformId: s.imageTransformId, processingImplementationSha256: message.processingImplementationSha256,
            model: message.model, featureLineageContract: 'monotonic-mint/v1' };
          // Independent software owners share actual source context. Role labels
          // below distinguish delivery domains, never camera acquisition epochs.
          ingressOwner = createStreamingFrameOwner(construction);
          plan = createPlanTrackingSession(construction);
          response = state('waiting-for-browser-feature-read');
        } else {
          held(message);
          if (message.op === 'frame') {
            latest = null;
            const f = message.frame, a = message.observations;
            if (!plain(f) || !plain(a) || 'data' in f || f.format !== 'rgba8' || f.stride !== source.width * 4 || f.epoch !== source.epoch || f.frameId !== source.frameId || f.imageTransformId !== source.imageTransformId ||
                f.width !== source.width || f.height !== source.height || f.sourceWidth !== source.sourceWidth || f.sourceHeight !== source.sourceHeight ||
                !equal(f.pixelTransform, source.pixelTransform) || f.nativeFrameId !== null || f.intrinsics !== null || f.extrinsics !== null ||
                f.receiptClock.id !== source.receiptClockId || f.receiptClock.epoch !== source.epoch || f.receiptClock.domain !== 'dom-performance' ||
                f.receiptClock.semantics !== 'receipt-only' || f.receiptClock.unit !== 'ms' || f.receiptClock.acquisitionQualified !== false ||
                !finite(f.receiptClock.value) || !Number.isSafeInteger(f.callbackSequence) || f.callbackSequence < 1 ||
                a.protocol !== 'visual-feature-observations-v1' || a.streamId !== source.featureStreamId || !['observed','seeded','unknown'].includes(a.state) ||
                a.provenance?.epoch !== source.epoch || a.provenance?.frameId !== source.frameId || a.provenance?.imageTransformId !== source.imageTransformId ||
                a.provenance?.callbackSequence !== f.callbackSequence || a.provenance?.width !== source.width || a.provenance?.height !== source.height ||
                a.provenance?.format !== f.format || a.provenance?.stride !== f.stride || a.provenance?.nativeFrameId !== null ||
                !['receiptClock','presentationClock','mediaClock','captureClock'].every(key => equal(a.provenance?.[key], f[key])) ||
                a.coordinateUnit !== 'pixels' || a.acquisitionQualification !== 'unknown' || a.metricPose !== null || a.walkingHeadingRad !== null ||
                !Array.isArray(a.observations) || a.observations.length > 80 || a.state !== 'observed' && a.observations.length) throw Error('browser-frame-provenance');
            const ordinal = f.callbackSequence - 1;
            if (ordinal <= lastOrdinal) throw Error('browser-source-ordinal-rollback');
            const skipped = ordinal - lastOrdinal - 1;
            const input = { protocol: 'walkthu-browser-monocular-ordinal/v1', epoch: source.epoch, ownerEpoch: owner.ownerEpoch,
              requestId: `${owner.ownerEpoch}:request:${sequence + 1}`, requestSequence: sequence + 1, readOrdinal: ordinal, skippedReadAttempts: skipped,
              imageFrameId: source.frameId, processingImplementationSha256: message.processingImplementationSha256,
              pixelTransformId: source.imageTransformId, modelKey: plan.modelKey, width: source.width, height: source.height,
              axes: 'software-image-x-right-y-down-z-forward', receipt: { id: source.receiptClockId, epoch: source.epoch, unit: 'ms', semantics: 'receipt-only',
                beforeMs: f.receiptClock.value, afterMs: f.receiptClock.value },
              captureClock: null, rawCaptureTimestampNs: null, nativeFrameId: null, sourceCameraOrdinal: null,
              features: a.observations.map(p => ({ id: p.featureId, point: [p.x, p.y] })) };
            // Every delivered read reaches the exact ingress clock/lineage owner,
            // including measurement absence. Retired feature IDs cannot resurrect.
            const admitted = ingressOwner.accept(input);
            lastOrdinal = ordinal; sequence++;
            const absence = a.state !== 'observed' && ['provisional-seed','tracking'].includes(lastNumericalPhase);
            let result = null, tracking = null, numericalInput = null, pnpCallsThisInput = 0, currentInputConsumed = false, mappedSupport = null;
            if (!absence) {
              // Before a genuine map, every read still reaches bootstrap unchanged:
              // its accepted-frame anchor window and original budget are preserved.
              numericalInput = { ...admitted, requestId: `${owner.ownerEpoch}:request:${numericalSequence + 1}`,
                requestSequence: numericalSequence + 1, skippedReadAttempts: ordinal - lastNumericalOrdinal - 1 };
              numericalSequence++; lastNumericalOrdinal = ordinal;
              result = plan.accept(numericalInput); tracking = result.tracking;
              lastNumericalPhase = tracking?.phase ?? 'unknown';
              // A terminal tracker can repeat a reason without accepting this input
              // or calling PnP. Do not count held reasons as new numerical work.
              const calls = tracking?.actualPnPCalls;
              pnpCallsThisInput = Number.isSafeInteger(calls) && calls >= lastPnPCalls ? calls - lastPnPCalls : null;
              if (pnpCallsThisInput !== null) lastPnPCalls = calls;
              const consumed = tracking?.sourceCurrent;
              currentInputConsumed = tracking === null || tracking === undefined ? null : !!consumed && consumed.epoch === numericalInput.epoch &&
                consumed.ownerEpoch === numericalInput.ownerEpoch && consumed.requestId === numericalInput.requestId &&
                consumed.requestSequence === numericalInput.requestSequence && consumed.readOrdinal === numericalInput.readOrdinal;
              const counts = tracking?.counts;
              mappedSupport = plain(counts) && ['currentFeatures','mappedMatches','unmappedFeatures','prePoseLandmarkDenominator'].every(key => featureCount(counts[key]) !== null) ?
                Object.fromEntries(['currentFeatures','mappedMatches','unmappedFeatures','prePoseLandmarkDenominator'].map(key => [key, counts[key]])) : null;
            }
            const reference = freeze({ epoch: source.epoch, imageFrameId: source.frameId, sourceReadOrdinal: ordinal,
              callbackSequence: f.callbackSequence, requestSequence: sequence, receiptPerformanceMs: f.receiptClock.value });
            if (result?.confirmation && tracking?.pose) latest = { reference, ticket: result.confirmation, workerCompletedAt: now() };
            const projection = result?.projection?.status === 'conditional-projection' ? result.projection : null;
            response = { kind: tracking?.pose ? 'camera-gauge' : 'status', reason: absence ? 'browser-current-measurement-unavailable' : tracking?.reason ?? result?.reason,
              canConfirmCurrent: latest !== null, currentSource: reference, provenance: clone(f),
              conditionalPlan: projection, planState: plan.snapshot(),
              diagnostics: { protocol: 'walkthu-browser-gauge-safe-diagnostics/v1', frontend: frontendDiagnostics(a),
                ingress: { validated: true, requestDomain: 'browser-worker-ingress-reads/v1', requestSequence: sequence,
                  readOrdinal: ordinal, skippedReadAttempts: skipped },
                numerical: { requestDomain: 'browser-numerical-plan-deliveries/v1', delivered: !absence,
                  requestSequence: numericalInput?.requestSequence ?? null, readOrdinal: numericalInput?.readOrdinal ?? null,
                  skippedReadAttempts: numericalInput?.skippedReadAttempts ?? null, lastDeliveredRequestSequence: numericalSequence,
                  lastDeliveredReadOrdinal: lastNumericalOrdinal, heldPhase: lastNumericalPhase,
                  currentInputConsumed, pnpCallsThisInput, mappedSupport,
                  authority: 'actual-source-admission-and-counter-delta-not-pose-qualification' } },
              tracking: tracking ? { phase: tracking.phase, landmarks: tracking.landmarks, actualPnPCalls: tracking.actualPnPCalls,
                acceptedRequests: tracking.acceptedRequests } : null };
          } else if (message.op === 'confirm') {
            const current = latest; latest = null;
            const proof = message.parentReceiptProof, at = now();
            const parentAge = plain(proof) ? proof.beforeSendPerformanceMs - proof.sourceReceiptPerformanceMs : NaN;
            const workerElapsed = current ? at - current.workerCompletedAt : NaN;
            if (!current || !equal(message.currentSource, current.reference) || !plain(proof) ||
                proof.authority !== 'parent-same-realm-receipt-age-not-acquisition' || proof.maximumAgeMs !== 1000 ||
                proof.sourceReceiptPerformanceMs !== current.reference.receiptPerformanceMs ||
                !finite(proof.beforeSendPerformanceMs) || !finite(parentAge) || parentAge < 0 ||
                !finite(workerElapsed) || workerElapsed < 0 || parentAge + workerElapsed > 1000) response = state('stale-or-unavailable-browser-confirmation');
            else response = state('browser-fix-command', plan.confirmHere({ confirmation: current.ticket, fixEventId: message.fixEventId, page: message.page }));
          } else if (message.op === 'level') {
            latest = null; response = state('browser-physical-level-command', plan.setPhysicalLevel(message.level));
          } else if (message.op === 'reset-registration') {
            latest = null; response = state('browser-registration-reset', plan.resetRegistration());
          } else if (message.op === 'close') response = withdraw('browser-worker-closed');
          else throw Error('browser-worker-operation');
        }
      } catch { response = withdraw('browser-worker-contract-failed'); }
      return freeze({ protocol: BROWSER_GAUGE_PROTOCOL, id: plain(message) && text(message.id) ? message.id : null,
        owner, ...response,
        requestSequenceDomains: { currentSource: 'browser-worker-ingress-reads/v1', planFixedSource: 'browser-numerical-plan-deliveries/v1' },
        metricScale: null, positionM: null, physicalUp: null, physicalFloorSensorQualified: false,
        walkingHeadingRad: null, calibrationQualified: false, hardwareQualified: false, sourceQualified: false,
        processingIdentityScope: 'browser-derived-geometry-kernel-only-not-camera-or-frontend-attestation',
        receiptIntervalAuthority: 'original-browser-receipt-point-not-readback-or-acquisition-interval' });
    },
  });
}
