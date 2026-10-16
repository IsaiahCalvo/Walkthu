// Original MIT scheduling glue. Canonical frontend math/identities and existing real reactor are unchanged.
import { VisualFeatureTracker } from '../visual-features/tracker.js';
import { FeatureObservationAdapter } from '../visual-features/feature-observations.js';
export async function create(payload, trace) {
  const { sessionId, epoch, module, files } = payload;
  if (!sessionId.startsWith('authored-') || !epoch.startsWith('epoch-')) throw Error('authored-worker-probe-only');
  const session = await globalThis.WalkthuBasaltReactor.create({ module, files });
  const scope = { source_clock: 'authored-ns', clock_epoch: epoch, frame_epoch: epoch };
  let transaction = null, callId = 0, handle = null, closed = false, busy = false;
  function call(command) {
    const rpc = callId++; trace('kernel-call-begin', { transaction, rpc, action: command.action });
    const value = session.call(command);
    trace('kernel-call-end', { transaction, rpc, action: command.action, status: value.status }); return value;
  }
  const created = call({ action: 'create', mode: 'mono', qualification: 'authored-simulation-only', ...scope });
  if (created.status !== 'created') throw Error('actual-reactor-not-created'); handle = created.handle;
  const command = detail => call({ ...detail, handle, ...scope });
  const tracker = new VisualFeatureTracker(), adapter = new FeatureObservationAdapter({ streamId: sessionId });
  function process(frame, records) {
    if (closed || busy) throw Error('worker-pipeline-closed-or-busy');
    busy = true; transaction = frame.ordinal;
    try {
      const checkClock = c => { if (c.id !== scope.source_clock || c.epoch !== scope.clock_epoch || c.unit !== 'ns' || c.semantics !== 'acquisition') throw Error('authored-source-clock-scope-required'); };
      checkClock(frame.sourceClock); if (frame.frameEpoch !== scope.frame_epoch) throw Error('authored-frame-scope-required');
      const grouped = new Map();
      for (const r of records) {
        checkClock(r.sourceClock); const key = r.sourceClock.value;
        if (!grouped.has(key)) grouped.set(key, {});
        if (Object.hasOwn(grouped.get(key), r.signal)) throw Error('authored-duplicate-signal');
        grouped.get(key)[r.signal] = r.vector;
      }
      for (const [source_ns, signals] of grouped) {
        if (!signals.acceleration || !signals.gyroscope) throw Error('authored-paired-imu-required');
        if (command({ action: 'imu', source_ns, accel: signals.acceleration, gyro: signals.gyroscope }).status !== 'accepted-imu') throw Error('actual-imu-not-accepted');
      }
      trace('jsfeat-begin', { transaction });
      const result = tracker.accept({ frameId: 'authored-pixel-stream', epoch, imageTransformId: 'authored-packed-identity',
        width: frame.width, height: frame.height, format: 'gray8', data: globalThis.GoWebViewVioBridge.decodeGray8(frame),
        receiptClock: { id: 'synthetic-frontend-envelope', epoch, value: frame.ordinal * 50, unit: 'ms' },
        presentationClock: null, mediaClock: null, captureClock: null, nativeFrameId: null });
      const observations = adapter.accept(result).observations.map(p => [p.featureId, p.x, p.y]);
      trace('jsfeat-end', { transaction, status: result.state });
      if (command({ action: 'camera', source_ns: frame.sourceClock.value, capture_id: frame.readbackId,
        observations: [observations], source_valid: true }).status !== 'accepted-camera') throw Error('actual-camera-not-accepted');
      const output = command({ action: 'pump' });
      if (output.status !== 'emitted' || output.native_qualified_position !== false || output.metric_pose !== null ||
          output.diagnostic_output?.native_qualified_position !== false) throw Error('actual-emission-contract');
      trace('pump-emitted', { transaction, status: output.status });
      const watermark = BigInt(output.consumed_imu_ns);
      return { frontendProcessed: true, consumedImuOrdinals: records.filter(r => BigInt(r.sourceClock.value) <= watermark).map(r => r.ordinal),
        diagnostic: { state: result.state, reason: result.reason, observations: observations.length, emitted: 1 } };
    } catch (error) { closed = true; throw error; }
    finally { busy = false; }
  }
  function dispose() {
    if (busy) { closed = true; throw Error('worker-pipeline-busy-retire-required'); }
    if (closed) return { disposed: true };
    try { command({ action: 'finish' }); command({ action: 'destroy' }); }
    finally { closed = true; session.dispose(); }
    return { disposed: true };
  }
  return Object.freeze({ process, dispose });
}
