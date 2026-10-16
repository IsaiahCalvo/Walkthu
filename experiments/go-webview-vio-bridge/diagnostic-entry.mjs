// Original MIT. Authored Chromium plumbing probe only; not an Expo/WKWebView substitute.
import { VisualFeatureTracker } from '../visual-features/tracker.js';
import { FeatureObservationAdapter } from '../visual-features/feature-observations.js';
export async function createEndpoint({ hostSource, moduleBase64, files, sessionId, epoch, caseName }) {
  if (!sessionId.startsWith('authored-') || !epoch.startsWith('epoch-')) throw Error('authored-probe-only');
  let transaction = null, traceCount = 0;
  const trace = (stage, fields = {}) => { traceCount++; parent.postMessage(JSON.stringify({ kind: 'probe-trace-v1',
    event: { case: caseName, stage, transaction, rpc: null, action: null, status: null, realm: 'iframe',
      nowMs: performance.now(), timeOrigin: performance.timeOrigin, ...fields } }), '*'); };
  const loop = `let session;self.onmessage=async e=>{const {id,kind,payload,transaction}=e.data;
    const report=(stage,status=null)=>postMessage({trace:{stage,id,transaction,action:kind==='init'?'init':payload.action,status,nowMs:performance.now(),timeOrigin:performance.timeOrigin}});
    report('worker-rpc-begin');try{let result;if(kind==='init'){session=await WalkthuBasaltReactor.create(payload);result={ready:true}}else{result=session.call(payload)}
    report('worker-rpc-end',result.status||'ready');postMessage({id,result})}catch(error){report('worker-rpc-end','error');postMessage({id,error:String(error.message||error)})}};`;

  const url = URL.createObjectURL(new Blob([hostSource, '\n', loop], { type: 'text/javascript' }));
  const worker = new Worker(url); let pending = null, next = 0, retired = false;
  function close() {
    trace('endpoint-retired'); retired = true; worker.terminate(); URL.revokeObjectURL(url);
    if (pending) { clearTimeout(pending.timer); pending.reject(Error('worker-retired')); pending = null; }
  }
  worker.onerror = () => { trace('worker-error', { status: 'error' }); close(); };
  worker.onmessage = ({ data }) => {
    if (data.trace) { const t = data.trace; trace(t.stage, { transaction: t.transaction, rpc: t.id, action: t.action, status: t.status, realm: 'worker', nowMs: t.nowMs, timeOrigin: t.timeOrigin }); return; }
    if (!pending || data.id !== pending.id) { close(); return; }
    const item = pending; pending = null; clearTimeout(item.timer);
    trace('rpc-returned', { rpc: item.id, action: item.action, status: data.error ? 'error' : data.result.status || 'ready' });
    if (data.error) { item.reject(Error(data.error)); close(); } else item.resolve(data.result);
  };
  function rpc(kind, payload) {
    if (retired || pending) return Promise.reject(Error('worker-closed-or-busy'));
    return new Promise((resolve, reject) => {
      const id = next++, timer = setTimeout(() => close(), kind === 'init' ? 5000 : 900);
      const action = kind === 'init' ? 'init' : payload.action;
      pending = { id, resolve, reject, timer, action }; trace('rpc-dispatched', { rpc: id, action }); worker.postMessage({ id, kind, payload, transaction });
    });
  }
  const tracker = new VisualFeatureTracker(), adapter = new FeatureObservationAdapter({ streamId: sessionId });
  const totals = { frames: 0, transportReceipts: 0, completions: 0, emitted: 0, frontendStates: [],
    backendConsumedRecords: 0, backendUnknownRecords: 0, nativeQualifiedPositions: 0 };
  const scope = { source_clock: 'authored-ns', clock_epoch: epoch, frame_epoch: epoch };
  let handle;
  const call = command => rpc('call', { ...command, handle, ...scope });
  try {
    await rpc('init', { module: moduleBase64, files });
    const created = await rpc('call', { action: 'create', mode: 'mono', qualification: 'authored-simulation-only', ...scope });
    if (created.status !== 'created') throw Error('actual-reactor-not-created'); handle = created.handle;
    const receiver = globalThis.GoWebViewVioBridge.createReceiver({ sessionId, epoch,
      nowReceiptClock: () => ({ id: 'iframe-receipt', epoch, value: performance.now(), unit: 'ms', semantics: 'receipt-only', mappedSessionMs: null, mappingErrorMs: null }),
      postReceipt: text => { totals.transportReceipts++; trace('transport-ack-posted'); parent.postMessage(text, '*'); },
      process: async (frame, records) => {
        // This conversion exists ONLY for an explicit authored fixture. Raw clocks stay in records.
        // Production unknown/double clocks are not converted or passed into this ns-only ABI.
        const checkClock = c => { if (c.id !== scope.source_clock || c.epoch !== scope.clock_epoch || c.unit !== 'ns' || c.semantics !== 'acquisition') throw Error('authored-source-clock-scope-required'); };
        checkClock(frame.sourceClock);
        if (frame.frameEpoch !== scope.frame_epoch) throw Error('authored-frame-scope-required');
        const grouped = new Map();
        for (const r of records) {
          checkClock(r.sourceClock);
          const key = r.sourceClock.value;
          if (!grouped.has(key)) grouped.set(key, {});
          if (Object.hasOwn(grouped.get(key), r.signal)) throw Error('authored-duplicate-signal');
          grouped.get(key)[r.signal] = r.vector;
        }
        for (const [source_ns, signals] of grouped) {
          if (!signals.acceleration || !signals.gyroscope) throw Error('authored-paired-imu-required');
          const out = await call({ action: 'imu', source_ns, accel: signals.acceleration, gyro: signals.gyroscope });
          if (out.status !== 'accepted-imu') throw Error('actual-imu-not-accepted');
        }
        transaction = frame.ordinal; trace('jsfeat-begin');
        const result = tracker.accept({ frameId: 'authored-pixel-stream', epoch, imageTransformId: 'authored-packed-identity',
          width: frame.width, height: frame.height, format: 'gray8', data: globalThis.GoWebViewVioBridge.decodeGray8(frame),
          receiptClock: { id: 'synthetic-frontend-envelope', epoch, value: frame.ordinal * 50, unit: 'ms' },
          presentationClock: null, mediaClock: null, captureClock: null, nativeFrameId: null });
        const observations = adapter.accept(result).observations.map(p => [p.featureId, p.x, p.y]);
        trace('jsfeat-end', { status: result.state });
        totals.frontendStates.push({ state: result.state, reason: result.reason, observations: observations.length });
        // The real mono ABI accepts one current camera entry; no right image is invented.
        const camera = await call({ action: 'camera', source_ns: frame.sourceClock.value, capture_id: frame.readbackId,
          observations: [observations], source_valid: true });
        if (camera.status !== 'accepted-camera') throw Error('actual-camera-not-accepted');
        const output = await call({ action: 'pump' });
        if (output.status !== 'emitted' || output.native_qualified_position !== false || output.metric_pose !== null ||
          output.diagnostic_output?.native_qualified_position !== false) throw Error('actual-emission-contract');
        trace('pump-emitted', { status: output.status }); totals.emitted++; totals.frames++;
        // Actual raw-pop watermark, independently from accepted-imu ingestion. No invented complete consumption.
        const watermark = BigInt(output.consumed_imu_ns);
        return { frontendProcessed: true, consumedImuOrdinals: records.filter(r => BigInt(r.sourceClock.value) <= watermark).map(r => r.ordinal) };
      }
    });
    const listener = async event => {
      if (event.source !== parent || typeof event.data !== 'string') return;
      try {
        const packet = JSON.parse(event.data); transaction = packet.sequence; trace('iframe-string-received');
        const completion = await receiver.receive(event.data), c = JSON.parse(completion);
        totals.completions++; totals.backendConsumedRecords += c.consumedImuOrdinals.length;
        totals.backendUnknownRecords += c.consumptionUnknownOrdinals.length;
        trace('frontend-completion-posted'); parent.postMessage(completion, '*');
      } catch (error) { trace('endpoint-error', { status: 'error' }); parent.postMessage(JSON.stringify({ kind: 'probe-error', reason: String(error.message || error) }), '*'); receiver.close(); close(); }
    };
    addEventListener('message', listener);
    return { totals, flushTrace() { parent.postMessage(JSON.stringify({ kind: 'probe-trace-footer-v1', traceCount }), '*'); }, retire() { removeEventListener('message', listener); receiver.close(); close(); }, async dispose() {
      removeEventListener('message', listener); receiver.close();
      try { if (!retired) { await call({ action: 'finish' }); await call({ action: 'destroy' }); } } finally { close(); }
    } };
  } catch (error) { close(); throw error; }
}
