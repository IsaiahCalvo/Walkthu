import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { createOwnedCameraMailbox } from "./owned-camera-mailbox.mjs";
import { createImuSynchronizer } from "../../../../../experiments/basalt-generic-native-worker/imu.mjs";
import { createNativeProfile } from "../../../../../experiments/native-worker-vio/profile.mjs";
import { prior, declaration, sample, batch } from "../../../../../experiments/native-worker-vio/fixtures.mjs";

const scope = Object.freeze({ sessionEpoch: "authored-camera-owner", frameId: "authored-camera-owner:image-coordinates", frameEpoch: "0",
  outputProfile: "diagnostic-160x120", outputWidth: 16, outputHeight: 12, outputRowStride: 16, rotationDegreesToUpright: 0,
  sourceDimensions: Object.freeze([16, 12]), cropRect: Object.freeze([0, 0, 16, 12]), sourceRowStride: 16, sourcePixelStride: 1, pixelTransform: "authored-no-rotation" });
function frame(index) {
  const source = (1000000000n + BigInt(index) * 100000000n).toString();
  return { ...scope, sourceDimensions: [...scope.sourceDimensions], cropRect: [...scope.cropRect],
    token: `${scope.sessionEpoch}:frame-transport:callback-${index}`,
    sourceClock: { id: "android-camera-imageinfo", epoch: scope.sessionEpoch, value: source, unit: "ns", semantics: "api-image-timestamp", timestampSource: "unknown" },
    receiptClock: { id: "android-elapsed-realtime", epoch: scope.sessionEpoch, value: source, unit: "ns", semantics: "receipt-only", timestampSource: null },
    pixelsBase64: Buffer.from(Uint8Array.from({ length: 192 }, (_, pixel) => (pixel * 19 + index) % 256)).toString("base64"),
    captureResult: null, captureResultFrameNumber: null, nativeDiagnostics: { droppedForUnacknowledgedFrame: { state: "reported", value: "3", reason: "authored-history" } },
    metadataQualification: null, nativeClockRead: null };
}
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
const turn = () => new Promise(resolve => setImmediate(resolve));
function harness(changes = {}) {
  const owner = {}, profileKey = "authored-full-model-and-restart-key", owned = [], started = [], completed = [], acks = [], retired = [];
  let current = true, disposals = 0;
  const mailbox = createOwnedCameraMailbox({ owner, profileKey, scope, isCurrent: () => current,
    acknowledgeFrame: token => { acks.push(token); return true; },
    processFrame: packet => { started.push(packet); return { source: packet.sourceClock.value }; },
    onOwned: packet => owned.push(packet), onCompleted: (packet, result, context) => completed.push({ packet, result, context }),
    onRetire: reason => retired.push(reason), dispose: () => { disposals++; }, ...changes });
  return { mailbox, owner, profileKey, owned, started, completed, acks, retired, setCurrent(value) { current = value; }, get disposals() { return disposals; },
    offer(packet) { return mailbox.offer(owner, profileKey, packet); } };
}

test("slot7 active stays paired while8/9 are replaced by10; all50 opportunities remain the declared denominator", async () => {
  const first = deferred(), selected = [];
  const h = harness({ processFrame: packet => { selected.push(packet); return selected.length === 1 ? first.promise : { source: packet.sourceClock.value }; } });
  const opportunities = Array.from({ length: 50 }, (_, index) => index + 1);
  for (const slot of opportunities.slice(6, 10)) { assert.equal(h.offer(frame(slot)).accepted, true); await turn(); }
  assert.equal(selected.length, 1); assert.equal(selected[0].token, frame(7).token);
  assert.equal(h.mailbox.snapshot().retainedFrames, 2); assert.equal(h.mailbox.snapshot().replaced, 2);
  assert.equal(h.acks.length, 4); assert.equal(h.mailbox.snapshot().processingFulfilled, 0);
  first.resolve({ source: frame(7).sourceClock.value }); await turn(); await turn();
  assert.deepEqual(selected.map(packet => packet.token), [frame(7).token, frame(10).token]);
  assert.deepEqual(h.completed.map(value => [value.packet.token, value.result.source]), [[frame(7).token, frame(7).sourceClock.value], [frame(10).token, frame(10).sourceClock.value]]);
  assert.equal(opportunities.length, 50); assert.equal(h.mailbox.snapshot().offered, 4); assert.equal(50 - h.mailbox.snapshot().offered, 46);
  await h.mailbox.close();
});

