import { Buffer } from "node:buffer";
import { describe, expect, it, vi } from "vitest";
import { createIndoorFeatureProcessor, decodeCaptureGray, IndoorCaptureController, type IndoorCaptureProcessor, type NativeCaptureFrame, type NativeFeatureObservation } from "./indoor-capture-controller";

const epoch = "authored-native-session";
const imageNs = 1234567890123456789n, receiptNs = 9007199254740993n;
const token = (stream: string, index = 1, session = epoch) => `${session}:${stream}:callback-${index}`;
function event(index = 1, session = epoch, pixels: Uint8Array | null = null) {
  return { protocol: "walkthu-android-capture-v1", kind: "camera-frame-candidate", token: token("frame-transport", index, session),
    sessionEpoch: session, frameId: `${session}:image-coordinates`, frameEpoch: "0", nativeFrameId: null,
    sourceClock: { id: "android-camera-imageinfo", epoch: session, value: (imageNs + BigInt(index) * 100000000n).toString(), unit: "ns", semantics: "api-image-timestamp", timestampSource: "unknown" },
    receiptClock: { id: "android-elapsed-realtime", epoch: session, value: (receiptNs + BigInt(index) * 100000000n).toString(), unit: "ns", semantics: "receipt-only" },
    outputWidth: 160, outputHeight: 120, outputRowStride: 160, format: "gray8", rotationDegreesToUpright: 0, rotationAppliedToPixels: false,
    sourceDimensions: [640, 480], cropRect: [0, 0, 640, 480], sourceRowStride: 640, sourcePixelStride: 1,
    pixelTransform: "sourceX=left+floor((2*x+1)*cropWidth/(2*outputWidth));sourceY=top+floor((2*y+1)*cropHeight/(2*outputHeight));no-rotation",
    pixelsBase64: pixels === null ? null : Buffer.from(pixels).toString("base64"),
    captureResultMatched: false, captureResult: null, captureResultFrameNumber: null, mappingErrorNs: null,
    intrinsics: null, extrinsics: null, mirroring: "unknown", acquisitionQualification: "unknown", backendCalibrationEligible: false };
}
function imuEvent(index = 1, session = epoch) {
  return { protocol: "walkthu-android-capture-v1", kind: "imu-candidates", token: token("imu", index, session), sessionEpoch: session,
    sourceClockId: "android-elapsed-realtime", sourceClockUnit: "ns", samples: [
      { kind: "accelerometer", timestampNs: (imageNs + BigInt(index)).toString(), receiptElapsedRealtimeNs: receiptNs.toString(), values: [1, 2, 9.8], unit: "m/s2", gravityIncluded: true, accuracyRaw: 3, coordinateFrame: "android-sensor-device", axisTransform: null },
      { kind: "gyroscope", timestampNs: (imageNs + BigInt(index)).toString(), receiptElapsedRealtimeNs: receiptNs.toString(), values: [0.1, -0.2, 0.3], unit: "rad/s", gravityIncluded: null, accuracyRaw: 2, coordinateFrame: "android-sensor-device", axisTransform: null },
    ] };
}
const deferred = <T>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; };
async function running(processor?: IndoorCaptureProcessor) {
  const acknowledgements = { acknowledgeFrame: vi.fn(async () => true), acknowledgeImu: vi.fn(async () => true) };
  const controller = new IndoorCaptureController({ available: true, requestPermission: async () => ({ granted: true }), processor });
  controller.setMounted(true); await controller.start(); const ticket = controller.snapshot().generation;
  controller.setTransport(ticket, acknowledgements);
  controller.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "warming" });
  return { controller, ticket, acknowledgements };
}
function texture(dx = 0): Uint8Array {
  const source = new Uint8Array(160 * 120); let seed = 504;
  for (let i = 0; i < source.length; i++) { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; source[i] = seed & 255; }
  const output = new Uint8Array(source.length);
  for (let y = 0; y < 120; y++) for (let x = 0; x < 160; x++) output[y * 160 + x] = x >= dx ? source[y * 160 + x - dx] : 0;
  return output;
}

