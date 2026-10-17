/** MIT. Causal camera-gauge tracking; never physical position or walking heading. */
import { createStreamingFrameOwner, freeze } from '../ordinal-monocular-streaming-bootstrap/frame-owner.mjs';
import { createStreamingMonocularBootstrap } from '../ordinal-monocular-streaming-bootstrap/bootstrap.mjs';
import { solveFixedMapPnP } from '../ordinal-monocular-tracking-v2/pnp.mjs';
import { mat3, transpose, vec3 } from '../ordinal-monocular-tracking-v2/linalg12.mjs';
import { createMapRecoveryOwner } from '../ordinal-monocular-map-recovery/owner.mjs';
import { prepareThirdViewCandidates, checkThirdViewCandidates } from '../ordinal-monocular-map-third-view/third-view.mjs';

export const STREAMING_TRACKING_POLICY = freeze({
  protocol: 'walkthu-causal-streaming-windowed-camera-map/v1', maxAcceptedFrames: 4096,
  maxAcceptedPoseHistory: 8, earliestSurvivingObservation: true, maximumPendingBatches: 8,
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

const recoveryCapabilities = new WeakSet();
export function isStreamingRecoveryCapability(value) { return recoveryCapabilities.has(value); }

function createTracker(options, provide = null) {
  // Both owners start at the actual first request; bootstrap never renumbers a prefix.
  const all = createStreamingFrameOwner(options), bootstrap = createStreamingMonocularBootstrap(options);
  const model = freeze({ width: all.model.width, height: all.model.height, K: [...all.model.K] });
  let phase = 'waiting', reason = 'waiting-for-owned-streaming-bootstrap', calls = 0, accepted = 0;
  let pnpCalls = 0, successfulPnP = 0, inserted = 0, pruned = 0;
  let landmarks = null, pending = null, acceptedHistory = [], seed = null, scope = null;
  let lastPose = null, lastConsumedSource = null, accepting = false;
  const terminal = () => ['failed', 'lost', 'retired'].includes(phase);
  const base = (current = null) => ({ protocol: STREAMING_TRACKING_POLICY.protocol, phase, reason,
    receivedCalls: calls, acceptedRequests: accepted, actualPnPCalls: pnpCalls,
    successfulPnPFrames: successfulPnP, landmarks: landmarks?.size ?? 0,
    pendingLandmarks: pending?.reduce((n, batch) => n + batch.candidates.length, 0) ?? 0,
    acceptedPoseHistory: acceptedHistory.length, insertedLandmarks: inserted,
    prunedAbsentLandmarks: pruned, seed, consumed: all.snapshot(),
    sourceCurrent: current, lastConsumedSource, pose: null,
    steadyTrackingQualified: false, calibrationQualified: false, hardwareQualified: false,
    nativeQualified: false, captureClock: null, rawCaptureTimestampNs: null,
    nativeFrameId: null, metricPose: null, positionM: null, metricScale: null,
    planeRegistration: null, physicalUp: null, walkingHeadingRad: null });
  function retire(next, why) {
    if (terminal()) return;
    phase = next; reason = why; all.close(why); bootstrap.close();
    pending = null; acceptedHistory = [];
  }
  const tracker = Object.freeze({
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
          verification = { pendingCandidateCount: 0, unknown: {}, rejected: {} };
          for (const batch of pending) {
            const checked = checkThirdViewCandidates(batch.ticket, { scope, readOrdinal: current.readOrdinal,
              model, worldToCamera: pose, observations: current.features });
            verification.pendingCandidateCount += checked.pendingCandidateCount;
            for (const category of ['unknown', 'rejected']) for (const [why, count] of Object.entries(checked[category]))
              verification[category][why] = (verification[category][why] ?? 0) + count;
          for (const candidate of checked.candidates) {
            if (candidate.state !== 'future-view-supported-candidate' || !currentIds.has(candidate.id) || nextLandmarks.has(candidate.id)) continue;
            if (candidate.birth.birthReadOrdinal >= current.readOrdinal || candidate.checkReadOrdinal !== current.readOrdinal) throw Error('internal-third-view-chronology-conflict');
            const point = candidate.positionInMapGauge;
            if ([...nextLandmarks.values()].some(p => Math.hypot(...p.position.map((x, i) => x-point[i])) <= STREAMING_TRACKING_POLICY.minimumDistinctPointDistanceGauge)) { duplicateWorld++; continue; }
            nextLandmarks.set(candidate.id, freeze({ position: [...point], verifiedReadOrdinal: current.readOrdinal,
              verifiedRequestSequence: current.requestSequence, origin: 'internal-independent-later-pose-check' }));
            added++;
          }
          }
        }
        if (nextLandmarks.size > STREAMING_TRACKING_POLICY.maxLandmarks) throw Error('streaming-map-cap');
        const groups = new Map();
        // Only independently accepted PnP frames enter history. Seed never enters this list.
        for (const feature of current.features) {
          if (nextLandmarks.has(feature.id)) continue;
          for (const past of acceptedHistory) {
            const observation = past.frame.features.find(p => p.id === feature.id);
            if (!observation) continue;
            if (!groups.has(past.frame.requestSequence)) groups.set(past.frame.requestSequence, { past, pairs: [] });
            groups.get(past.frame.requestSequence).pairs.push({ id: feature.id, past: observation.point, current: feature.point });
            break; // Deterministic earliest surviving observation, never a geometry-score search.
          }
        }
        const nextPending = [];
        const birthRejections = {};
        for (const { past, pairs } of groups.values()) {
          const batch = prepareThirdViewCandidates({ scope,
            pastReadOrdinal: past.frame.readOrdinal, birthReadOrdinal: current.readOrdinal,
            pairs, model, pastPose: past.pose, birthPose: pose });
          nextPending.push(batch);
          for (const [why, count] of Object.entries(batch.geometry.rejected)) birthRejections[why] = (birthRejections[why] ?? 0) + count;
        }
        const pendingCount = nextPending.reduce((n, batch) => n + batch.candidates.length, 0);
        if (nextPending.length > 8 || pendingCount > 80) throw Error('windowed-pending-bound');
        landmarks = nextLandmarks; pending = nextPending; inserted += added; pruned += removed;
        acceptedHistory.push({ frame: current, pose });
        if (acceptedHistory.length > 8) acceptedHistory.shift();
        lastPose = pose; successfulPnP++;
        phase = 'tracking'; reason = 'conditional-streaming-camera-map';
        return freeze({ ...base(currentSource), counts, checks: result.checks, rotationStepDegrees: step,
          mapMaintenance: { inserted: added, duplicateWorldCandidates: duplicateWorld,
            checkedPending: verification?.pendingCandidateCount ?? 0,
            unknown: verification?.unknown ?? {}, rejected: verification?.rejected ?? {},
            createdPending: pendingCount, birthRejections, pendingBatches: pending.length,
            birthHistoryReadOrdinals: [...groups.values()].map(group => group.past.frame.readOrdinal),
            acceptedHistoryReadOrdinals: acceptedHistory.map(value => value.frame.readOrdinal),
            insertionAfterCurrentPnP: true, automaticReseed: false },
          pose: { protocol: 'walkthu-conditional-streaming-camera-pose/v1',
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
  if (provide !== null) {
    const tickets = new WeakMap();
    const compatible = frame => scope !== null && frame.epoch === scope.epoch &&
      frame.ownerEpoch === scope.ownerEpoch && frame.imageFrameId === scope.imageFrameId &&
      frame.pixelTransformId === scope.pixelTransformId && frame.modelKey === scope.modelKey &&
      frame.processingImplementationSha256 === scope.processingImplementationSha256;
    const mint = (points, frame) => {
      const ticket = Object.freeze(Object.create(null));
      tickets.set(ticket, { points, frame }); return ticket;
    };
    const capability = Object.freeze({
      checkpoint(frame, ids) {
        if (!compatible(frame) || !['provisional-seed', 'tracking'].includes(phase) ||
            frame.requestId !== lastConsumedSource?.requestId) return null;
        const points = new Map();
        for (const id of ids) if (landmarks.has(id)) points.set(id, landmarks.get(id));
        return points.size ? Object.freeze({ ticket: mint(points, frame), ids: Object.freeze([...points.keys()]) }) : null;
      },
      release(ticket) { tickets.delete(ticket); },
      solve(ticket, frame, matches) {
        const archived = tickets.get(ticket);
        if (!archived || !compatible(frame) || frame.readOrdinal <= archived.frame.readOrdinal ||
            frame.requestSequence <= archived.frame.requestSequence) throw Error('recovery-ticket-source-or-order');
        const image = new Map(frame.features.map(p => [p.id, p.point]));
        const oldIds = new Set(), newIds = new Set();
        const pairs = matches.map(({ leftId, rightId }) => {
          const point = archived.points.get(leftId);
          if (!point || !image.has(rightId) || oldIds.has(leftId) || newIds.has(rightId) ||
              point.verifiedReadOrdinal >= frame.readOrdinal || point.verifiedRequestSequence >= frame.requestSequence)
            throw Error('recovery-map-correspondence');
          oldIds.add(leftId); newIds.add(rightId);
          return { id: rightId, world: point.position, image: image.get(rightId) };
        });
        const result = solveFixedMapPnP(pairs, all.model, frame.readOrdinal + 1);
        if (!result.accepted) return freeze({ accepted: false, reason: result.reason, checks: result.checks });
        // Bind freshly minted IDs only AFTER old-map geometry has independently solved this pose.
        const inliers = new Set(result.inlierIds), points = new Map();
        for (const match of matches) if (inliers.has(match.rightId)) points.set(match.rightId, archived.points.get(match.leftId));
        return freeze({ accepted: true, reason: result.reason, checks: result.checks,
          ticket: mint(points, frame), ids: [...points.keys()],
          pose: { protocol: 'walkthu-conditional-map-recovery-camera-pose/v1',
            frame: 'owned-bootstrap-anchor-software-camera', scale: 'unit-baseline-gauge-not-metres',
            effectiveReadOrdinal: frame.readOrdinal, effectiveRequestId: frame.requestId,
            currentFromAnchor: result.currentFromAnchor, worldFromCurrentCamera: worldFromCamera(result.currentFromAnchor),
            conditionalGeometryOnly: true, captureClock: null, nativeFrameId: null,
            physicalUp: null, walkingHeadingRad: null, metricScale: null } });
      },
    });
    recoveryCapabilities.add(capability);
    provide(capability);
  }
  return tracker;
}

export function createWindowedCameraTracker(options) { return createTracker(options); }

/** Separate opt-in recovery lifecycle; the original tracker is never reopened. */
export function createStreamingCameraRecoveryOwner(options) {
  let capability;
  const tracker = createTracker(options, value => { capability = value; });
  return createMapRecoveryOwner(options, tracker, capability);
}