test("owns immutable packet and canonical pixels before publication ACK, without changing raw diagnostics", async () => {
  const source = frame(1), ack = deferred(); let copied = null, acknowledgmentObservedCopy = false;
  const h = harness({ onOwned: packet => { copied = packet; }, acknowledgeFrame: () => { acknowledgmentObservedCopy = copied !== null; return ack.promise; } });
  const originalPixels = source.pixelsBase64; assert.equal(h.offer(source).accepted, true);
  source.sourceClock.value = "0"; source.cropRect[0] = 9; source.nativeDiagnostics.droppedForUnacknowledgedFrame.value = "999"; source.pixelsBase64 = "corrupted";
  assert.equal(acknowledgmentObservedCopy, true); assert.equal(Object.isFrozen(copied.sourceClock), true);
  assert.equal(copied.pixelsBase64, originalPixels); assert.equal(copied.nativeDiagnostics.droppedForUnacknowledgedFrame.value, "3");
  assert.equal(copied.cropRect[0], 0); assert.equal(h.started.length, 0);
  ack.resolve(true); await turn(); assert.equal(h.completed[0].packet, copied); await h.mailbox.close();
});

test("constructor retains stable geometry only and never reads an extra first-image field", async () => {
  let reads = 0; const supplied = { ...scope };
  Object.defineProperty(supplied, "pixelsBase64", { enumerable: true, get() { reads++; throw Error("must-not-retain-first-image"); } });
  const h = harness({ scope: supplied }); assert.equal(reads, 0); assert.equal(h.offer(frame(1)).accepted, true);
  await turn(); assert.equal(reads, 0); await h.mailbox.close();
});

test("full private current-model key may exceed the16384 native restart key without truncation", async () => {
  const owner = {}, key = "authored-full-private-model:" + "x".repeat(32768), h = harness({ owner, profileKey: key });
  assert.equal(h.mailbox.offer(owner, key, frame(1)).accepted, true); await turn();
  assert.equal(h.mailbox.offer(owner, key + "changed", frame(2)).accepted, false); await h.mailbox.close();
});

test("unapplied valid orientation hints remain raw per-frame metadata rather than a fabricated raster change", async () => {
  const h = harness(); h.offer(frame(1)); await turn(); const next = frame(2); next.rotationDegreesToUpright = 90;
  assert.equal(h.offer(next).accepted, true); await turn(); assert.equal(h.completed.at(-1).packet.rotationDegreesToUpright, 90);
  const invalid = frame(3); invalid.rotationDegreesToUpright = 45;
  assert.equal(h.offer(invalid).accepted, false); assert.equal(h.mailbox.snapshot().reason, "owned-camera-rotation-hint"); await h.mailbox.close();
});

test("at most two images retained through50 genuine owned offers; all overwritten packets were journaled beforeACK", async () => {
  const first = deferred(), selected = []; const h = harness({ processFrame: packet => { selected.push(packet); return selected.length === 1 ? first.promise : {}; } });
  for (let slot = 1; slot <= 50; slot++) {
    assert.equal(h.offer(frame(slot)).accepted, true); await turn(); assert.ok(h.mailbox.snapshot().retainedFrames <= 2);
  }
  assert.equal(h.owned.length, 50); assert.equal(h.acks.length, 50); assert.equal(h.mailbox.snapshot().replaced, 48);
  assert.equal(selected.length, 1); first.resolve({}); await turn(); await turn();
  assert.deepEqual(selected.map(packet => packet.token), [frame(1).token, frame(50).token]); await h.mailbox.close();
});

test("serializes real ACK promises without retaining replaced images or acknowledging a different token", async () => {
  const a = deferred(), b = deferred(), calls = []; const h = harness({ acknowledgeFrame: token => { calls.push(token); return calls.length === 1 ? a.promise : b.promise; } });
  h.offer(frame(1)); h.offer(frame(2));
  assert.deepEqual(calls, [frame(1).token]); assert.equal(h.mailbox.snapshot().replaced, 1);
  a.resolve(true); await turn(); assert.deepEqual(calls, [frame(1).token, frame(2).token]); assert.equal(h.started.length, 0);
  b.resolve(true); await turn(); assert.deepEqual(h.started.map(packet => packet.token), [frame(2).token]); await h.mailbox.close();
});