describe("native capture admission and ownership", () => {
  it("is inert until mounted and explicitly started; unsupported builds never request permission", async () => {
    const permission = vi.fn(async () => ({ granted: true }));
    const c = new IndoorCaptureController({ available: false, requestPermission: permission });
    expect(await c.start()).toBe(false); c.setMounted(true); expect(await c.start()).toBe(false);
    expect(c.snapshot().phase).toBe("unsupported"); expect(permission).not.toHaveBeenCalled();
  });
  it("requests directly in the user call, cancels promptly and allows restart before old permission resolves", async () => {
    const first = deferred<{ granted: boolean }>(), second = deferred<{ granted: boolean }>(); let calls = 0;
    const c = new IndoorCaptureController({ available: true, requestPermission: () => ++calls === 1 ? first.promise : second.promise });
    c.setMounted(true); const a = c.start(); expect(calls).toBe(1); c.stop(); await expect(a).resolves.toBe(false);
    const b = c.start(); expect(calls).toBe(2); second.resolve({ granted: true }); expect(await b).toBe(true);
    const snapshot = c.snapshot(); first.resolve({ granted: false }); await Promise.resolve(); expect(c.snapshot()).toEqual(snapshot);
  });
  it("old permission completion first cannot clear a newer pending start", async () => {
    const a = deferred<{ granted: boolean }>(), b = deferred<{ granted: boolean }>(); let calls = 0;
    const c = new IndoorCaptureController({ available: true, requestPermission: () => ++calls === 1 ? a.promise : b.promise });
    c.setMounted(true); const old = c.start(); c.stop(); const fresh = c.start(); a.resolve({ granted: true }); await old;
    expect(c.snapshot().phase).toBe("permission"); b.resolve({ granted: true }); expect(await fresh).toBe(true);
  });
  it("keeps pixels off without a real processor and explicitly discards metadata with transport ACK", async () => {
    const { controller: c, ticket, acknowledgements: ack } = await running();
    expect(c.snapshot().pixelsEnabled).toBe(false); await c.receiveFrame(ticket, event());
    expect(ack.acknowledgeFrame).toHaveBeenCalledWith(token("frame-transport"));
    expect(c.snapshot()).toMatchObject({ framesReceived: 1, framesSkipped: 1, framesProcessed: 0, backendConsumedWatermark: null, metricPose: null });
  });
  it("preserves exact ns, raw accel/gyro units and owned samples without implying processing", async () => {
    let captured: unknown;
    const processor = { processFrame: async () => ({ state: "unknown" as const, featureCount: 0, reason: "test" }), processImu: async (value: unknown) => { captured = value; }, reset() {} };
    const { controller: c, ticket } = await running(processor); const input = imuEvent(); await c.receiveImu(ticket, input);
    input.samples[0].values[0] = 100;
    expect(captured).toMatchObject({ samples: [{ timestampNs: (imageNs + 1n).toString(), unit: "m/s2", values: [1, 2, 9.8] }, { unit: "rad/s", values: [0.1, -0.2, 0.3] }] });
    expect(c.snapshot()).toMatchObject({ imuSamplesReceived: 2, imuBatchesProcessed: 1, backendConsumedWatermark: null, cameraImuExtrinsics: null });
  });
  it("rejects overflow, numeric ns, malformed batches and guessed token identities before processing", async () => {
    for (const mutate of [
      (e: ReturnType<typeof event>) => { e.sourceClock.value = "9223372036854775808"; },
      (e: ReturnType<typeof event>) => { e.sourceClock.value = 123 as unknown as string; },
      (e: ReturnType<typeof event>) => { e.token = "guessed"; },
      (e: ReturnType<typeof event>) => { e.outputWidth = 999999; },
    ]) {
      const p = { processFrame: vi.fn(), reset() {} }; const { controller: c, ticket, acknowledgements: ack } = await running(p);
      const input = event(); mutate(input); await c.receiveFrame(ticket, input); expect(c.snapshot().phase).toBe("failed"); expect(p.processFrame).not.toHaveBeenCalled(); expect(ack.acknowledgeFrame).not.toHaveBeenCalled();
    }
    const { controller: c, ticket } = await running(); const bad = imuEvent(); bad.samples = Array(33).fill(bad.samples[0]); await c.receiveImu(ticket, bad); expect(c.snapshot().phase).toBe("failed");
  });
  it("retires unknown native status even before an epoch is assigned", async () => {
    const { controller: c, ticket } = await running(); c.stop(); await c.start();
    c.status(c.snapshot().generation, { protocol: "walkthu-android-capture-v1", sessionEpoch: null, state: "permission-required" });
    expect(c.snapshot()).toMatchObject({ active: false, phase: "failed", featureState: "unknown" });
    c.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "capturing-candidates" }); expect(c.snapshot().active).toBe(false);
  });
  it("stops on AppState loss and unmount, and never automatically resumes or accepts old callbacks", async () => {
    const { controller: c, ticket, acknowledgements: ack } = await running(); c.setAppActive(false); c.setAppActive(true); await c.receiveFrame(ticket, event());
    expect(c.snapshot().active).toBe(false); expect(ack.acknowledgeFrame).not.toHaveBeenCalled(); c.setMounted(false); expect(await c.start()).toBe(false);
    c.setMounted(true); expect(c.snapshot().active).toBe(false);
  });
  it("one retired pending processor cannot publish late or create unbounded work on restart", async () => {
    const pending = deferred<{ state: "observed"; featureCount: number; reason: string }>(); const p = { processFrame: vi.fn(() => pending.promise), reset() {} };
    const { controller: c, ticket, acknowledgements: ack } = await running(p); const old = c.receiveFrame(ticket, event()); c.stop(); await c.start();
    const next = c.snapshot().generation; c.setTransport(next, ack); c.status(next, { protocol: "walkthu-android-capture-v1", sessionEpoch: "new-session", state: "warming" });
    await c.receiveFrame(next, event(2, "new-session")); expect(p.processFrame).toHaveBeenCalledTimes(1); expect(c.snapshot().framesProcessed).toBe(0);
    pending.resolve({ state: "observed", featureCount: 70, reason: "late" }); await old;
    expect(c.snapshot()).toMatchObject({ active: true, framesProcessed: 0, featureCount: 0 }); expect(ack.acknowledgeFrame).toHaveBeenCalledTimes(1);
  });
  it("throttles actual processor work using exact receipt ns, and rollback invalidates source", async () => {
    const p = { processFrame: vi.fn(async () => ({ state: "seeded" as const, featureCount: 0, reason: "seeded" })), reset() {} };
    const { controller: c, ticket } = await running(p); await c.receiveFrame(ticket, event());
    const early = event(2); early.receiptClock.value = (BigInt(event().receiptClock.value) + 1n).toString(); await c.receiveFrame(ticket, early);
    expect(p.processFrame).toHaveBeenCalledTimes(1); expect(c.snapshot().framesSkipped).toBe(1);
    const rollback = event(3); rollback.receiptClock.value = receiptNs.toString(); await c.receiveFrame(ticket, rollback); expect(c.snapshot().active).toBe(false);
  });
  it("transport ACK rejection retires source rather than pretending backend consumption", async () => {
    const { controller: c, ticket, acknowledgements: ack } = await running(); ack.acknowledgeFrame.mockResolvedValue(false); await c.receiveFrame(ticket, event());
    expect(c.snapshot()).toMatchObject({ phase: "failed", active: false, transportAckFailures: 1, backendConsumedWatermark: null });
  });
});

