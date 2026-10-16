// Original MIT iframe transport only. NO tracker/identity/decode/kernel imports on this main thread.
export async function createEndpoint({ hostSource, workerFrontendSource, imuContractSource, bridgeSource, moduleBase64, files, sessionId, epoch, caseName, onDiagnostic }) {
  if (!sessionId.startsWith('public-room1-') || epoch !== 'room1-author-export-1' || typeof onDiagnostic !== 'function') throw Error('public-probe-only');
  let transaction = null, traceCount = 0, retired = false, pending = null, next = 0, lastRpcClock = null, retirementWitness = null;
  const trace = (stage, fields = {}) => { traceCount++; parent.postMessage(JSON.stringify({ kind: 'probe-trace-v1',
    event: { case: caseName, stage, transaction, rpc: null, action: null, status: null, realm: 'iframe',
      nowMs: performance.now(), timeOrigin: performance.timeOrigin, ...fields } }), '*'); };
  const loop = `let pipeline, busy=false;self.onmessage=async e=>{const {id,kind,payload,transaction}=e.data;
    const trace=(stage,fields={})=>postMessage({trace:{stage,transaction,rpc:null,action:null,status:null,realm:'worker',nowMs:performance.now(),timeOrigin:performance.timeOrigin,...fields}});
    if(busy){postMessage({id,error:'worker-one-flight-violation'});return}busy=true;
    trace('worker-rpc-begin',{rpc:id,action:kind});try{let result;
      if(kind==='init'){pipeline=await PublicWorkerPipeline.create(payload,trace);result={status:'ready'}}
      else if(kind==='process-frame'){result=pipeline.process(payload.frame,payload.records);result.status='processed'}
      else if(kind==='dispose'){result=pipeline.dispose();result.status='disposed'}else throw Error('unknown-worker-action');
      trace('worker-rpc-end',{rpc:id,action:kind,status:result.status});postMessage({id,result})
    }catch(error){trace('worker-rpc-end',{rpc:id,action:kind,status:'error'});postMessage({id,error:String(error.message||error)})}finally{busy=false}};`;
  const url = URL.createObjectURL(new Blob([hostSource, '\n', imuContractSource, '\n', bridgeSource, '\n', workerFrontendSource, '\n', loop], { type: 'text/javascript' }));
  const worker = new Worker(url);
  function close() {
    if (retired) return;
    retired = true;
    // Stop OWNED forwarding before the footer: queued Worker events can otherwise escape a prior terminate().
    worker.onmessage = null; worker.onerror = null; worker.terminate(); URL.revokeObjectURL(url);
    if (pending) { clearTimeout(pending.timer); pending.reject(Error('worker-retired')); pending = null; }
    trace('endpoint-retired');
  }
  worker.onerror = () => { if (!retired) { trace('worker-error', { status: 'error' }); close(); } };
  worker.onmessage = ({ data }) => {
    if (retired) return; // Unobserved queued-after-retirement work stays unknown; never a consumption ACK.
    const observed = performance.now();
    if (!Number.isFinite(observed) || observed < 0 || lastRpcClock !== null && observed < lastRpcClock) {
      trace('rpc-clock-invalid', { status: 'error' }); close(); return;
    }
    lastRpcClock = observed;
    if (pending && observed >= pending.deadline) {
      trace('rpc-deadline', { rpc: pending.id, action: pending.action, status: 'error' }); close(); return;
    }
    if (data.trace) { const t = data.trace; trace(t.stage, t); return; }
    if (!pending || data.id !== pending.id) { close(); return; }
    const item = pending; pending = null; clearTimeout(item.timer);
    trace('rpc-returned', { rpc: item.id, action: item.action, status: data.error ? 'error' : data.result.status });
    if (data.error) { item.reject(Error(data.error)); close(); } else item.resolve(data.result);
  };
  function rpc(kind, payload) {
    if (retired || pending) return Promise.reject(Error('worker-closed-or-busy'));
    return new Promise((resolve, reject) => {
      const id = next++, sent = performance.now(), allowance = kind === 'init' ? 5000 : 900;
      if (!Number.isFinite(sent) || sent < 0 || lastRpcClock !== null && sent < lastRpcClock) {
        trace('rpc-clock-invalid', { rpc: id, action: kind, status: 'error' }); close(); reject(Error('rpc-clock-invalid')); return;
      }
      lastRpcClock = sent;
      const timer = setTimeout(() => { if (!retired) trace('rpc-deadline', { rpc: id, action: kind, status: 'error' }); close(); }, allowance);
      pending = { id, action: kind, timer, resolve, reject, sent, deadline: sent + allowance }; trace('rpc-dispatched', { rpc: id, action: kind });
      worker.postMessage({ id, kind, payload, transaction });
    });
  }
  const totals = { frames: 0, transportReceipts: 0, completions: 0, emitted: 0, frontendStates: [], backendConsumedRecords: 0, backendUnknownRecords: 0, nativeQualifiedPositions: 0 };
  try {
    await rpc('init', { module: moduleBase64, files, sessionId, epoch, authority: 'provided-TUMVI-room1-calibration-no-phone-authority' });
    const receiver = globalThis.GoWebViewVioBridge.v2.createReceiver({ sessionId, epoch,
      nowReceiptClock: () => ({ id: 'iframe-receipt', epoch, value: performance.now(), unit: 'ms', semantics: 'receipt-only', mappedSessionMs: null, mappingErrorMs: null }),
      postReceipt: text => { totals.transportReceipts++; trace('transport-ack-posted'); parent.postMessage(text, '*'); },
      process: async (frame, records) => {
        const out = await rpc('process-frame', { frame, records });
        if (out.status !== 'processed' || out.frontendProcessed !== true || !out.diagnostic || ![0, 1].includes(out.diagnostic.emitted) ||
            !['seeded', 'tracked', 'unknown'].includes(out.diagnostic.state) || typeof out.diagnostic.reason !== 'string' || out.diagnostic.reason.length > 128 ||
            !Number.isSafeInteger(out.diagnostic.observations) || out.diagnostic.observations < 0 || out.diagnostic.observations > 80) throw Error('worker-result-contract');
        await onDiagnostic(out.externalOnly);
        if (out.diagnostic.integrityValid !== true) throw Error('public-finite-clock-gap-emission-integrity');
        totals.frames++; totals.emitted += out.diagnostic.emitted; totals.frontendStates.push(out.diagnostic);
        return { frontendProcessed: true, consumedImuOrdinals: out.consumedImuOrdinals };
      }
    });
    const listener = async event => {
      if (retired || event.source !== parent || typeof event.data !== 'string') return;
      try {
        transaction = JSON.parse(event.data).sequence; trace('iframe-string-received');
        const completion = await receiver.receive(event.data), c = JSON.parse(completion);
        if (retired) throw Error('retired-during-processing');
        totals.completions++; totals.backendConsumedRecords += c.consumedImuOrdinals.length;
        totals.backendUnknownRecords += c.consumptionUnknownOrdinals.length;
        trace('frontend-completion-posted'); parent.postMessage(completion, '*');
      } catch (error) {
        if (!retired) { trace('endpoint-error', { status: 'error' }); parent.postMessage(JSON.stringify({ kind: 'probe-error', reason: String(error.message || error) }), '*'); }
        receiver.close(); close();
      }
    };
    addEventListener('message', listener);
    return { totals,
      flushTrace() {
        if (!retirementWitness || !retired || worker.onmessage !== null || worker.onerror !== null) throw Error('trace-producers-not-quiescent');
        parent.postMessage(JSON.stringify({ kind: 'probe-trace-footer-v1', traceCount }), '*');
      },
      retire() { removeEventListener('message', listener); receiver.close(); close(); },
      async dispose() {
        removeEventListener('message', listener); receiver.close();
        try { if (!retired) {
          const out = await rpc('dispose', {});
          if (out.disposed !== true || !out.hostRetirement || out.hostRetirement.workerTerminationRequired !== true || out.hostRetirement.poisonedAbiReentry !== false || out.hostRetirement.nativeQualified !== false || !['disposed', 'poisoned'].includes(out.hostRetirement.afterState)) throw Error('host-retirement-witness-required');
          retirementWitness = Object.freeze({ ...out.hostRetirement }); totals.hostRetirement = retirementWitness;
        } } finally { close(); }
      }
    };
  } catch (error) { close(); throw error; }
}
