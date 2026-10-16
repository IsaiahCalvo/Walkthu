/* Original Walkthu MIT protocol glue. No camera, native, WebView or WASM code runs on load.
 * Browser: load the unchanged GoVioContract first. Node controls require it by exact relative path.
 * Acknowledgements are conditional callback attestations, never acquisition/calibration evidence. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../go-vio-runtime/contract.cjs'));
  else root.GoWebViewVioBridge = factory(root.GoVioContract);
})(globalThis, function makeBridge(imuContract, version) {
  'use strict';
  if (version === undefined) version = 1;
  const originalContract = imuContract;
  if (version === 2) imuContract = imuContract.v2;
  const LIMITS = Object.freeze({ width: 512, height: 480, pixels: 245760, textChars: 524288, imuRecords: version === 1 ? 16 : 64, ackDeadlineMs: 1000 });
  const fail = reason => { throw Error(reason); };
  const exact = (v, keys) => v && typeof v === 'object' && !Array.isArray(v) &&
    Reflect.ownKeys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
  const id = v => typeof v === 'string' && /^[\x21-\x7e]{1,128}$/.test(v);
  const ordinal = v => Number.isSafeInteger(v) && v >= 0;
  const numeric = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= Number.MAX_SAFE_INTEGER;
  const freeze = v => { if (v && typeof v === 'object') { Object.values(v).forEach(freeze); Object.freeze(v); } return v; };
  const clone = v => JSON.parse(JSON.stringify(v));
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function clock(v, receipt = false) {
    if (!exact(v, ['id', 'epoch', 'value', 'unit', 'semantics', 'mappedSessionMs', 'mappingErrorMs']) ||
        !id(v.id) || !id(v.epoch) || v.mappedSessionMs !== null || v.mappingErrorMs !== null) return false;
    if (receipt) return v.unit === 'ms' && v.semantics === 'receipt-only' && (v.value === null || numeric(v.value));
    if (!['acquisition', 'receipt-only', 'unknown'].includes(v.semantics)) return false;
    if (v.unit === 'unknown') return v.value === null;
    return ['s', 'ms', 'ns'].includes(v.unit) && (v.value === null || (v.unit === 'ns' ?
      typeof v.value === 'string' && /^(0|[1-9][0-9]{0,23})$/.test(v.value) : numeric(v.value)));
  }
  function base64(text, bytes) {
    if (typeof text !== 'string' || text.length !== 4 * Math.ceil(bytes / 3) ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text)) return false;
    const padding = bytes % 3 === 0 ? 0 : 3 - bytes % 3;
    if ((text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0) !== padding) return false;
    return !padding || (alphabet.indexOf(text[text.length - padding - 1]) & (padding === 2 ? 15 : 3)) === 0;
  }
  function frame(v) {
    if (!exact(v, ['ordinal', 'readbackId', 'sourceFrameId', 'frameEpoch', 'width', 'height', 'format', 'base64',
      'sourceClock', 'receiptClock', 'pixelTransform', 'calibration', 'captureQualification']) || !ordinal(v.ordinal) ||
      !id(v.readbackId) || v.sourceFrameId !== null || !id(v.frameEpoch) ||
      !Number.isSafeInteger(v.width) || v.width < 1 || v.width > LIMITS.width ||
      !Number.isSafeInteger(v.height) || v.height < 1 || v.height > LIMITS.height || v.width * v.height > LIMITS.pixels ||
      v.format !== 'gray8' || !base64(v.base64, v.width * v.height) || !clock(v.sourceClock) || !clock(v.receiptClock, true) ||
      v.pixelTransform !== null || v.calibration !== null || v.captureQualification !== 'unknown') fail('bridge-frame-contract');
  }
  function validate(v) {
    if (!imuContract || !exact(v, ['kind', 'sessionId', 'epoch', 'sequence', 'frame', 'imu']) ||
        v.kind !== 'go-vio-frame-imu-v' + version || !id(v.sessionId) || !id(v.epoch) || !ordinal(v.sequence)) fail('bridge-envelope-contract');
    frame(v.frame);
    // Canonical IMU contract validates every source clock, unit, vector, ordinal and missing native build.
    const imuText = imuContract.encode(v.imu);
    if (v.imu.sessionId !== v.sessionId || v.imu.epoch !== v.epoch || v.imu.sequence !== v.sequence) fail('bridge-imu-scope');
    return imuText;
  }
  function encode(v) { validate(v); const text = JSON.stringify(v); if (text.length > LIMITS.textChars) fail('bridge-text-cap'); return text; }
  function decode(text) {
    if (typeof text !== 'string' || text.length > LIMITS.textChars) fail('bridge-text-cap');
    const packet = JSON.parse(text); validate(packet); return packet;
  }
  function decodeGray8(f) {
    frame(f); const bytes = new Uint8Array(f.width * f.height); let out = 0;
    for (let i = 0; i < f.base64.length; i += 4) {
      const a = alphabet.indexOf(f.base64[i]), b = alphabet.indexOf(f.base64[i + 1]);
      const c = alphabet.indexOf(f.base64[i + 2]), d = alphabet.indexOf(f.base64[i + 3]);
      bytes[out++] = (a << 2) | (b >> 4);
      if (out < bytes.length) bytes[out++] = (b << 4) | (c >> 2);
      if (out < bytes.length) bytes[out++] = (c << 6) | d;
    }
    return bytes;
  }
  const scope = (sessionId, epoch) => { if (!id(sessionId) || !id(epoch)) fail('bridge-options'); };
  /** Caller must close on navigation/process termination/background/source-context reset.
   * postText maps to WebView.ref.postMessage(text), not string interpolation/eval. */
  function createSender({ sessionId, epoch, postText, nowMs }) {
    scope(sessionId, epoch); if (typeof postText !== 'function' || typeof nowMs !== 'function') fail('bridge-options');
    let pending = null, closed = false, sequence = -1, previousNow = null;
    const retire = () => { closed = true; pending = null; };
    function now() {
      const n = nowMs(); if (!numeric(n) || (previousNow !== null && n < previousNow)) { retire(); fail('bridge-receipt-clock-reset'); }
      previousNow = n; return n;
    }
    function checkTimeout() {
      if (closed) fail('bridge-closed');
      if (pending && now() >= pending.deadline) { retire(); fail('bridge-ack-timeout-reset-required'); }
    }
    return Object.freeze({ close: retire, checkTimeout,
      send(packet) {
        checkTimeout(); if (pending) fail('bridge-backpressure-no-queue');
        const text = encode(packet);
        if (packet.sessionId !== sessionId || packet.epoch !== epoch || packet.sequence !== sequence + 1) fail('bridge-send-scope-or-sequence');
        const snapshot = decode(text); sequence = snapshot.sequence;
        pending = { packet: snapshot, deadline: now() + LIMITS.ackDeadlineMs, received: false };
        // Commit before crossing native boundary: throw/unknown delivery poisons this epoch.
        try { postText(text); } catch (error) { retire(); throw error; }
        return Object.freeze({ stage: 'posted-only', sequence, nativeQualified: false, metricPose: null });
      },
      acknowledge(text) {
        checkTimeout(); if (!pending) { retire(); fail('bridge-unsolicited-ack'); }
        try {
          if (typeof text !== 'string' || text.length > 4096) fail('bridge-ack-cap');
          const ack = JSON.parse(text), p = pending.packet;
          if (!exact(ack, ['kind', 'sessionId', 'epoch', 'sequence', 'frameOrdinal', 'stage']) ||
            ack.kind !== 'go-vio-bridge-ack-v' + version || ack.sessionId !== sessionId || ack.epoch !== epoch ||
            ack.sequence !== p.sequence || ack.frameOrdinal !== p.frame.ordinal || ack.stage !== 'transport-received' ||
            pending.received) fail('bridge-ack-contract');
          pending.received = true; return freeze(ack); // Receipt does NOT release the outstanding frame.
        } catch (error) { retire(); throw error; }
      },
      complete(text) {
        checkTimeout(); if (!pending) { retire(); fail('bridge-unsolicited-completion'); }
        try {
          if (typeof text !== 'string' || text.length > 4096) fail('bridge-completion-cap');
          const c = JSON.parse(text), p = pending.packet;
          if (!exact(c, ['kind', 'sessionId', 'epoch', 'sequence', 'frameOrdinal', 'stage', 'consumedImuOrdinals',
            'consumptionUnknownOrdinals', 'backendConsumption', 'nativeQualified', 'metricPose', 'acquisitionTimeAlignment']) ||
            c.kind !== 'go-vio-bridge-completion-v' + version || !pending.received || c.sessionId !== sessionId || c.epoch !== epoch ||
            c.sequence !== p.sequence || c.frameOrdinal !== p.frame.ordinal || c.stage !== 'frontend-processed-callback-attestation' ||
            c.nativeQualified !== false || c.metricPose !== null || c.acquisitionTimeAlignment !== 'unknown' ||
            !Array.isArray(c.consumedImuOrdinals) || !Array.isArray(c.consumptionUnknownOrdinals) ||
            c.consumedImuOrdinals.length > p.imu.records.length || c.consumptionUnknownOrdinals.length > p.imu.records.length) fail('bridge-completion-contract');
          const ids = [...c.consumedImuOrdinals, ...c.consumptionUnknownOrdinals];
          if (ids.length !== p.imu.records.length || new Set(ids).size !== ids.length ||
            !ids.every(n => ordinal(n) && p.imu.records.some(r => r.ordinal === n)) ||
            c.backendConsumption !== (c.consumedImuOrdinals.length ? 'callback-attested-subset' : 'unknown')) fail('bridge-consumption-partition');
          pending = null; return freeze(c);
        } catch (error) { retire(); throw error; }
      }
    });
  }
  /** No backend is loaded here. process(frame, records) must explicitly attest frontend
   * completion and ONLY actual backend-consumed IMU ordinals; return [] if unknown.
   * Freshness, pairing, transforms/calibration and kernel clock conversion remain blocked. */
  function createReceiver({ sessionId, epoch, process, nowReceiptClock, postReceipt }) {
    scope(sessionId, epoch); if (typeof process !== 'function' || typeof postReceipt !== 'function') fail('bridge-options');
    let closed = false, busy = false, activeFrame = null, processed = false, previous = null;
    const gate = imuContract.createConsumptionGate({ sessionId, epoch, nowReceiptClock,
      consume: async records => {
        const outcome = await process(activeFrame, records);
        if (!exact(outcome, ['frontendProcessed', 'consumedImuOrdinals']) || outcome.frontendProcessed !== true) fail('bridge-frontend-not-processed');
        processed = true; return outcome.consumedImuOrdinals;
      }
    });
    function close() { closed = true; gate.close(); activeFrame = null; }
    return Object.freeze({ close,
      async receive(text) {
        if (closed) fail('bridge-closed'); if (busy) fail('bridge-backpressure-no-queue');
        const packet = decode(text);
        if (packet.sessionId !== sessionId || packet.epoch !== epoch) fail('bridge-receive-scope');
        if (packet.sequence !== (previous ? previous.sequence + 1 : 0)) { close(); fail('bridge-receive-sequence'); }
        const f = packet.frame, context = JSON.stringify([f.frameEpoch, f.sourceClock.id, f.sourceClock.epoch, f.sourceClock.unit, f.sourceClock.semantics, f.width, f.height, f.format]);
        if (previous && (context !== previous.context || f.ordinal <= previous.ordinal)) { close(); fail('bridge-frame-context-or-ordinal-reset'); }
        if (previous && previous.value !== null && f.sourceClock.value !== null) {
          const a = f.sourceClock.value, b = previous.value;
          const increasing = typeof a === typeof b && (typeof a === 'string' ? a.length > b.length || (a.length === b.length && a > b) : a > b);
          if (!increasing) { close(); fail('bridge-frame-clock-reset'); }
        }
        previous = { context, sequence: packet.sequence, ordinal: f.ordinal, value: f.sourceClock.value === null ? previous?.value ?? null : f.sourceClock.value };
        busy = true; activeFrame = freeze(clone(f)); processed = false;
        try {
          postReceipt(JSON.stringify({ kind: 'go-vio-bridge-ack-v' + version, sessionId, epoch, sequence: packet.sequence, frameOrdinal: f.ordinal, stage: 'transport-received' }));
          if (closed) fail('bridge-closed-during-receipt');
          const result = await gate.receive(imuContract.encode(packet.imu));
          if (closed || !processed || !result.ok) fail('bridge-processing-failed-reset-required');
          return JSON.stringify({ kind: 'go-vio-bridge-completion-v' + version, sessionId, epoch, sequence: packet.sequence,
            frameOrdinal: f.ordinal, stage: 'frontend-processed-callback-attestation',
            consumedImuOrdinals: result.consumed.map(r => r.ordinal),
            consumptionUnknownOrdinals: result.consumptionUnknownOrdinals, backendConsumption: result.consumed.length ? 'callback-attested-subset' : 'unknown', nativeQualified: false, metricPose: null, acquisitionTimeAlignment: 'unknown' });
        } catch (error) { close(); throw error; }
        finally { busy = false; activeFrame = null; }
      }
    });
  }
  const api = { protocolVersion: version, LIMITS, encode, decode, decodeGray8, createSender, createReceiver };
  if (version === 1) api.v2 = makeBridge(originalContract, 2);
  return Object.freeze(api);
});