describe("real local canonical frontend", () => {
  it("strictly decodes bounded canonical gray8 and rejects whitespace/padding/size", () => {
    expect([...decodeCaptureGray("AQIDBA==", 4)]).toEqual([1, 2, 3, 4]);
    for (const [value, pixels] of [["AR==", 1], ["AQI=", 1], ["AQ==\n", 1], ["AAAA", 19201], ["AQ=Z", 2]] as const) expect(() => decodeCaptureGray(value, pixels)).toThrow();
  });
  it("feeds actual JSfeat translated authored images into current-only feature IDs with raw camera ns unmapped", async () => {
    const observations: NativeFeatureObservation[] = []; const p = createIndoorFeatureProcessor(value => { observations.push(value); });
    const { controller: c, ticket } = await running(p); await c.receiveFrame(ticket, event(1, epoch, texture())); await c.receiveFrame(ticket, event(2, epoch, texture(2)));
    expect(observations).toHaveLength(2); expect(observations[0].observations.state).toBe("seeded"); expect(observations[1].observations.state).toBe("observed");
    expect(observations[1].observations.observations.length).toBeGreaterThanOrEqual(8); expect(observations[1].observations.observations.length).toBeLessThanOrEqual(80);
    expect(new Set(observations[1].observations.observations.map(o => o.featureId)).size).toBe(observations[1].observations.observations.length);
    expect(observations[1]).toMatchObject({ rawImageTimestampNs: event(2).sourceClock.value, acquisitionClockMapping: null, backendConsumedWatermark: null });
    expect(observations[1].observations.provenance?.captureClock).toBeNull(); expect(observations[1].observations.cameraCalibration).toBeNull();
    expect(observations[1].observations.provenance?.receiptClock).toMatchObject({ value: 100, rawNanoseconds: event(2).receiptClock.value, originNanoseconds: event(1).receiptClock.value });
    expect(c.snapshot()).toMatchObject({ framesProcessed: 2, metricPose: null, walkingHeadingRad: null });
  });
  it("fresh reset scopes retire old tracks; texture loss honestly emits unknown", async () => {
    const observations: NativeFeatureObservation[] = []; const p = createIndoorFeatureProcessor(value => { observations.push(value); });
    const { controller: c, ticket } = await running(p); await c.receiveFrame(ticket, event(1, epoch, texture())); await c.receiveFrame(ticket, event(2, epoch, texture(2))); await c.receiveFrame(ticket, event(3, epoch, new Uint8Array(19200)));
    expect(observations[2].observations.state).toBe("unknown"); const oldScope = observations[0].observations.streamId;
    c.stop(); await c.start(); const next = c.snapshot().generation; const transport = { acknowledgeFrame: async () => true, acknowledgeImu: async () => true }; c.setTransport(next, transport);
    c.status(next, { protocol: "walkthu-android-capture-v1", sessionEpoch: "fresh-session", state: "warming" }); await c.receiveFrame(next, event(1, "fresh-session", texture()));
    expect(observations[3].observations.streamId).not.toBe(oldScope); expect(observations[3].observations.state).toBe("seeded");
  });
});

