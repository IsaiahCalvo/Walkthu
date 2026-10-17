/** MIT. Causal camera-gauge tracking; never physical position or walking heading. */
import { createStreamingFrameOwner, freeze } from '/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/backend/ordinal-monocular-streaming-bootstrap/frame-owner.mjs';
import { createStreamingMonocularBootstrap } from '/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/backend/ordinal-monocular-streaming-bootstrap/bootstrap.mjs';
import { solveFixedMapPnP, LOW_SUPPORT_EXPERIMENT } from './pnp.mjs';
import { mat3, transpose, vec3 } from '/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/backend/ordinal-monocular-tracking-v2/linalg12.mjs';
import { prepareThirdViewCandidates, checkThirdViewCandidates } from '/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/backend/ordinal-monocular-map-third-view/third-view.mjs';

export const STREAMING_TRACKING_POLICY = freeze({
  protocol: 'walkthu-causal-camera-map/experimental-support12-v1', maxAcceptedFrames: 4096,
  maxReceivedCalls: 8192, maxLandmarks: 80, maxPendingLandmarks: 80,
  maximumRotationStepDegrees: 10, minimumDistinctPointDistanceGauge: 1e-6,
  automaticReseed: false, futureViewRequiredBeforeInsertion: true,
  birthAndVerificationPointsCanAuthorizeTheirOwnPose: false,
});
function source(frame) {
  return freeze({ epoch: frame.epoch, ownerEpoch: frame.ownerEpoch, requestId: frame.requestId,
    requestSequence: frame.requestSequence, readOrdinal: frame.readOrdinal,
    skippedReadAttempts: frame.skippedReadAttempts, imageFrameId: frame.imageFrameId,
    pixelTransformId: frame.pixelTransformId, modelKey: frame.modelKey,
    processingImplementationSha256: frame.processingImplementationSha256,
    receipt: frame.receipt, captureClock: null, rawCaptureTimestampNs: null,
    nativeFrameId: null, sourceCameraOrdinal: null });
}
function rotationStep(a, b) {
  const R = mat3(a, transpose(b, 3, 3));
  return Math.acos(Math.max(-1, Math.min(1, (R[0]+R[4]+R[8]-1)/2)))*180/Math.PI;
}
function worldFromCamera(pose) {
  const R = transpose(pose.R, 3, 3), t = vec3(R, pose.t).map(x => -x);
  return [R[0],R[1],R[2],t[0],R[3],R[4],R[5],t[1],R[6],R[7],R[8],t[2],0,0,0,1];
}

