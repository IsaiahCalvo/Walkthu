// SPDX-License-Identifier: MIT
import { createStreamingCameraTracker } from '../ordinal-monocular-streaming-tracking/tracker.mjs';
import { owned, freeze } from '../ordinal-monocular-streaming-bootstrap/frame-owner.mjs';
import { copyLiveOwner, createLiveFeatureFramePort } from './feature-port.mjs';

export const LIVE_SESSION_PROTOCOL = 'walkthu-local-ordinal-camera-gauge-session/v1';
/** Synchronous, volatile local camera gauge. Deliberately NOT provider-pose/xM/upM.
 * No callback can install a seed, pose, landmark or world. The actual tracker is private.
 */
export function createOrdinalMonocularLiveSession(options) {
  const o = owned(options, ['owner', 'source', 'model', 'onEvent']);
  if (typeof o.onEvent !== 'function') throw Error('live-event-sink-required');
  const owner = copyLiveOwner(o.owner);
  let tracker, port, closed = false, reason = null, publishing = false, withdrawn = false;
  let eventSequence = 0, latest = null;
  const unknowns = freeze({ acquisitionClock: null, nativeFrameId: null, cameraCalibrationQualified: false,
    metricScale: null, positionM: null, physicalUp: null, physicalFloorId: null, planeRegistration: null,
    walkingHeadingRad: null, hardwareQualified: false, steadyTrackingQualified: false });
  function ownerHeld() {
    try { return JSON.stringify(copyLiveOwner(o.owner)) === JSON.stringify(owner); }
    catch { return false; }
  }
  function emit(value) {
    if (publishing) { stop('live-event-reentry'); return; }
    if (value.kind !== 'withdrawn') {
      const held = ownerHeld();
      if (closed || !held) { stop('live-owner-replaced-or-mutated'); return; }
    }
    publishing = true;
    try {
      const event = freeze({ protocol: LIVE_SESSION_PROTOCOL, owner, eventSequence: ++eventSequence, ...value, ...unknowns });
      const result = o.onEvent(event);
      if (value.kind !== 'withdrawn' && !ownerHeld()) stop('live-owner-mutated-during-event');
      if (result !== undefined) {
        try { Promise.prototype.then.call(result, () => {}, () => {}); } catch { /* Not a Promise. */ }
        stop('live-event-sink-must-return-undefined');
      }
    } catch { stop('live-event-sink-failed'); }
    finally { publishing = false; }
    withdraw();
  }
  function withdraw() {
    if (!closed || withdrawn || publishing) return;
    withdrawn = true;
    emit({ kind: 'withdrawn', state: 'retired', reason, currentSource: null, world: null, cameraGauge: null });
  }
  function stop(why) {
    if (closed) return;
    closed = true; reason = why;
    tracker?.close(); port?.close(); latest = null;
    withdraw();
  }
  port = createLiveFeatureFramePort({ owner: o.owner, source: o.source, model: o.model,
    onRetired: why => stop(why),
    onFrame: frame => {
      const heldBefore = ownerHeld();
      if (closed || !heldBefore) { stop('live-owner-replaced-or-mutated'); return; }
      const row = tracker.accept(frame);
      const heldAfter = ownerHeld();
      if (closed || !heldAfter) { stop('live-owner-replaced-or-mutated'); return; }
      if (['failed', 'lost', 'retired'].includes(row.phase)) { stop(`live-tracker:${row.phase}:${row.reason}`); return; }
      latest = freeze({ phase: row.phase, acceptedRequests: row.acceptedRequests, lastConsumedSource: row.lastConsumedSource });
      const world = row.seed === null ? null : freeze({ ownerEpoch: owner.ownerEpoch, sourceEpoch: frame.epoch,
        modelKey: tracker.modelKey, anchorReadOrdinal: row.seed.anchorReadOrdinal,
        seedReadOrdinal: row.seed.currentReadOrdinal, seedRequestId: row.seed.currentRequestId,
        imageFrameId: frame.imageFrameId, pixelTransformId: frame.pixelTransformId,
        processingImplementationSha256: frame.processingImplementationSha256,
        frame: 'owned-bootstrap-anchor-software-camera', scale: 'unit-baseline-gauge-not-metres' });
      emit({ kind: row.pose === null ? 'status' : 'camera-gauge', state: row.phase, reason: row.reason,
        currentSource: row.sourceCurrent, world, cameraGauge: row.pose,
        model: tracker.model, modelAuthority: 'explicit-developer-intrinsics-not-measured',
        acceptedRequests: row.acceptedRequests, actualPnPCalls: row.actualPnPCalls });
    } });
  tracker = createStreamingCameraTracker(port.config);
  return Object.freeze({
    deliver(read, currentOwner) { if (!closed) port.deliver(read, currentOwner); },
    close() { stop('live-explicit-close'); },
    snapshot() { return freeze({ protocol: LIVE_SESSION_PROTOCOL, owner, closed, reason, eventSequence,
      consumed: latest, currentSource: null, cameraGauge: null, ...unknowns }); },
  });
}
