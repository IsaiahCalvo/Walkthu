// Authored UNRUN lifecycle controls using the ACTUAL iframe entry with a fake Worker only.
// This tests cancellation/ownership, not frontend/kernel math. Browser candidates always use real Worker/WASM.
const test = require('node:test'), assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const bridge = require('./bridge.cjs');
async function setup() {
  const saved = Object.fromEntries(['Worker', 'parent', 'addEventListener', 'removeEventListener', 'GoWebViewVioBridge'].map(k => [k, globalThis[k]]));
  const messages = [], workers = []; let listener = null;
  globalThis.parent = { postMessage: text => messages.push(JSON.parse(text)) };
  globalThis.addEventListener = (name, fn) => { if (name === 'message') listener = fn; };
  globalThis.removeEventListener = (name, fn) => { if (name === 'message' && listener === fn) listener = null; };
  globalThis.GoWebViewVioBridge = bridge;
  globalThis.Worker = class {
    constructor() { this.onmessage = null; this.onerror = null; this.terminated = false; workers.push(this); }
    postMessage({ id, kind }) {
      this.lastPosted = { id, kind };
      if (kind === 'init') queueMicrotask(() => this.onmessage?.({ data: { id, result: { status: 'ready' } } }));
      // process-frame deliberately remains pending until cancellation, with no fake numerical result.
    }
    terminate() { assert.equal(this.onmessage, null); assert.equal(this.onerror, null); this.terminated = true; }
  };
  const { createEndpoint } = await import(pathToFileURL(path.join(__dirname, 'worker-entry.mjs')).href);
  const endpoint = await createEndpoint({ hostSource: '', workerFrontendSource: '', imuContractSource: '', bridgeSource: '',
    moduleBase64: '', files: {}, sessionId: 'authored-test', epoch: 'epoch-test', caseName: 'nominal' });
  return { endpoint, worker: workers[0], messages, receive: text => listener({ source: globalThis.parent, data: text }),
    restore() { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } } };
}
function packet() {
  const clock = { id: 'authored-ns', epoch: 'epoch-test', value: '1000000000', unit: 'ns', semantics: 'acquisition', mappedSessionMs: null, mappingErrorMs: null };
  const receipt = { ...clock, id: 'receipt', value: 1, unit: 'ms', semantics: 'receipt-only' };
  return bridge.encode({ kind: 'go-vio-frame-imu-v1', sessionId: 'authored-test', epoch: 'epoch-test', sequence: 0,
    frame: { ordinal: 0, readbackId: 'readback-0', sourceFrameId: null, frameEpoch: 'epoch-test', width: 2, height: 2,
      format: 'gray8', base64: 'AAECAw==', sourceClock: clock, receiptClock: receipt, pixelTransform: null, calibration: null, captureQualification: 'unknown' },
    imu: { kind: 'vio-imu-input-v1', sessionId: 'authored-test', epoch: 'epoch-test', sequence: 0,
      records: [{ ordinal: 0, signal: 'gyroscope', sourceFrameId: null, sourceClock: clock, receiptClock: receipt,
        vector: [0, 0, 0], unit: 'rad/s', gravityIncluded: null, nativeBuildId: null }] } });
}
test('retirement detaches handlers before terminate and footer is forwarded-stream only', async () => {
  const q = await setup(); try {
    assert.throws(() => q.endpoint.flushTrace(), /quiescent/); q.endpoint.retire();
    q.endpoint.flushTrace(); assert.equal(q.worker.terminated, true);
    assert.equal(q.messages.at(-1).kind, 'probe-trace-footer-v1');
    assert.equal(q.messages.at(-1).traceCount, q.messages.filter(m => m.kind === 'probe-trace-v1').length);
  } finally { q.endpoint.retire(); q.restore(); }
});
test('already queued callback after retirement cannot forward a stale result or trace', async () => {
  const q = await setup(); try {
    const queued = q.worker.onmessage; q.endpoint.retire(); const count = q.messages.length;
    queued({ data: { trace: { stage: 'worker-rpc-end' } } });
    queued({ data: { id: 0, result: { status: 'processed' } } });
    assert.equal(q.messages.length, count); q.endpoint.flushTrace();
  } finally { q.endpoint.retire(); q.restore(); }
});
test('pending frontend cancellation cannot turn receipt into completion or consumption', async () => {
  const q = await setup(); try {
    const task = q.receive(packet());
    assert.equal(q.messages.filter(m => m.kind === 'go-vio-bridge-ack-v1').length, 1);
    q.endpoint.retire(); await task;
    assert.equal(q.messages.filter(m => m.kind === 'go-vio-bridge-completion-v1').length, 0);
    q.endpoint.flushTrace();
  } finally { q.endpoint.retire(); q.restore(); }
});

test('actual late process reply cannot win against a delayed900ms timer', async () => {
  const q = await setup(); try {
    const queued = q.worker.onmessage, task = q.receive(packet());
    assert.equal(q.worker.lastPosted.kind, 'process-frame');
    // Authored fault injection only: real unscaled Node performance clock, delay timer service.
    const until = performance.now() + 915; while (performance.now() < until) {}
    queued({ data: { id: q.worker.lastPosted.id, result: { status: 'processed', frontendProcessed: true,
      consumedImuOrdinals: [], diagnostic: { state: 'seeded', reason: 'authored-lifecycle-only', observations: 0, emitted: 1 } } } });
    await task;
    assert.equal(q.worker.terminated, true);
    assert.ok(q.messages.some(m => m.kind === 'probe-trace-v1' && m.event.stage === 'rpc-deadline'));
    assert.equal(q.messages.filter(m => m.kind === 'go-vio-bridge-completion-v1').length, 0);
    q.endpoint.flushTrace();
  } finally { q.endpoint.retire(); q.restore(); }
});
