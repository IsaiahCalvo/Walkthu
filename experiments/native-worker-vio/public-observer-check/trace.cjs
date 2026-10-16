// Original MIT. Metadata only: strict whitelist,16384records, no packet/coordinate/pose/pixel fields.
(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GoBridgeTrace = factory();
})(globalThis, function() {
'use strict';
const STAGES = Object.freeze(['diagnostic-stage-begin','diagnostic-stage-end','diagnostic-drain-begin','diagnostic-drain-end','diagnostic-drain-error','worker-script-ready', 'module-network-begin', 'module-header', 'module-bytes-ready', 'module-hash-begin', 'module-hash-end', 'host-create-begin', 'host-create-end', 'module-bytes-begin', 'module-bytes-end', 'wasm-compile-begin', 'wasm-compile-end', 'wasm-instantiate-begin', 'wasm-instantiate-end', 'wasi-initialize-begin', 'wasi-initialize-end', 'rpc-post-begin', 'rpc-post-end', 'case-start', 'case-end', 'rpc-deadline', 'rpc-clock-invalid', 'ui-heartbeat-start', 'ui-phase-setup', 'ui-phase-init', 'ui-phase-ready', 'ui-phase-fixture', 'fixture-preparation-begin', 'fixture-preparation-end', 'ui-phase-processing', 'ui-phase-research-drain', 'ui-phase-source-ack', 'ui-phase-cleanup', 'ui-heartbeat', 'kernel-call-begin', 'kernel-call-end', 'string-post-begin', 'string-post-end', 'iframe-string-received',
  'transport-ack-posted', 'transport-ack-received', 'jsfeat-begin', 'jsfeat-end', 'rpc-dispatched', 'worker-rpc-begin',
  'worker-rpc-end', 'rpc-returned', 'pump-emitted', 'frontend-completion-posted', 'frontend-completion-received',
  'transaction-timeout', 'endpoint-error', 'worker-error', 'endpoint-retired']);
const ACTIONS = ['init', 'create', 'imu', 'camera', 'pump', 'finish', 'destroy', 'process-frame', 'dispose', null];
const STATUSES = [null, 'ready', 'created', 'accepted-imu', 'accepted-camera', 'emitted', 'finished', 'destroyed',
  'processed', 'disposed', 'seeded', 'tracked', 'unknown', 'waiting-imu', 'waiting-camera', 'invalid', 'failed-reset-required', 'error'];
function createLedger() {
  const events = [], counts = {}, transactions = {};
  function accept(v) {
    const keys = ['case', 'stage', 'transaction', 'rpc', 'action', 'status', 'realm', 'nowMs', 'timeOrigin'];
    if (!v || typeof v !== 'object' || Array.isArray(v) || Reflect.ownKeys(v).length !== keys.length + (v.stage === 'ui-heartbeat' ? 1 : 0) || !keys.every(k => Object.hasOwn(v, k)) ||
      !['nominal', 'prefix', 'empty', 'frozen'].includes(v.case) || !STAGES.includes(v.stage) ||
      ![v.transaction, v.rpc].every(n => n === null || Number.isSafeInteger(n) && n >= 0) ||
      !ACTIONS.includes(v.action) || !STATUSES.includes(v.status) || !['page', 'iframe', 'worker'].includes(v.realm) ||
      ![v.nowMs, v.timeOrigin].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0) || events.length >= 16384) throw Error('trace-contract-or-cap');
    if (v.stage === 'ui-heartbeat') {
      const h = v.heartbeat, hk = ['startNowMs', 'previousNowMs', 'gapMs', 'maximumGapMs', 'samples', 'fromPhase', 'toPhase'];
      if (!h || Reflect.ownKeys(h).length !== hk.length || !hk.every(k => Object.hasOwn(h, k)) ||
          !['startNowMs', 'previousNowMs', 'gapMs', 'maximumGapMs'].every(k => Number.isFinite(h[k]) && h[k] >= 0) ||
          !Number.isSafeInteger(h.samples) || h.samples < 1 || h.samples > 1200 || h.previousNowMs < h.startNowMs ||
          h.gapMs !== v.nowMs - h.previousNowMs || h.maximumGapMs < h.gapMs ||
          ![h.fromPhase, h.toPhase].every(p => ['setup', 'init', 'ready', 'fixture', 'processing', 'research-drain', 'source-ack', 'cleanup'].includes(p))) throw Error('heartbeat-metadata-contract');
      v = { ...v, heartbeat: Object.freeze({ ...h }) };
    }
    const event = Object.freeze({ ...v, eventOrdinal: events.length }); events.push(event);
    const key = v.case + ':' + v.stage; counts[key] = (counts[key] || 0) + 1;
    const tx = v.case + ':' + (v.transaction === null ? 'setup-or-cleanup' : v.transaction);
    if (!transactions[tx]) transactions[tx] = {};
    const stage = transactions[tx][v.stage] || { count: 0 }; stage.count++;
    Object.assign(stage, { lastNowMs: v.nowMs, timeOrigin: v.timeOrigin, realm: v.realm }); transactions[tx][v.stage] = stage;
    return event;
  }
  return Object.freeze({ accept, snapshot: () => ({ events: events.length, counts: { ...counts } }) });
}
function createBarrier(write) {
  if (typeof write !== 'function') throw Error('trace-write-required');
  const pending = new Set(); let sealed = false, failure = null, submitted = 0;
  const remember = error => { if (!failure) failure = error instanceof Error ? error : Error('trace-write-failed'); };
  function submit(value) {
    let promise;
    if (sealed || submitted >= 16384) {
      remember(Error('trace-after-seal-or-cap')); promise = Promise.reject(failure);
      promise.catch(() => undefined); return promise;
    } else {
      submitted++;
      try { promise = Promise.resolve(write(value)); } catch (error) { promise = Promise.reject(error); }
    }
    pending.add(promise);
    // Owned rejection handler also covers callers that deliberately do not await data-path telemetry.
    promise.then(() => pending.delete(promise), error => { pending.delete(promise); remember(error); });
    return promise;
  }
  return Object.freeze({ submit, recordFailure: remember,
    async sealAndDrain() {
      sealed = true; await Promise.allSettled([...pending]);
      if (failure) throw failure;
      return Object.freeze({ submitted, pending: pending.size, sealed, failure: null });
    },
    snapshot: () => ({ submitted, pending: pending.size, sealed, failure: failure ? String(failure.message).slice(0, 128) : null })
  });
}
return Object.freeze({ createLedger, createBarrier, STAGES });
});