describe("capture provenance failure boundaries", () => {
  it("copies exactly matched raw camera fields without turning them into output-image calibration", async () => {
    let received: NativeCaptureFrame | null = null;
    const { controller: c, ticket } = await running({ processFrame: value => { received = value; return { state: "unknown", featureCount: 0, reason: "calibration-unknown" }; }, reset() {} });
    const e = event(); const fields = { sensorTimestampNs: e.sourceClock.value, exposureDurationNs: "123", rollingShutterSkewNs: "456",
      androidLensIntrinsicCalibration: [1, 2, 3, 4, 5], androidLensDistortion: null, cropRegion: [0, 0, 640, 480], interpretation: "raw-android-camera2-fields-not-transformed-video-calibration" };
    await c.receiveFrame(ticket, { ...e, captureResultMatched: true, captureResult: fields, captureResultFrameNumber: "9007199254740993" });
    fields.androidLensIntrinsicCalibration[0] = 999;
    expect(received).toMatchObject({ captureResult: { exposureDurationNs: "123", rollingShutterSkewNs: "456", androidLensIntrinsicCalibration: [1, 2, 3, 4, 5] }, captureResultFrameNumber: "9007199254740993" });
    expect(c.snapshot()).toMatchObject({ cameraCalibration: null, cameraImuExtrinsics: null, metricPose: null });
  });
  it("malformed status and duplicate IMU source time retire previous observations", async () => {
    const { controller: c, ticket } = await running(); await c.receiveImu(ticket, imuEvent()); await c.receiveImu(ticket, imuEvent(1));
    expect(c.snapshot()).toMatchObject({ active: false, phase: "failed" });
    const fresh = await running(); fresh.controller.status(fresh.ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch });
    expect(fresh.controller.snapshot()).toMatchObject({ active: false, phase: "failed", featureCount: 0 });
  });
  it("late ACK completion cannot mutate a later owner", async () => {
    const pending = deferred<boolean>(); const { controller: c, ticket, acknowledgements: ack } = await running(); ack.acknowledgeFrame.mockReturnValue(pending.promise);
    const work = c.receiveFrame(ticket, event()); c.stop(); await c.start(); const snapshot = c.snapshot(); pending.resolve(false); await work;
    expect(c.snapshot()).toEqual(snapshot);
  });
  it("bounded receipt-relative range is explicit and raw camera time is never rounded into acquisition", async () => {
    const seen: NativeFeatureObservation[] = []; const p = createIndoorFeatureProcessor(value => { seen.push(value); });
    const { controller: c, ticket } = await running(p); await c.receiveFrame(ticket, event(1, epoch, texture()));
    const e = event(2, epoch, texture(2)); e.receiptClock.value = (BigInt(event().receiptClock.value) + 3600000000001n).toString(); await c.receiveFrame(ticket, e);
    expect(seen).toHaveLength(1); expect(c.snapshot()).toMatchObject({ phase: "failed", metricPose: null }); expect(seen[0].observations.provenance?.captureClock).toBeNull();
  });
});

