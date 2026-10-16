// Authored source only: NOT RUN during this investigation. Future lease: node --test this file.
const test = require('node:test');
const assert = require('node:assert/strict');
const bridge = require('./bridge.cjs');
const sourceClock = (value = null, unit = 'unknown', semantics = 'unknown') => ({
  id: 'raw-source', epoch: 'source-1', value, unit, semantics, mappedSessionMs: null, mappingErrorMs: null });
const receiptClock = () => ({ ...sourceClock(4, 'ms', 'receipt-only'), id: 'receipt' });
function packet(sequence = 0) {
  return { kind: 'go-vio-frame-imu-v1', sessionId: 'session', epoch: 'epoch', sequence,
    frame: { ordinal: sequence, readbackId: `readback-${sequence}`, sourceFrameId: null, frameEpoch: 'pixels-1',
      width: 2, height: 2, format: 'gray8', base64: 'AAECAw==', sourceClock: sourceClock(), receiptClock: receiptClock(),
      pixelTransform: null, calibration: null, captureQualification: 'unknown' },
    imu: { kind: 'vio-imu-input-v1', sessionId: 'session', epoch: 'epoch', sequence,
      records: [{ ordinal: sequence, signal: 'gyroscope', sourceFrameId: null, sourceClock: sourceClock(sequence + .125, 's', 'acquisition'),
        receiptClock: receiptClock(), vector: [1, 2, 3], unit: 'rad/s', gravityIncluded: null, nativeBuildId: null }] } };
}
function pair(process = async () => ({ frontendProcessed: true, consumedImuOrdinals: [] })) {
  let text, now = 0, ack;
  const sender = bridge.createSender({ sessionId: 'session', epoch: 'epoch', postText: v => { text = v; }, nowMs: () => now });
  const receiver = bridge.createReceiver({ sessionId: 'session', epoch: 'epoch', process, nowReceiptClock: receiptClock,
    postReceipt: v => { ack = sender.acknowledge(v); } });
  return { sender, receiver, text: () => text, ack: () => ack, tick: n => { now = n; } };
}
test('roundtrip preserves source fields exactly and decodes owned gray8', () => {
  const p = packet(); p.imu.records[0].sourceClock = sourceClock('9007199254740993', 'ns', 'acquisition');
  assert.deepEqual(bridge.decode(bridge.encode(p)), p);
  assert.deepEqual([...bridge.decodeGray8(p.frame)], [0, 1, 2, 3]);
});
test('receipt is transport only, completion and backend unknown are separate', async () => {
  let release; const q = pair(() => new Promise(r => { release = r; }));
  q.sender.send(packet()); const completing = q.receiver.receive(q.text());
  assert.equal(q.ack().stage, 'transport-received'); assert.equal('consumedImuOrdinals' in q.ack(), false);
  assert.throws(() => q.sender.send(packet(1)), /backpressure/);
  release({ frontendProcessed: true, consumedImuOrdinals: [] });
  const c = q.sender.complete(await completing);
  assert.equal(c.backendConsumption, 'unknown'); assert.deepEqual(c.consumptionUnknownOrdinals, [0]);
  assert.equal(c.metricPose, null); assert.equal(c.nativeQualified, false);
  q.sender.send(packet(1)); q.sender.close(); q.receiver.close();
});
test('only explicit callback subset becomes conditional consumed ordinals', async () => {
  const q = pair(async (_frame, rows) => ({ frontendProcessed: true, consumedImuOrdinals: [rows[0].ordinal] }));
  q.sender.send(packet()); const c = q.sender.complete(await q.receiver.receive(q.text()));
  assert.equal(c.backendConsumption, 'callback-attested-subset'); assert.deepEqual(c.consumedImuOrdinals, [0]);
});
test('realistic 512x384 frame fits frozen transport bound', () => {
  const p = packet(); Object.assign(p.frame, { width: 512, height: 384, base64: 'AAAA'.repeat(65536) });
  assert.ok(bridge.encode(p).length < 512 * 1024);
});
test('oversize, malformed padding, sparse IMU and forged calibration fail', () => {
  for (const edit of [p => { p.frame.width = 513; }, p => { p.frame.base64 = 'AAECAx=='; },
    p => { p.imu.records = Array(1); }, p => { p.frame.calibration = {}; }, p => { p.frame.sourceFrameId = 'invented'; }]) {
    const p = packet(); edit(p); assert.throws(() => bridge.encode(p));
  }
});
test('native throw delivery unknown poisons sender epoch', () => {
  const s = bridge.createSender({ sessionId: 'session', epoch: 'epoch', postText() { throw Error('delivery-unknown'); }, nowMs: () => 1 });
  assert.throws(() => s.send(packet()), /delivery-unknown/); assert.throws(() => s.send(packet()), /closed/);
});
test('timeout and clock reset retire rather than retry', () => {
  const q = pair(); q.sender.send(packet()); q.tick(1000);
  assert.throws(() => q.sender.checkTimeout(), /timeout/); assert.throws(() => q.sender.send(packet(1)), /closed/);
  const r = pair(); r.tick(5); r.sender.send(packet()); r.tick(4); assert.throws(() => r.sender.checkTimeout(), /clock-reset/);
});
test('wrong epoch/replayed ACK retires sender', async () => {
  const q = pair(); q.sender.send(packet()); const completion = await q.receiver.receive(q.text());
  assert.throws(() => q.sender.acknowledge(JSON.stringify(q.ack())), /ack-contract/);
  assert.throws(() => q.sender.complete(completion), /closed/);
});
test('backend failure and close during work never emit completion', async () => {
  const q = pair(async () => { throw Error('kernel'); }); q.sender.send(packet());
  await assert.rejects(q.receiver.receive(q.text()), /processing-failed/);
  await assert.rejects(q.receiver.receive(q.text()), /closed/);
  let release; const r = pair(() => new Promise(resolve => { release = resolve; })); r.sender.send(packet());
  const task = r.receiver.receive(r.text()); r.receiver.close(); release({ frontendProcessed: true, consumedImuOrdinals: [] });
  await assert.rejects(task); r.sender.close();
});
test('changed frame/source context retires receiver', async () => {
  const q = pair(); q.sender.send(packet()); q.sender.complete(await q.receiver.receive(q.text()));
  const p = packet(1); p.frame.frameEpoch = 'changed'; q.sender.send(p);
  await assert.rejects(q.receiver.receive(q.text()), /context/); q.sender.close();
});
test('invented consumed ordinal is rejected and receiver retired', async () => {
  const q = pair(async () => ({ frontendProcessed: true, consumedImuOrdinals: [99] })); q.sender.send(packet());
  await assert.rejects(q.receiver.receive(q.text()), /processing-failed/);
});
test('unchanged repeated pixels are transported without a freshness claim', async () => {
  const q = pair(); q.sender.send(packet()); q.sender.complete(await q.receiver.receive(q.text()));
  const p = packet(1); assert.equal(p.frame.base64, packet().frame.base64); q.sender.send(p);
  const c = q.sender.complete(await q.receiver.receive(q.text()));
  assert.equal(c.acquisitionTimeAlignment, 'unknown'); assert.equal(c.nativeQualified, false);
});