test("fails unpublished overlap rather than keeping an unbounded ACK queue", async () => {
  const ack = deferred(); const h = harness({ acknowledgeFrame: () => ack.promise });
  h.offer(frame(1)); h.offer(frame(2)); assert.equal(h.offer(frame(3)).accepted, false);
  assert.equal(h.mailbox.snapshot().reason, "owned-camera-unacknowledged-publication"); assert.equal(h.started.length, 0);
  ack.resolve(true); await h.mailbox.close();
});

for (const mode of ["foreign-owner", "foreign-profile", "foreign-session", "geometry", "source-rollback", "receipt-rollback", "token-reuse"]) {
  test(`validates ${mode} before it could overwrite a pending packet`, async () => {
    const work = deferred(), h = harness({ processFrame: () => work.promise });
    h.offer(frame(1)); await turn(); h.offer(frame(2)); await turn();
    const invalid = frame(3);
    if (mode === "foreign-session") invalid.sessionEpoch = "foreign";
    if (mode === "geometry") invalid.cropRect[2] = 15;
    if (mode === "source-rollback") invalid.sourceClock.value = frame(1).sourceClock.value;
    if (mode === "receipt-rollback") invalid.receiptClock.value = frame(1).receiptClock.value;
    if (mode === "token-reuse") invalid.token = frame(2).token;
    const result = h.mailbox.offer(mode === "foreign-owner" ? {} : h.owner, mode === "foreign-profile" ? "other" : h.profileKey, invalid);
    assert.equal(result.accepted, false); assert.equal(h.mailbox.snapshot().phase, "retired");
    assert.equal(h.mailbox.snapshot().replaced, 0); assert.equal(h.acks.length, 2); assert.equal(h.retired.length, 1);
    work.resolve({}); await h.mailbox.close(); assert.equal(h.completed.length, 0);
  });
}

test("bad canonical pixels/getters/borrowed-array envelopes fail before ACK and never invoke a getter", async () => {
  for (const mode of ["bad-base64", "typed-array", "getter"]) {
    const h = harness(), packet = frame(1); let getterCalls = 0;
    if (mode === "bad-base64") packet.pixelsBase64 = "!".repeat(packet.pixelsBase64.length);
    if (mode === "typed-array") packet.borrowed = new Uint8Array(1);
    if (mode === "getter") Object.defineProperty(packet, "borrowed", { enumerable: true, get() { getterCalls++; return "borrowed"; } });
    assert.equal(h.offer(packet).accepted, false); assert.equal(h.acks.length, 0); assert.equal(getterCalls, 0); await h.mailbox.close();
  }
});

test("ACK rejection synchronously withdraws and disposes active+pending; its late fulfilled result cannot publish", async () => {
  const work = deferred(), ack = deferred(); let ackCount = 0;
  const h = harness({ processFrame: () => work.promise, acknowledgeFrame: () => ++ackCount === 1 ? true : ack.promise });
  h.offer(frame(1)); await turn(); h.offer(frame(2)); ack.resolve(false); await turn();
  assert.equal(h.mailbox.snapshot().phase, "retired"); assert.equal(h.retired.length, 1); assert.equal(h.disposals, 1);
  work.resolve({ finitePoseDoesNotAuthorize: true }); await h.mailbox.close();
  assert.equal(h.completed.length, 0); assert.equal(h.mailbox.snapshot().processingFulfilled, 1); assert.equal(h.mailbox.snapshot().lateResultsSuppressed, 1);
});

test("ACK exception and truthy nonboolean response both fail closed", async () => {
  for (const acknowledgeFrame of [() => { throw Error("native-failed"); }, () => 1]) {
    const h = harness({ acknowledgeFrame }); h.offer(frame(1)); await turn();
    assert.equal(h.mailbox.snapshot().ackFailures, 1); assert.equal(h.started.length, 0); await h.mailbox.close();
  }
});

test("stop before ACK or while active invalidates generation before asynchronous owners settle", async () => {
  for (const started of [false, true]) {
    const ack = deferred(), work = deferred(), disposal = deferred();
    const h = harness({ acknowledgeFrame: () => ack.promise, processFrame: () => work.promise, dispose: () => disposal.promise });
    h.offer(frame(1)); if (started) { ack.resolve(true); await turn(); h.offer(frame(2)); }
    h.mailbox.stop(); assert.equal(h.mailbox.snapshot().phase, "retired"); assert.equal(h.mailbox.snapshot().pendingSequence, null);
    ack.resolve(true); work.resolve({}); disposal.resolve(); await h.mailbox.close();
    assert.equal(h.completed.length, 0); assert.equal(h.mailbox.snapshot().processingStarted, started ? 1 : 0);
  }
});