describe("complete handoff identity", () => {
  it("preserves whitelisted raw clocks and geometry including timestamp-source property and pixel transform", async () => {
    const seen: NativeFeatureObservation[] = []; const p = createIndoorFeatureProcessor(value => { seen.push(value); });
    const { controller: c, ticket } = await running(p);
    const e = event(1, epoch, texture()); e.sourceClock.timestampSource = "api-reported-realtime"; e.pixelTransform = "authored-explicit-transform-one";
    await c.receiveFrame(ticket, e);
    expect(seen[0]).toMatchObject({ rawSourceClock: { ...e.sourceClock }, rawReceiptClock: { ...e.receiptClock, timestampSource: null },
      rawFrameId: e.frameId, rawFrameEpoch: "0", rawPixelTransform: e.pixelTransform, sourceDimensions: [640, 480], cropRect: [0, 0, 640, 480],
      sourceRowStride: 640, sourcePixelStride: 1, outputWidth: 160, outputHeight: 120, outputRowStride: 160, rotationAppliedToPixels: false,
      nativeFrameId: null, mirroring: "unknown", acquisitionClockMapping: null, backendConsumedWatermark: null });
    expect(seen[0].observations.provenance?.imageTransformId).toContain(e.pixelTransform);
    const next = event(2, epoch, texture(2)); next.pixelTransform = "authored-explicit-transform-two";
    await c.receiveFrame(ticket, next);
    expect(seen[1].observations.state).toBe("seeded"); expect(seen[1].observations.streamId).toBe(seen[0].observations.streamId);
  });
  it("a mismatched native epoch on the current JS ticket immediately retires prior software features", async () => {
    const reset = vi.fn(); const processor = { processFrame: () => ({ state: "observed" as const, featureCount: 10, reason: "authored-processed" }), reset };
    const { controller: c, ticket } = await running(processor); await c.receiveFrame(ticket, event()); expect(c.snapshot().featureCount).toBe(10);
    c.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: "unexpected-session", state: "warming" });
    expect(c.snapshot()).toMatchObject({ active: false, phase: "failed", featureState: "unknown", featureCount: 0, reason: "unexpected-native-epoch", metricPose: null });
    expect(reset).toHaveBeenCalledOnce();
  });
});
