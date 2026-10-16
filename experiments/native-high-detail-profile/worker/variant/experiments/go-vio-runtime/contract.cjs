/* Original Walkthu metadata/IMU contract. Transport remains Expo DOM/native actions or WebView strings. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GoVioContract = factory();
})(globalThis, function makeContract(version) {
  'use strict';
  if (version === undefined) version = 1;
  const LIMITS = Object.freeze({ textChars: version === 1 ? 32768 : 131072, records: version === 1 ? 16 : 64, idChars: 128, vectorMagnitude: 1000000 });
  const object = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const exact = (v, keys) => object(v) && Reflect.ownKeys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
  const id = v => typeof v === 'string' && v.length > 0 && v.length <= LIMITS.idChars && /^[\x21-\x7e]+$/.test(v);
  const index = v => Number.isSafeInteger(v) && v >= 0;
  const dense = v => Array.isArray(v) && Reflect.ownKeys(v).length === v.length + 1 && Array.from({ length: v.length }, (_, i) => Object.hasOwn(v, i)).every(Boolean);
  const number = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= Number.MAX_SAFE_INTEGER;
  const clone = v => JSON.parse(JSON.stringify(v));
  function clock(v, receipt = false) {
    if (!exact(v, ['id', 'epoch', 'value', 'unit', 'semantics', 'mappedSessionMs', 'mappingErrorMs']) || !id(v.id) || !id(v.epoch) ||
        v.mappedSessionMs !== null || v.mappingErrorMs !== null) return false;
    if (receipt) return v.unit === 'ms' && v.semantics === 'receipt-only' && (v.value === null || number(v.value));
    if (!['acquisition', 'receipt-only', 'unknown'].includes(v.semantics)) return false;
    if (v.unit === 'unknown') return v.value === null;
    if (!['s', 'ms', 'ns'].includes(v.unit)) return false;
    if (v.value === null) return true;
    return v.unit === 'ns' ? typeof v.value === 'string' && /^(0|[1-9][0-9]{0,23})$/.test(v.value) : number(v.value);
  }
  function validate(packet) {
    if (!exact(packet, ['kind', 'sessionId', 'epoch', 'sequence', 'records']) || packet.kind !== 'vio-imu-input-v' + version ||
        !id(packet.sessionId) || !id(packet.epoch) || !index(packet.sequence) || !Array.isArray(packet.records) ||
        packet.records.length < 1 || packet.records.length > LIMITS.records || !dense(packet.records)) return false;
    let last = -1;
    return packet.records.every(r => {
      if (!exact(r, ['ordinal', 'signal', 'sourceFrameId', 'sourceClock', 'receiptClock', 'vector', 'unit', 'gravityIncluded', 'nativeBuildId']) ||
          !index(r.ordinal) || r.ordinal <= last || !['acceleration', 'gyroscope'].includes(r.signal) ||
          !(r.sourceFrameId === null || id(r.sourceFrameId)) || !clock(r.sourceClock) || !clock(r.receiptClock, true) ||
          !Array.isArray(r.vector) || r.vector.length !== 3 || !dense(r.vector) || !r.vector.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= LIMITS.vectorMagnitude) ||
          r.unit !== (r.signal === 'acceleration' ? 'm/s2' : 'rad/s') ||
          !(r.gravityIncluded === null || typeof r.gravityIncluded === 'boolean') ||
          (r.signal === 'gyroscope' && r.gravityIncluded !== null) || r.nativeBuildId !== null) return false;
      last = r.ordinal; return true;
    });
  }
  function decode(text) {
    if (typeof text !== 'string' || text.length > LIMITS.textChars) throw Error('bridge-size-or-type');
    const packet = JSON.parse(text);
    if (!validate(packet)) throw Error('bridge-input-contract');
    return packet;
  }
  function encode(packet) {
    if (!validate(packet)) throw Error('bridge-input-contract');
    const text = JSON.stringify(packet);
    if (text.length > LIMITS.textChars) throw Error('bridge-size-or-type');
    return text;
  }
  function freeze(value) {
    if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
    return value;
  }
  function lessOrEqual(a, b) {
    if (typeof a !== typeof b) throw Error('source-clock-representation-change');
    if (typeof a === 'string') return a.length < b.length || (a.length === b.length && a <= b);
    return a <= b;
  }
  /** One bounded transaction, no queue. Ingestion never stands in for actual backend consumption. */
  function createConsumptionGate({ sessionId, epoch, consume, nowReceiptClock }) {
    if (!id(sessionId) || !id(epoch) || typeof consume !== 'function' || typeof nowReceiptClock !== 'function') throw Error('bridge-options');
    let closed = false, busy = false, sequence = -1, ordinal = -1;
    const source = { acceleration: null, gyroscope: null };
    const fail = (reason, state = 'unknown') => ({ ok: false, state, reason, metricPose: null });
    return {
      close() { closed = true; },
      async receive(text) {
        if (closed) return fail('bridge-closed');
        if (busy) return fail('bridge-backpressure-no-queue');
        let packet, receipt;
        try {
          packet = decode(text); const rawReceipt = nowReceiptClock();
          if (!clock(rawReceipt, true)) throw Error('bridge-receipt-clock');
          // Own the validated primitive clock fields; a provider may reuse its mutable receipt object.
          receipt = { id: rawReceipt.id, epoch: rawReceipt.epoch, value: rawReceipt.value, unit: rawReceipt.unit,
            semantics: rawReceipt.semantics, mappedSessionMs: null, mappingErrorMs: null };
        }
        catch { return fail('bridge-invalid-input-or-receipt', 'failed'); }
        if (packet.sessionId !== sessionId || packet.epoch !== epoch) return fail('bridge-session-or-epoch');
        if (packet.sequence <= sequence || packet.records[0].ordinal <= ordinal) return fail('bridge-input-replayed');
        const next = { ...source };
        try {
          for (const r of packet.records) {
            const key = JSON.stringify([r.sourceClock.id, r.sourceClock.epoch, r.sourceClock.unit, r.sourceClock.semantics, r.sourceFrameId]);
            const prior = next[r.signal];
            if (prior && prior.key !== key) throw Error('source-context-change-needs-new-bridge-epoch');
            if (prior && prior.value !== null && r.sourceClock.value !== null && lessOrEqual(r.sourceClock.value, prior.value)) throw Error('source-clock-rollback-or-duplicate');
            next[r.signal] = { key, value: r.sourceClock.value === null ? prior?.value ?? null : r.sourceClock.value };
          }
        } catch { return fail('bridge-source-context-or-clock-loss'); }
        // Commit ingestion before the backend call: failures may have partial side effects, so retries are not silently replayed.
        sequence = packet.sequence; ordinal = packet.records.at(-1).ordinal;
        Object.assign(source, next); busy = true;
        freeze(packet); freeze(receipt);
        try {
          const consumedOrdinals = await consume(packet.records);
          if (closed) return fail('bridge-closed-during-consumption');
          if (!Array.isArray(consumedOrdinals) || consumedOrdinals.length > packet.records.length || !dense(consumedOrdinals) ||
              new Set(consumedOrdinals).size !== consumedOrdinals.length ||
              !consumedOrdinals.every(value => index(value) && packet.records.some(r => r.ordinal === value))) return fail('bridge-invalid-consumption-attestation', 'failed');
          const consumed = packet.records.filter(r => consumedOrdinals.includes(r.ordinal)).map(r => ({ ordinal: r.ordinal, signal: r.signal,
            sourceFrameId: r.sourceFrameId, sourceClock: clone(r.sourceClock) }));
          return { ok: true, state: 'conditional-consumption-attestation', kind: 'vio-consumed-v' + version, sessionId, epoch, sequence,
            ingestedThrough: ordinal, bridgeReceiptClock: clone(receipt), consumed,
            consumptionUnknownOrdinals: packet.records.filter(r => !consumedOrdinals.includes(r.ordinal)).map(r => r.ordinal),
            acquisitionTimeAlignment: 'unknown', nativeBuildId: null, metricPose: null };
        } catch { return fail(closed ? 'bridge-closed-during-consumption' : 'bridge-backend-failed', 'failed'); }
        finally { busy = false; }
      },
    };
  }
  // Authored WAT: (module (func (export "add") (param i32 i32) (result i32) local.get 0 local.get 1 i32.add))
  const WASM_ADD = [0,97,115,109,1,0,0,0,1,7,1,96,2,127,127,1,127,3,2,1,0,7,7,1,3,97,100,100,0,0,10,9,1,7,0,32,0,32,1,106,11];
  async function probeWasm(host = globalThis) {
    if (!host.WebAssembly || typeof host.WebAssembly.instantiate !== 'function') return { state: 'unsupported', reason: 'wasm-global-unavailable', result: null };
    try { const { instance } = await host.WebAssembly.instantiate(new Uint8Array(WASM_ADD));
      const result = instance.exports.add(20, 22);
      return { state: result === 42 ? 'available' : 'failed', reason: 'authored-i32-add-only', result };
    } catch { return { state: 'failed', reason: 'wasm-compile-or-execute-failed', result: null }; }
  }
  const api = { protocolVersion: version, LIMITS, encode, decode, createConsumptionGate, probeWasm, WASM_ADD: Object.freeze(WASM_ADD) };
  if (version === 1) api.v2 = makeContract(2);
  return Object.freeze(api);
});