test("stale source-owned currentness suppresses queued start and late completion without owner reuse", async () => {
  const work = deferred(), h = harness({ processFrame: () => work.promise });
  h.offer(frame(1)); await turn(); h.setCurrent(false); work.resolve({}); await h.mailbox.close();
  assert.equal(h.completed.length, 0); assert.equal(h.offer(frame(2)).accepted, false);
});

test("processing failure cannot fall back to the pending packet or reuse a retired world", async () => {
  const work = deferred(), h = harness({ processFrame: () => work.promise });
  h.offer(frame(1)); await turn(); h.offer(frame(2)); await turn(); work.reject(Error("imu-source-buffer-cap-no-drop"));
  await turn(); assert.equal(h.mailbox.snapshot().reason, "owned-camera-processing-failed"); assert.equal(h.mailbox.snapshot().processingStarted, 1);
  assert.equal(h.completed.length, 0); assert.equal(h.offer(frame(3)).accepted, false); await h.mailbox.close();
});

test("actual unchanged generic raw128 synchronizer retirement propagates while camera ownership was released early", async () => {
  const imu = createImuSynchronizer(createNativeProfile(prior(), declaration(), "{}")), records = [], gate = deferred();
  for (let index = 0; index < 65; index++) records.push(sample("accelerometer", 5 * index, 1 + 2 * index), sample("gyroscope", 5 * index + 2, 2 + 2 * index));
  const h = harness({ processFrame: async () => {
    await gate.promise;
    for (let index = 0; index < 4; index++) imu.ingest(batch(records.slice(index * 32, index * 32 + 32)));
    assert.equal(imu.snapshot().ownedRecords, 128);
    imu.ingest(batch(records.slice(128, 129)));
  }, dispose: () => imu.close() });
  h.offer(frame(1)); await turn(); h.offer(frame(2)); await turn();
  assert.equal(h.mailbox.snapshot().ownershipAcksFulfilled, 2); assert.equal(h.completed.length, 0);
  gate.resolve(); await turn(); await turn(); assert.equal(imu.snapshot().closed, true);
  assert.equal(h.mailbox.snapshot().phase, "retired"); assert.equal(h.mailbox.snapshot().processingStarted, 1); assert.equal(h.completed.length, 0);
  await h.mailbox.close();
});

test("never substitutes a new source timestamp to evade a downstream250ms source gap", async () => {
  const first = deferred(), actual = []; let previous = null;
  const h = harness({ processFrame: packet => {
    const stamp = BigInt(packet.sourceClock.value); actual.push(stamp);
    if (previous !== null && stamp - previous > 250000000n) throw Error("native-flow-frame-clock-gap-or-order");
    previous = stamp; return actual.length === 1 ? first.promise : {};
  } });
  h.offer(frame(7)); await turn(); for (const slot of [8, 9, 10]) { h.offer(frame(slot)); await turn(); }
  first.resolve({}); await turn(); await turn();
  assert.deepEqual(actual.map(String), [frame(7).sourceClock.value, frame(10).sourceClock.value]);
  assert.equal(h.mailbox.snapshot().phase, "retired"); assert.equal(h.completed.length, 1); await h.mailbox.close();
});

test("journal rejection/stop cannot release the native packet or resume processing", async () => {
  let h; h = harness({ onOwned: () => h.mailbox.stop("journal-owner-retired") });
  assert.equal(h.offer(frame(1)).accepted, false); assert.equal(h.acks.length, 0); assert.equal(h.mailbox.snapshot().retainedFrames, 0); await h.mailbox.close();
  const failed = harness({ onOwned: () => { throw Error("journal-failed"); } });
  assert.equal(failed.offer(frame(1)).accepted, false); assert.equal(failed.acks.length, 0); await failed.mailbox.close();
});

test("real disposal rejection remains an explicit failed retirement reason", async () => {
  const h = harness({ dispose: () => Promise.reject(Error("dispose-failed")) });
  const result = await h.mailbox.close(); assert.equal(result.reason, "owned-camera-dispose-failed");
  assert.equal(result.backendConsumedWatermark, null); assert.equal(result.metricPose, null);
});
