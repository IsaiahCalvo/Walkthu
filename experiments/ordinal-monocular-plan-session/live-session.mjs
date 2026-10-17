/** MIT. Compose one live frame owner with one real tracker and one plan owner. */
import { owned, freeze } from '../ordinal-monocular-streaming-bootstrap/frame-owner.mjs';
import { copyLiveOwner, createLiveFeatureFramePort } from '../ordinal-monocular-live-session/feature-port.mjs';
import { createPlanTrackingSession } from './session.mjs';

/** source is captured at producer construction, not inferred from a delivered read.
 * All actions stay in this realm. Opaque confirmation tickets cannot be serialized
 * as remote commands; a future bridge must supply its own reviewed owner binding.
 */
export function createOwnedLivePlanSession(options) {
  const o = owned(options, ['owner', 'source', 'model', 'onEvent']);
  const owner = copyLiveOwner(o.owner);
  if (typeof o.onEvent !== 'function') throw Error('synchronous-local-event-sink-required');
  let plan, port, closed = false, withdrawn = false, publishing = false, action = false;
  let reason = null, eventSequence = 0;
  function emit(fields) {
    if (!closed && !isCurrent(o.owner)) { stop('live-plan-owner-replaced-or-mutated'); return; }
    if (publishing) { stop('live-plan-event-reentry'); return; }
    publishing = true;
    try {
      const result = o.onEvent(freeze({ protocol: 'walkthu-owned-live-plan-session/v1', owner,
        eventSequence: ++eventSequence, ...fields, sourceQualified: false,
        calibrationQualified: false, hardwareQualified: false, metricScale: null,
        physicalUp: null, walkingHeadingRad: null }));
      if (!closed && !isCurrent(o.owner)) stop('live-plan-owner-replaced-or-mutated');
      if (result !== undefined) {
        try { Promise.prototype.then.call(result, () => {}, () => {}); } catch { /* Not a Promise. */ }
        stop('live-plan-sink-must-return-undefined');
      }
    } catch { stop('live-plan-sink-failed'); }
    finally { publishing = false; }
    withdraw();
  }
  function withdraw() {
    if (!closed || withdrawn || publishing) return;
    withdrawn = true;
    emit({ kind: 'withdrawn', reason, currentSource: null, cameraGauge: null,
      conditionalPlan: null, confirmation: null, planState: plan?.snapshot() ?? null });
  }
  function stop(why) {
    if (closed) return;
    closed = true; reason = why;
    // Withdraw before invoking any teardown that could unexpectedly throw.
    try { plan?.close(); } catch { /* This wrapper already forbids future actions. */ }
    try { port?.close(); } catch { /* This wrapper already forbids future reads. */ }
    withdraw();
  }
  function isCurrent(current) {
    try { return current === o.owner && JSON.stringify(copyLiveOwner(current)) === JSON.stringify(owner); }
    catch { return false; }
  }
  function command(currentOwner, fn) {
    if (closed) return freeze({ actionStatus: 'unknown', actionReason: 'live-plan-retired' });
    if (publishing || action) { stop('live-plan-action-reentry'); return freeze({ actionStatus: 'unknown', actionReason: 'live-plan-action-reentry' }); }
    if (!isCurrent(currentOwner)) { stop('live-plan-owner-replaced-or-mutated'); return freeze({ actionStatus: 'unknown', actionReason: 'live-plan-owner-replaced-or-mutated' }); }
    action = true;
    try {
      const result = fn();
      // Parsing an untrusted command can synchronously replace its owner.
      if (closed || !isCurrent(currentOwner)) {
        stop('live-plan-owner-replaced-or-mutated');
        return freeze({ actionStatus: 'unknown', actionReason: 'live-plan-owner-replaced-or-mutated' });
      }
      return result;
    }
    catch { stop('live-plan-action-failed'); return freeze({ actionStatus: 'unknown', actionReason: 'live-plan-action-failed' }); }
    finally { action = false; }
  }
  port = createLiveFeatureFramePort({ owner: o.owner, source: o.source, model: o.model,
    onRetired: why => stop(why),
    onFrame: frame => {
      if (closed) return;
      if (!isCurrent(o.owner)) { stop('live-plan-owner-replaced-or-mutated'); return; }
      const row = plan.accept(frame);
      if (closed) return;
      if (!isCurrent(o.owner)) { stop('live-plan-owner-replaced-or-mutated'); return; }
      if (row.closed || ['failed', 'lost', 'retired'].includes(row.tracking?.phase)) { stop('live-plan-tracking-withdrawn'); return; }
      emit({ kind: row.tracking?.pose ? 'camera-gauge' : 'status', reason: row.tracking?.reason ?? row.reason,
        currentSource: row.tracking?.sourceCurrent ?? null, cameraGauge: row.tracking?.pose ?? null,
        conditionalPlan: row.projection, confirmation: row.confirmation, planState: plan.snapshot(),
        modelAuthority: 'explicit-developer-model-not-phone-calibration' });
    } });
  plan = createPlanTrackingSession(port.config);
  return Object.freeze({
    deliver(read, currentOwner) {
      if (closed) return;
      if (publishing || action) { stop('live-plan-delivery-reentry'); return; }
      port.deliver(read, currentOwner);
    },
    setPhysicalLevel(level, currentOwner) { return command(currentOwner, () => plan.setPhysicalLevel(level)); },
    confirmHere(fix, currentOwner) { return command(currentOwner, () => plan.confirmHere(fix)); },
    resetRegistration(currentOwner) { return command(currentOwner, () => plan.resetRegistration()); },
    close() { stop('live-plan-explicit-close'); },
    snapshot() { return freeze({ protocol: 'walkthu-owned-live-plan-session/v1', owner, closed, reason,
      eventSequence, planState: closed ? null : plan.snapshot(), currentSource: null,
      cameraGauge: null, conditionalPlan: null, confirmation: null }); },
  });
}
