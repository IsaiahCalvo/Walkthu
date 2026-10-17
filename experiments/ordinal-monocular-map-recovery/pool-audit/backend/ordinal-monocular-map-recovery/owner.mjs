/** MIT. Owned camera-gauge recovery, never a physical revisit or map registration. */
import { isStreamingRecoveryCapability } from '../ordinal-monocular-streaming-tracking/tracker.mjs';
import { createStreamingFrameOwner, freeze } from '../ordinal-monocular-streaming-bootstrap/frame-owner.mjs';
import { createBinaryDescriptorExtractor } from '../visual-descriptor-recovery/extractor.mjs';
import { summarizeDistinctLandmarkSupport } from './pool-support.mjs';
import { matchBinaryDescriptors, getLastDescriptorDiagnostics } from '../visual-descriptor-recovery/matcher.mjs';

export const RECOVERY_POLICY = freeze({ protocol: 'walkthu-owned-old-map-camera-recovery/v1',
  maximumKeyframes: 2, maximumAssociations: 160, associationsPerKeyframe: 80,
  maximumCalls: 4096, maximumRecoveryPnPPerRead: 3,
  oldTrackerReopened: false, descriptorCandidateIsPhysicalFix: false });

// This constructor receives a private tracker capability, never caller map/seed data.
// The public entry point is createStreamingCameraRecoveryOwner in tracker.mjs.
export function createMapRecoveryOwner(options, tracker, capability) {
  if (!isStreamingRecoveryCapability(capability)) throw Error('private-tracker-recovery-capability-required');
  const input = createStreamingFrameOwner(options), extractor = createBinaryDescriptorExtractor();
  let terminal = false, busy = false, calls = 0, phase = 'original-tracking', reason = 'awaiting-bootstrap';
  let archives = [], bound = null, original = null, gapStart = null, generation = 0, recovered = 0;
  let lastSource = null, attempts = 0, descriptorDiagnostics = null;
  const base = (current = null) => ({ protocol: RECOVERY_POLICY.protocol, phase, reason, calls,
    originalTrackerPhase: original?.phase ?? 'waiting', originalTrackerReason: original?.reason ?? null,
    recoveryEpoch: generation ? `${lastSource.ownerEpoch}:map-recovery:${generation}` : null,
    acceptedRecoveryPoses: recovered, actualRecoveryPnPCalls: attempts,
    archiveKeyframes: archives.length, archiveAssociations: archives.reduce((n, a) => n + a.descriptors.length, 0),
    boundAssociations: bound?.ids.length ?? 0, sourceCurrent: current, lastConsumedSource: lastSource, pose: null,
    descriptorDiagnostics: current === null ? null : descriptorDiagnostics,
    lostGap: gapStart === null ? null : { fromReadOrdinal: gapStart, interpolation: 'unknown-never-filled' },
    metricPose: null, positionM: null, metricScale: null, physicalUp: null,
    physicalFloor: null, walkingHeadingRad: null, captureClock: null, nativeFrameId: null,
    calibrationQualified: false, hardwareQualified: false, descriptorGeometryQualified: false });
  function withdraw(why) {
    terminal = true; phase = 'closed'; reason = why;
    for (const a of archives) capability.release(a.ticket);
    archives = []; if (bound) capability.release(bound.ticket); bound = null;
    input.close(); tracker.close();
  }
  function archive(frame, descriptors) {
    const selected = descriptors.slice(0, RECOVERY_POLICY.associationsPerKeyframe);
    const checkpoint = capability.checkpoint(frame, selected.map(d => d.id));
    if (!checkpoint) return;
    const ids = new Set(checkpoint.ids);
    archives.push({ ticket: checkpoint.ticket, descriptors: selected.filter(d => ids.has(d.id)) });
    while (archives.length > RECOVERY_POLICY.maximumKeyframes) capability.release(archives.shift().ticket);
  }
  function releaseBound() { if (bound) capability.release(bound.ticket); bound = null; }
  return Object.freeze({
    model: input.model, modelKey: input.modelKey,
    accept(raw, grayscaleImage = null) {
      let currentSource = null; descriptorDiagnostics = null;
      if (terminal) return freeze(base(currentSource));
      if (busy) { withdraw('reentrant-recovery-input'); return freeze(base(currentSource)); }
      busy = true;
      try {
        if (++calls > RECOVERY_POLICY.maximumCalls) { withdraw('recovery-call-budget'); return freeze(base(currentSource)); }
        const frame = input.accept(raw);
        if (terminal) return freeze(base(currentSource));
        lastSource = freeze({ epoch: frame.epoch, ownerEpoch: frame.ownerEpoch, requestId: frame.requestId,
          requestSequence: frame.requestSequence, readOrdinal: frame.readOrdinal,
          imageFrameId: frame.imageFrameId, pixelTransformId: frame.pixelTransformId,
          modelKey: frame.modelKey, processingImplementationSha256: frame.processingImplementationSha256,
          receipt: frame.receipt, captureClock: null, nativeFrameId: null,
          imageBinding: 'same-call-caller-provided-software-image-not-acquisition-attested' });
        currentSource = lastSource;
        // One synchronous owner consumes image+feature coordinates. Raw acquisition provenance stays unknown.
        const extraction = grayscaleImage === null ? null : extractor.extract(grayscaleImage,
          frame.features.map(p => ({ id: p.id, x: p.point[0], y: p.point[1] })));
        if (terminal) return freeze(base(currentSource));
        if (grayscaleImage !== null && (grayscaleImage.width !== input.model.width ||
            grayscaleImage.height !== input.model.height || extraction.state === 'invalid-input')) {
          withdraw('invalid-current-descriptor-image'); return freeze(base(currentSource));
        }
        const descriptors = extraction?.descriptors ?? [];
        const pooledViews = [];
        descriptorDiagnostics = { inputFeatures: frame.features.length, descriptors: descriptors.length,
          extractionState: extraction?.state ?? null, rejected: {}, matches: [] };
        for (const rejection of extraction?.rejected ?? []) descriptorDiagnostics.rejected[rejection.reason] =
          (descriptorDiagnostics.rejected[rejection.reason] ?? 0) + 1;
        if (original === null || !['lost', 'failed', 'retired'].includes(original.phase)) {
          original = tracker.accept(frame);
          if (terminal) return freeze(base(currentSource));
          reason = original.reason;
          if (original.phase === 'failed' || original.phase === 'retired') { withdraw('original-tracker-' + original.phase); return freeze(base(currentSource)); }
          if (original.phase !== 'lost') {
            archive(frame, descriptors);
            return freeze({ ...base(currentSource), pose: original.pose });
          }
          gapStart = frame.readOrdinal; phase = 'recovery-search';
          // The loss frame is preserved, never converted into an accepted recovery retrospectively.
          return freeze(base(currentSource));
        }
        let solved = null;
        if (bound !== null) {
          const present = new Set(frame.features.map(p => p.id));
          const pairs = bound.ids.filter(id => present.has(id)).map(id => ({ leftId: id, rightId: id }));
          attempts++; solved = capability.solve(bound.ticket, frame, pairs);
          if (!solved.accepted) { releaseBound(); solved = null; }
        }
        if (!solved) {
          const results = [];
          for (const a of archives) {
            const candidates = matchBinaryDescriptors(a.descriptors, descriptors);
            descriptorDiagnostics.matches.push(getLastDescriptorDiagnostics());
            pooledViews.push(candidates.candidates);
            if (candidates.state !== 'candidates' || candidates.candidates.length < 24) continue;
            attempts++;
            const result = capability.solve(a.ticket, frame, candidates.candidates);
            if (result.accepted) results.push(result);
          }
          descriptorDiagnostics.pooledCandidateSupport = summarizeDistinctLandmarkSupport(pooledViews);
          // Multiple plausible keyframes require agreeing poses; fail closed instead of cherry-picking.
          if (results.length > 1) {
            const first = results[0].pose.currentFromAnchor;
            const agree = results.every(r => Math.max(...r.pose.currentFromAnchor.R.map((v, i) => Math.abs(v - first.R[i])),
              ...r.pose.currentFromAnchor.t.map((v, i) => Math.abs(v - first.t[i]))) <= 1e-5);
            if (!agree) {
              for (const r of results) capability.release(r.ticket);
              reason = 'ambiguous-old-map-camera-hypotheses'; phase = 'recovery-search'; return freeze(base(currentSource));
            }
          }
          solved = results.shift() ?? null;
          for (const r of results) capability.release(r.ticket);
          if (solved) generation++;
        }
        if (terminal) { if (solved?.accepted) capability.release(solved.ticket); return freeze(base(currentSource)); }
        if (!solved?.accepted) { phase = 'recovery-search'; reason = 'no-geometrically-supported-old-map-recovery'; return freeze(base(currentSource)); }
        releaseBound(); bound = { ticket: solved.ticket, ids: solved.ids }; recovered++;
        phase = 'recovered-tracking'; reason = 'conditional-old-map-camera-gauge-only';
        return freeze({ ...base(currentSource), pose: solved.pose, checks: solved.checks,
          recoveredAfterReadOrdinal: gapStart, newIdsBoundAfterCurrentPnP: true });
      } catch {
        withdraw('invalid-or-failed-recovery-input'); return freeze(base(currentSource));
      } finally { busy = false; }
    },
    snapshot() { return freeze(base()); },
    close() { withdraw('explicit-close'); return freeze(base()); },
  });
}
