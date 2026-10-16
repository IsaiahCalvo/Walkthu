// Original MIT iframe transport only. NO tracker/identity/decode/kernel imports on this main thread.
import {createDiagnosticHandoff} from './diagnostic-handoff.mjs';
export async function createEndpoint({ workerUrl, moduleUrl, moduleBytes, moduleSha256, files, sessionId, epoch, caseName, onDiagnostic }) {
  if (!sessionId.startsWith('public-room1-') || epoch !== 'room1-author-export-1' || typeof onDiagnostic !== 'function') throw Error('public-probe-only');
  let listenerTask=null, listenerDetached=true;
  let transaction = null, traceCount = 0, retired = false, pending = null, next = 0, lastRpcClock = null, retirementWitness = null;
  const trace = (stage, fields = {}) => { traceCount++; parent.postMessage(JSON.stringify({ kind: 'probe-trace-v1',
    event: { case: caseName, stage, transaction, rpc: null, action: null, status: null, realm: 'iframe',
      nowMs: performance.now(), timeOrigin: performance.timeOrigin, ...fields } }), '*'); };
  const handoff=createDiagnosticHandoff(onDiagnostic,trace);
  const url = new URL(workerUrl, globalThis.location.href);
  if (url.origin !== globalThis.location.origin || url.pathname !== '/worker.js') throw Error('same-origin-static-worker-required');
  const worker = new Worker(url.href);
  let terminated = false, initializationFailed = false, lastWorkerStage = null, lastStartupPhase = null, lastRpcTiming = null, primaryError = null;
  const lifecycle = () => ({ retired, terminated, handlersDetached: worker.onmessage === null && worker.onerror === null,
    initializationFailed, lastWorkerStage, lastStartupPhase, lastRpcTiming, primaryError, realm: 'iframe', nowMs: performance.now(), timeOrigin: performance.timeOrigin,
    listenerPending:listenerTask!==null,listenerDetached,diagnostic:handoff.snapshot(),
    pendingAction: pending?.action ?? lastRpcTiming?.action ?? null, pendingSentMs: pending?.sent ?? lastRpcTiming?.sentMs ?? null, pendingDeadlineMs: pending?.deadline ?? lastRpcTiming?.deadlineMs ?? null });
  const failure = reason => { const error = Error(String(reason).slice(0, 300)); error.lifecycle = lifecycle(); return error; };
  function close(reason = null) {
    if (retired) return;
    retired = true; handoff.retire();
    // Stop OWNED forwarding before the footer: queued Worker events can otherwise escape a prior terminate().
    worker.onmessage = null; worker.onerror = null; worker.terminate(); terminated = true; if (reason !== null) primaryError ??= reason;
    if (pending) { clearTimeout(pending.timer); pending.reject(failure(reason ?? 'worker-retired')); pending = null; }
    trace('endpoint-retired');
  }
  worker.onerror = event => { if (!retired) { trace('worker-error', { status: 'error' }); close('worker-script-error:' + String(event.message || 'unknown').slice(0, 180)); } };
  worker.onmessage = ({ data }) => {
    if (retired) return; // Unobserved queued-after-retirement work stays unknown; never a consumption ACK.
    const observed = performance.now();
    if (!Number.isFinite(observed) || observed < 0 || lastRpcClock !== null && observed < lastRpcClock) {
      trace('rpc-clock-invalid', { status: 'error' }); close('rpc-clock-invalid'); return;
    }
    lastRpcClock = observed;
    if (pending && observed >= pending.deadline) {
      trace('rpc-deadline', { rpc: pending.id, action: pending.action, status: 'error' }); close('rpc-deadline-on-receipt:' + pending.action); return;
    }
    if (data.trace) { const t = data.trace; lastWorkerStage = t.stage; if (/^(module-|wasm-|wasi-|host-create|worker-script-ready)/.test(t.stage)) lastStartupPhase = t.stage; trace(t.stage, t); return; }
    if (!pending || data.id !== pending.id) { close(); return; }
    const item = pending; pending = null; clearTimeout(item.timer);
    trace('rpc-returned', { rpc: item.id, action: item.action, status: data.error ? 'error' : data.result.status });
    if (data.error) { close('worker-result-error:' + data.error); item.reject(failure('worker-result-error:' + data.error)); } else item.resolve(data.result);
  };
  function rpc(kind, payload) {
    if (retired || pending) return Promise.reject(Error('worker-closed-or-busy'));
    return new Promise((resolve, reject) => {
      const id = next++, sent = performance.now(), allowance = kind === 'init' ? 5000 : 900;
      if (!Number.isFinite(sent) || sent < 0 || lastRpcClock !== null && sent < lastRpcClock) {
        trace('rpc-clock-invalid', { rpc: id, action: kind, status: 'error' }); close(); reject(Error('rpc-clock-invalid')); return;
      }
      lastRpcClock = sent; lastRpcTiming = Object.freeze({id, action: kind, sentMs: sent, deadlineMs: sent + allowance, allowanceMs: allowance});
      const timer = setTimeout(() => { if (!retired) trace('rpc-deadline', { rpc: id, action: kind, status: 'error' }); close('rpc-timer-deadline:' + kind + ':' + allowance + 'ms'); }, allowance);
      pending = { id, action: kind, timer, resolve, reject, sent, deadline: sent + allowance }; trace('rpc-dispatched', { rpc: id, action: kind });
      trace('rpc-post-begin', {rpc: id, action: kind});
      try { worker.postMessage({ id, kind, payload, transaction }); trace('rpc-post-end', {rpc: id, action: kind}); }
      catch (error) { close('rpc-post-error:' + String(error.message || error).slice(0, 180)); }
    });
  }
  const totals = { frames: 0, transportReceipts: 0, completions: 0, emitted: 0, frontendStates: [], backendConsumedRecords: 0, backendUnknownRecords: 0, nativeQualifiedPositions: 0 };
  try {
    await rpc('init', { moduleUrl, moduleBytes, moduleSha256, files, sessionId, epoch, authority: 'provided-TUMVI-room1-calibration-no-phone-authority' });
    const receiver = globalThis.GoWebViewVioBridge.v2.createReceiver({ sessionId, epoch,
      nowReceiptClock: () => ({ id: 'iframe-receipt', epoch, value: performance.now(), unit: 'ms', semantics: 'receipt-only', mappedSessionMs: null, mappingErrorMs: null }),
      postReceipt: text => { totals.transportReceipts++; trace('transport-ack-posted'); parent.postMessage(text, '*'); },
      process: async (frame, records) => {
        const out = await rpc('process-frame', { frame, records });
        if (out.status !== 'processed' || out.frontendProcessed !== true || !out.diagnostic || ![0, 1].includes(out.diagnostic.emitted) ||
            !['seeded', 'tracked', 'unknown'].includes(out.diagnostic.state) || typeof out.diagnostic.reason !== 'string' || out.diagnostic.reason.length > 128 ||
            !Number.isSafeInteger(out.diagnostic.observations) || out.diagnostic.observations < 0 || out.diagnostic.observations > 80) throw Error('worker-result-contract');
        handoff.stage(out.externalOnly,transaction);
        if (out.diagnostic.integrityValid !== true) throw Error('public-finite-clock-gap-emission-integrity');
        totals.frames++; totals.emitted += out.diagnostic.emitted; totals.frontendStates.push(out.diagnostic);
        return { frontendProcessed: true, consumedImuOrdinals: out.consumedImuOrdinals };
      }
    });
    const processMessage = async event => {
      try {
        transaction = JSON.parse(event.data).sequence; trace('iframe-string-received');
        const completion = await receiver.receive(event.data), c = JSON.parse(completion);
        if (retired) throw Error('retired-during-processing');
        totals.completions++; totals.backendConsumedRecords += c.consumedImuOrdinals.length;
        totals.backendUnknownRecords += c.consumptionUnknownOrdinals.length;
        trace('frontend-completion-posted'); parent.postMessage(completion, '*');handoff.completionPosted(transaction);
      } catch (error) {
        if (!retired) { trace('endpoint-error', { status: 'error' }); parent.postMessage(JSON.stringify({ kind: 'probe-error', reason: String(error.message || error) }), '*'); }
        receiver.close(); close();
      }
    };
    const listener=event=>{
      if(retired||event.source!==parent||typeof event.data!=='string')return;
      if(listenerTask){receiver.close();close('one-owned-listener-required');return;}
      const task=processMessage(event);listenerTask=task;task.finally(()=>{if(listenerTask===task)listenerTask=null;}).catch(()=>undefined);
    };
    addEventListener('message', listener);listenerDetached=false;
    const detach=()=>{removeEventListener('message',listener);listenerDetached=true;receiver.close();};
    return { totals, lifecycle,
      drainDiagnostic(ordinal){return handoff.drain(ordinal);},
      flushTrace() {
        if (!retired || !terminated || !listenerDetached || listenerTask!==null || handoff.snapshot().pendingOrdinal!==null || handoff.snapshot().active || handoff.snapshot().failure || worker.onmessage !== null || worker.onerror !== null) throw Error('trace-producers-not-quiescent');
        parent.postMessage(JSON.stringify({ kind: 'probe-trace-footer-v1', traceCount }), '*');
      },
      retire() { detach(); close('page-retirement-processing-outcome-may-be-unknown'); },
      async dispose() {
        detach();
        try { if (!retired) {
          const out = await rpc('dispose', {});
          if (out.disposed !== true || !out.hostRetirement || out.hostRetirement.workerTerminationRequired !== true || out.hostRetirement.poisonedAbiReentry !== false || out.hostRetirement.nativeQualified !== false || !['disposed', 'poisoned'].includes(out.hostRetirement.afterState)) throw Error('host-retirement-witness-required');
          retirementWitness = Object.freeze({ ...out.hostRetirement }); totals.hostRetirement = retirementWitness;
        } } finally { close();if(listenerTask)await Promise.allSettled([listenerTask]);await handoff.drain(); }
      }
    };
  } catch (error) {
    initializationFailed = true; close('initialization-failed:' + String(error.message || error).slice(0, 180));
    error.lifecycle = lifecycle();
    error.retiredEndpoint = { totals, lifecycle,
      async dispose() { if (!terminated || !retired) throw Error('failed-init-worker-not-retired'); },
      flushTrace() { if (!terminated || !retired || worker.onmessage !== null || worker.onerror !== null) throw Error('failed-init-trace-producers-live'); parent.postMessage(JSON.stringify({kind:'probe-trace-footer-v1',traceCount}), '*'); }
    };
    throw error;
  }
}