export function createStreamingCameraTracker(options) {
  // Both owners start at the actual first request; bootstrap never renumbers a prefix.
  const all = createStreamingFrameOwner(options), bootstrap = createStreamingMonocularBootstrap(options);
  const model = freeze({ width: all.model.width, height: all.model.height, K: [...all.model.K] });
  let phase = 'waiting', reason = 'waiting-for-owned-streaming-bootstrap', calls = 0, accepted = 0;
  let pnpCalls = 0, successfulPnP = 0, inserted = 0, pruned = 0;
  let landmarks = null, pending = null, previousAccepted = null, seed = null, scope = null;
  let lastPose = null, lastConsumedSource = null, accepting = false;
  let supportObservation = null;
  const terminal = () => ['failed', 'lost', 'retired'].includes(phase);
  const base = (current = null) => ({ protocol: STREAMING_TRACKING_POLICY.protocol, phase, reason,
    receivedCalls: calls, acceptedRequests: accepted, actualPnPCalls: pnpCalls,
    successfulPnPFrames: successfulPnP, landmarks: landmarks?.size ?? 0,
    pendingLandmarks: pending?.candidates.length ?? 0, insertedLandmarks: inserted,
    prunedAbsentLandmarks: pruned, seed, consumed: all.snapshot(),
    sourceCurrent: current, lastConsumedSource, pose: null,
    steadyTrackingQualified: false, calibrationQualified: false, hardwareQualified: false,
    nativeQualified: false, captureClock: null, rawCaptureTimestampNs: null,
    nativeFrameId: null, metricPose: null, positionM: null, metricScale: null,
    planeRegistration: null, physicalUp: null, walkingHeadingRad: null, fixedMapSupportExperiment: LOW_SUPPORT_EXPERIMENT, supportObservation });
  function retire(next, why) {
    if (terminal()) return;
    phase = next; reason = why; all.close(why); bootstrap.close();
    pending = null; previousAccepted = null;
  }
  return Object.freeze({
    model: all.model, modelKey: all.modelKey,
    accept(raw) {
      if (calls < STREAMING_TRACKING_POLICY.maxReceivedCalls) calls++;
      else retire('retired', 'streaming-tracker-call-budget');
      if (accepting) { retire('failed', 'streaming-tracker-reentrant-input'); return freeze(base()); }
      if (terminal()) return freeze(base());
      accepting = true;
      let currentSource = null;
      try {
        if (accepted >= STREAMING_TRACKING_POLICY.maxAcceptedFrames) {
          retire('retired', 'streaming-tracker-frame-budget'); return freeze(base());
        }
        const current = all.accept(raw);
        accepted++; currentSource = source(current); lastConsumedSource = currentSource;
        if (landmarks === null) {
          const result = bootstrap.accept(current); reason = result.reason;
          if (['failed', 'retired'].includes(result.phase)) {
            retire(result.phase, reason); return freeze(base(currentSource));
          }
          const proposal = result.proposal;
          if (!proposal) return freeze(base(currentSource));
          if (proposal.kind !== 'arbitrary-scale-streaming-camera-two-view-seed/v1' ||
              proposal.accepted !== true || proposal.modelKey !== all.modelKey ||
              JSON.stringify(proposal.current) !== JSON.stringify(current) ||
              proposal.points.length < 24 || proposal.points.length > 80 ||
              proposal.anchor.requestSequence >= current.requestSequence) throw Error('internal-streaming-seed-conflict');
          landmarks = new Map();
          for (const point of proposal.points) {
            if (landmarks.has(point.id)) throw Error('duplicate-internal-seed-id');
            landmarks.set(point.id, freeze({ position: [...point.positionInAnchorCamera],
              verifiedReadOrdinal: current.readOrdinal, verifiedRequestSequence: current.requestSequence,
              origin: 'internally-consumed-owned-two-view-seed' }));
          }
          lastPose = freeze({ R: [...proposal.currentFromAnchor.R], t: [...proposal.currentFromAnchor.t] });
          seed = freeze({ anchorReadOrdinal: proposal.anchor.readOrdinal, currentReadOrdinal: current.readOrdinal,
            currentRequestId: current.requestId, landmarks: landmarks.size, modelKey: all.modelKey,
            scale: 'unit-baseline-gauge-not-metres', source: 'internally-consumed-streaming-bootstrap' });
          scope = freeze({ epoch: current.epoch, ownerEpoch: current.ownerEpoch,
            worldEpoch: `streaming-map:${proposal.anchor.requestSequence}:${current.requestSequence}`,
            imageFrameId: current.imageFrameId, pixelTransformId: current.pixelTransformId,
            processingImplementationSha256: current.processingImplementationSha256, modelKey: all.modelKey });
          phase = 'provisional-seed'; reason = 'owned-seed-awaiting-new-current-PnP';
          return freeze(base(currentSource));
        }
        const pairs = current.features.filter(p => landmarks.has(p.id)).map(p => {
          const mapPoint = landmarks.get(p.id);
          if (mapPoint.verifiedReadOrdinal >= current.readOrdinal || mapPoint.verifiedRequestSequence >= current.requestSequence) throw Error('landmark-cannot-authorize-birth-or-check-pose');
          return { id: p.id, world: mapPoint.position, image: p.point };
        });
        pnpCalls++;
        const result = solveFixedMapPnP(pairs, all.model, current.readOrdinal+1);
        supportObservation = freeze({ effectiveReadOrdinal: current.readOrdinal,
          matches: result.checks?.matches ?? null, finalInliers: result.checks?.inliers ?? null,
          accepted: result.accepted,
          belowCanonicalSupportCount: pairs.length < 24 ||
            (result.accepted && result.checks.inliers < 24),
          qualification: 'support-count-comparison-only-not-parallel-canonical-replay' });
        const counts = { currentFeatures: current.features.length, mappedMatches: pairs.length,
          unmappedFeatures: current.features.length-pairs.length, prePoseLandmarkDenominator: landmarks.size };
        if (!result.accepted) {
          retire('lost', result.reason); return freeze({ ...base(currentSource), counts, checks: result.checks });
        }
        const step = rotationStep(result.currentFromAnchor.R, lastPose.R);
        if (step > STREAMING_TRACKING_POLICY.maximumRotationStepDegrees) {
          retire('lost', 'streaming-pnp-per-read-rotation-step');
          return freeze({ ...base(currentSource), counts, checks: result.checks, rotationStepDegrees: step });
        }
        const pose = freeze({ R: [...result.currentFromAnchor.R], t: [...result.currentFromAnchor.t] });
        // Current pose is solved entirely BEFORE pruning, checking or creating new landmarks.
        const currentIds = new Set(current.features.map(p => p.id));
        const nextLandmarks = new Map(landmarks);
        let verification = null, added = 0, removed = 0, duplicateWorld = 0;
        for (const id of nextLandmarks.keys()) if (!currentIds.has(id)) { nextLandmarks.delete(id); removed++; }
        if (pending !== null) {
          verification = checkThirdViewCandidates(pending.ticket, { scope, readOrdinal: current.readOrdinal,
            model, worldToCamera: pose, observations: current.features });
          for (const candidate of verification.candidates) {
            if (candidate.state !== 'future-view-supported-candidate' || !currentIds.has(candidate.id) || nextLandmarks.has(candidate.id)) continue;
            if (candidate.birth.birthReadOrdinal >= current.readOrdinal || candidate.checkReadOrdinal !== current.readOrdinal) throw Error('internal-third-view-chronology-conflict');
            const point = candidate.positionInMapGauge;
            if ([...nextLandmarks.values()].some(p => Math.hypot(...p.position.map((x, i) => x-point[i])) <= STREAMING_TRACKING_POLICY.minimumDistinctPointDistanceGauge)) { duplicateWorld++; continue; }
            nextLandmarks.set(candidate.id, freeze({ position: [...point], verifiedReadOrdinal: current.readOrdinal,
              verifiedRequestSequence: current.requestSequence, origin: 'internal-independent-later-pose-check' }));
            added++;
          }
        }
        if (nextLandmarks.size > STREAMING_TRACKING_POLICY.maxLandmarks) throw Error('streaming-map-cap');
        let nextPending = null;
        if (previousAccepted !== null) {
          const old = new Map(previousAccepted.frame.features.map(p => [p.id, p.point]));
          const newPairs = current.features.filter(p => !nextLandmarks.has(p.id) && old.has(p.id))
            .map(p => ({ id: p.id, past: old.get(p.id), current: p.point }));
          nextPending = prepareThirdViewCandidates({ scope,
            pastReadOrdinal: previousAccepted.frame.readOrdinal, birthReadOrdinal: current.readOrdinal,
            pairs: newPairs, model, pastPose: previousAccepted.pose, birthPose: pose });
        }
        landmarks = nextLandmarks; pending = nextPending; inserted += added; pruned += removed;
        previousAccepted = { frame: current, pose }; lastPose = pose; successfulPnP++;
        phase = 'tracking'; reason = 'conditional-streaming-camera-map';
        return freeze({ ...base(currentSource), counts, checks: result.checks, rotationStepDegrees: step,
          mapMaintenance: { inserted: added, duplicateWorldCandidates: duplicateWorld,
            checkedPending: verification?.pendingCandidateCount ?? 0,
            unknown: verification?.unknown ?? {}, rejected: verification?.rejected ?? {},
            createdPending: pending?.candidates.length ?? 0, birthRejections: pending?.geometry.rejected ?? {},
            insertionAfterCurrentPnP: true, automaticReseed: false },
          pose: { protocol: 'walkthu-conditional-camera-pose/experimental-support12-v1',
            frame: 'owned-bootstrap-anchor-software-camera', scale: 'unit-baseline-gauge-not-metres',
            effectiveReadOrdinal: current.readOrdinal, effectiveRequestId: current.requestId,
            currentFromAnchor: pose, worldFromCurrentCamera: worldFromCamera(pose),
            conditionalGeometryOnly: true, captureClock: null, nativeFrameId: null,
            physicalUp: null, walkingHeadingRad: null, metricScale: null } });
      } catch (error) {
        retire('failed', error instanceof Error ? error.message.slice(0,200) : 'streaming-tracker-unreadable');
        return freeze(base(currentSource));
      } finally { accepting = false; }
    },
    close() { retire('retired', 'explicit-close'); return freeze(base()); },
    snapshot() { return freeze(base()); },
  });
}
