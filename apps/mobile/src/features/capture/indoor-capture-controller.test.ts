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
const flushMailbox = async () => { for (let index = 0; index < 30; index++) await Promise.resolve(); };
async function running(processor?: IndoorCaptureProcessor) {
  const acknowledgements = { acknowledgeFrame: vi.fn(async () => true), acknowledgeImu: vi.fn(async () => true) };
  const controller = new IndoorCaptureController({ available: true, requestPermission: async () => ({ granted: true }), processor });
  controller.setMounted(true); await controller.start(); const ticket = controller.snapshot().generation;
  controller.setTransport(ticket, acknowledgements);
  controller.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "warming" });
  return { controller, ticket, acknowledgements };
}
function factoryBindingEvidence() {
  return { protocol: "walkthu-single-camera-identity/v1", sessionEpoch: epoch, cameraBindingEpoch: `${epoch}:camera-binding`, androidApi: 35,
    boundCameraToken: "0", characteristicsCameraToken: "0", poseReferenceCameraToken: "0", availableCapabilitiesRaw: [0, 1],
    characteristicsSource: "Camera2CameraInfo.getCameraCharacteristic", resultSource: "CameraCaptureSession.device.id+TotalCaptureResult",
    characteristicsReadBeforeElapsedRealtimeNs: "10", characteristicsReadAfterElapsedRealtimeNs: "20",
    lensPoseReferenceRaw: 1, lensPoseReferenceSource: "CameraCharacteristics.LENS_POSE_REFERENCE" };
}
function factoryFrame(index = 1) {
  const p = event(index);
  return { ...p, cameraBindingEpoch: `${epoch}:camera-binding`, opticalFrameId: `${epoch}:logical-camera-output`, opticalEpoch: "0", observationOrdinal: index,
    opticalContextMatched: true, captureResultMatched: true, captureResultFrameNumber: String(index),
    sensorMetadata: { registrationEpoch: `${epoch}:sensor-registrations`, sensors: [] },
    rawCameraCharacteristics: { source: "Camera2CameraInfo.getCameraCharacteristic-at-logical-camera-bind",
      scope: "logical-camera-info;physical-lens-characteristics-binding-unknown", readBeforeElapsedRealtimeNs: "10", readAfterElapsedRealtimeNs: "20",
      readClockSemantics: "native-processing-bracket-not-acquisition", lensPoseReferenceRaw: 1, lensPoseReferenceSource: "CameraCharacteristics.LENS_POSE_REFERENCE" },
    factoryCameraIdentity: { ...factoryBindingEvidence(), captureSessionDeviceCameraToken: "0", poseResultCameraToken: "0", activePhysicalCameraToken: null },
    captureResult: { sensorTimestampNs: p.sourceClock.value, exposureDurationNs: null, rollingShutterSkewNs: null,
      androidLensIntrinsicCalibration: null, androidLensDistortion: null, cropRegion: null,
      interpretation: "raw-android-camera2-fields-not-transformed-video-calibration", poseSource: "capture-result", poseReference: null,
      poseRotationXyzw: [0, 0, Math.SQRT1_2, Math.SQRT1_2], opticalStabilizationModeRaw: 0, videoStabilizationModeRaw: 0, rotateAndCropModeRaw: 0 },
  };
}
function bindFactory(c: IndoorCaptureController, ticket: number, evidence = factoryBindingEvidence()) {
  c.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "capturing-candidates",
    reason: "camera-bound-calibration-unknown", receiptElapsedRealtimeNs: "100", cameraBindingEvidence: evidence });
}

describe("generation-owned optional factory camera binding", () => {
  it("latches the actual bind status independently and preserves it across sensor-status omissions", async () => {
    const { controller: c, ticket } = await running(), evidence = factoryBindingEvidence(); bindFactory(c, ticket, evidence);
    evidence.availableCapabilitiesRaw.push(11); // callback-owned data must not mutate the retained witness.
    c.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "capturing-candidates", reason: "imu-availability" });
    await c.receiveFrame(ticket, factoryFrame());
    expect(c.snapshot().frameMetadata?.factoryRotation).toMatchObject({ status: "candidate", cameraToSelectedImu: null, physicalUp: null });
    expect(c.snapshot().active).toBe(true); expect(c.snapshot().cameraImuExtrinsics).toBeNull(); c.stop();
  });
  it("cannot admit a frame's bind claim without the matching native bind status", async () => {
    const { controller: c, ticket } = await running(); await c.receiveFrame(ticket, factoryFrame());
    expect(c.snapshot().frameMetadata?.factoryRotation).toMatchObject({ status: "unknown", rotation: null }); c.stop();
  });
  it("does not latch binding data attached to an unrelated sensor status", async () => {
    const { controller: c, ticket } = await running();
    c.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "capturing-candidates", reason: "imu-availability", cameraBindingEvidence: factoryBindingEvidence() });
    await c.receiveFrame(ticket, factoryFrame());
    expect(c.snapshot().frameMetadata?.factoryRotation?.status).toBe("unknown"); c.stop();
  });
  it("invalidates a conflicting bind immediately and never relatches within that generation", async () => {
    const { controller: c, ticket } = await running(); bindFactory(c, ticket); await c.receiveFrame(ticket, factoryFrame());
    bindFactory(c, ticket, { ...factoryBindingEvidence(), androidApi: 36 });
    expect(c.snapshot().frameMetadata?.factoryRotation).toMatchObject({ status: "failed", rotation: null });
    bindFactory(c, ticket); await c.receiveFrame(ticket, factoryFrame(2));
    expect(c.snapshot().frameMetadata?.factoryRotation).toMatchObject({ status: "failed", reason: "factory-camera-binding-retired" });
    expect(c.snapshot().active).toBe(true); c.stop();
  });
  it("does not turn an actual logical-camera bind into single-camera evidence in a later frame", async () => {
    const { controller: c, ticket } = await running(); bindFactory(c, ticket, { ...factoryBindingEvidence(), availableCapabilitiesRaw: [0, 11] });
    await c.receiveFrame(ticket, factoryFrame());
    expect(c.snapshot().frameMetadata?.factoryRotation).toMatchObject({ status: "failed", rotation: null }); c.stop();
  });
  it.each(["identity", "characteristics"] as const)("keeps a per-frame %s binding conflict retired after restored frames", async part => {
    const { controller: c, ticket } = await running(); bindFactory(c, ticket); await c.receiveFrame(ticket, factoryFrame());
    expect(c.snapshot().frameMetadata?.factoryRotation?.status).toBe("candidate");
    const changed = factoryFrame(2);
    if (part === "identity") changed.factoryCameraIdentity.androidApi = 36;
    else changed.rawCameraCharacteristics.readAfterElapsedRealtimeNs = "21";
    await c.receiveFrame(ticket, changed);
    expect(c.snapshot().frameMetadata?.factoryRotation).toMatchObject({ status: "failed", rotation: null });
    await c.receiveFrame(ticket, factoryFrame(3));
    expect(c.snapshot().frameMetadata?.factoryRotation).toMatchObject({ status: "failed", reason: "factory-camera-binding-retired", rotation: null });
    expect(c.snapshot().active).toBe(true); c.stop();
  });
  it("rejects a binding read after its status receipt and keeps legacy frame processing available", async () => {
    const { controller: c, ticket, acknowledgements } = await running();
    bindFactory(c, ticket, { ...factoryBindingEvidence(), characteristicsReadAfterElapsedRealtimeNs: "101" });
    bindFactory(c, ticket); await c.receiveFrame(ticket, factoryFrame());
    expect(c.snapshot().frameMetadata?.factoryRotation?.status).toBe("failed");
    expect(acknowledgements.acknowledgeFrame).toHaveBeenCalledOnce(); expect(c.snapshot().active).toBe(true); c.stop();
  });
  it("rejects repeated factory observation ordinals despite increasing image timestamps", async () => {
    const { controller: c, ticket } = await running(); bindFactory(c, ticket); await c.receiveFrame(ticket, factoryFrame());
    await c.receiveFrame(ticket, { ...factoryFrame(2), observationOrdinal: 1 });
    expect(c.snapshot().frameMetadata?.factoryRotation).toMatchObject({ status: "failed", rotation: null }); c.stop();
  });
  it("clears bind custody on stop and ignores an old ticket after restart", async () => {
    const { controller: c, ticket, acknowledgements } = await running(); bindFactory(c, ticket); c.stop();
    await c.start(); const next = c.snapshot().generation; c.setTransport(next, acknowledgements);
    c.status(next, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "warming" });
    bindFactory(c, ticket); await c.receiveFrame(next, factoryFrame());
    expect(c.snapshot().frameMetadata?.factoryRotation).toMatchObject({ status: "unknown", rotation: null }); c.stop();
  });
  it("does not transfer bind custody to a replacement transport", async () => {
    const { controller: c, ticket } = await running(); bindFactory(c, ticket);
    c.setTransport(ticket, { acknowledgeFrame: async () => true, acknowledgeImu: async () => true });
    await c.receiveFrame(ticket, factoryFrame());
    expect(c.snapshot().frameMetadata?.factoryRotation).toMatchObject({ status: "failed", rotation: null }); c.stop();
  });
});
async function runningOwned(processFrame: IndoorCaptureProcessor["processFrame"], admitFrame: (frame: NativeCaptureFrame) => string | null = () => "authored-current-full-model") {
  const reset = vi.fn(), dispose = vi.fn(async () => {}), admission = vi.fn(admitFrame), journal = vi.fn();
  const acknowledgements = { acknowledgeFrame: vi.fn<(token: string) => Promise<boolean>>(async () => true), acknowledgeImu: vi.fn(async () => true) };
  const processor: IndoorCaptureProcessor = { processFrame, reset, cameraOwnership: { protocol: "walkthu-owned-latest-camera/v1", admitFrame: admission, dispose } };
  const controller = new IndoorCaptureController({ available: true, requestPermission: async () => ({ granted: true }), processor, frameScheduling: "owned-latest", onOwnedCameraFrame: journal });
  controller.setMounted(true); await controller.start(); const ticket = controller.snapshot().generation;
  controller.setTransport(ticket, acknowledgements); controller.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "warming" });
  return { controller, ticket, acknowledgements, reset, dispose, admission, journal };
}
describe("explicit owned-latest native frame adapter", () => {
  it("requires the source-owned current-model admission port instead of silently falling back", () => {
    expect(() => new IndoorCaptureController({ available: true, requestPermission: async () => ({ granted: true }), frameScheduling: "owned-latest", processor: { processFrame: () => ({ state: "unknown", featureCount: 0, reason: "authored" }), reset() {} } })).toThrow("Owned camera admission unavailable");
  });
  it("ACKs copied publication once per arrival while exact selected1/3 remain paired and completion stays separate", async () => {
    const first = deferred<{ state: "observed"; featureCount: number; reason: string }>(), selected: NativeCaptureFrame[] = [];
    const h = await runningOwned(packet => { selected.push(packet); return selected.length === 1 ? first.promise : { state: "observed", featureCount: 17, reason: "authored-complete" }; });
    await h.controller.receiveFrame(h.ticket, event(1, epoch, texture())); await flushMailbox();
    await h.controller.receiveFrame(h.ticket, event(2, epoch, texture(1))); await flushMailbox();
    await h.controller.receiveFrame(h.ticket, event(3, epoch, texture(2))); await flushMailbox();
    expect(h.acknowledgements.acknowledgeFrame.mock.calls.map(call => call[0])).toEqual([token("frame-transport", 1), token("frame-transport", 2), token("frame-transport", 3)]);
    expect(h.admission).toHaveBeenCalledTimes(3); expect(h.journal).toHaveBeenCalledTimes(3); expect(selected).toHaveLength(1);
    expect(h.controller.snapshot()).toMatchObject({ active: true, framesReceived: 3, framesProcessed: 0, frameAckSuccesses: 3, frameMailbox: { copied: 3, replaced: 1, retainedFrames: 2, processingFulfilled: 0, backendConsumedWatermark: null } });
    first.resolve({ state: "observed", featureCount: 11, reason: "authored-first" }); await flushMailbox();
    expect(selected.map(packet => packet.token)).toEqual([token("frame-transport", 1), token("frame-transport", 3)]);
    expect(selected.map(packet => packet.sourceClock.value)).toEqual([event(1).sourceClock.value, event(3).sourceClock.value]);
    expect(h.controller.snapshot()).toMatchObject({ framesProcessed: 2, framesSkipped: 1, frameAckSuccesses: 3, featureCount: 17 }); h.controller.stop();
  });
  it("rejects a per-arrival current model change BEFORE pending replacement or ACK and suppresses the old result", async () => {
    const first = deferred<{ state: "observed"; featureCount: number; reason: string }>();
    const h = await runningOwned(() => first.promise, packet => packet.token.endsWith("-3") ? "changed-owned-model" : "authored-current-model");
    await h.controller.receiveFrame(h.ticket, event(1, epoch, texture())); await flushMailbox();
    await h.controller.receiveFrame(h.ticket, event(2, epoch, texture())); await flushMailbox();
    await h.controller.receiveFrame(h.ticket, event(3, epoch, texture()));
    expect(h.controller.snapshot()).toMatchObject({ phase: "failed", active: false, framesProcessed: 0, frameAckSuccesses: 2, frameMailbox: { replaced: 0, phase: "retired" } });
    expect(h.reset).toHaveBeenCalledOnce(); expect(h.dispose).toHaveBeenCalledOnce(); first.resolve({ state: "observed", featureCount: 99, reason: "stale-complete" }); await flushMailbox();
    expect(h.controller.snapshot()).toMatchObject({ framesProcessed: 0, featureCount: 0, frameMailbox: { processingFulfilled: 1, lateResultsSuppressed: 1 } });
  });
  it("a rejected native ACK immediately resets the active processor and never ACKs or processes a replacement afterward", async () => {
    const first = deferred<{ state: "observed"; featureCount: number; reason: string }>();
    const h = await runningOwned(() => first.promise); await h.controller.receiveFrame(h.ticket, event(1, epoch, texture())); await flushMailbox();
    h.acknowledgements.acknowledgeFrame.mockResolvedValueOnce(false);
    await h.controller.receiveFrame(h.ticket, event(2, epoch, texture())); await flushMailbox();
    expect(h.reset).toHaveBeenCalledOnce(); expect(h.dispose).toHaveBeenCalledOnce(); expect(h.controller.snapshot()).toMatchObject({ active: false, phase: "failed", frameAckSuccesses: 1, transportAckFailures: 1 });
    first.resolve({ state: "observed", featureCount: 55, reason: "late" }); await flushMailbox(); await h.controller.receiveFrame(h.ticket, event(3, epoch, texture()));
    expect(h.acknowledgements.acknowledgeFrame).toHaveBeenCalledTimes(2); expect(h.controller.snapshot().framesProcessed).toBe(0);
  });
  it("startup model-unknown retains the old unadmitted processing/ACK path until a valid model exists", async () => {
    const first = deferred<{ state: "unknown"; featureCount: number; reason: string }>(), h = await runningOwned(() => first.promise, () => null);
    const received = h.controller.receiveFrame(h.ticket, event(1, epoch, texture())); await flushMailbox();
    expect(h.controller.snapshot().frameMailbox).toBeUndefined(); expect(h.acknowledgements.acknowledgeFrame).not.toHaveBeenCalled();
    first.resolve({ state: "unknown", featureCount: 0, reason: "current-model-unavailable" }); await received;
    expect(h.controller.snapshot()).toMatchObject({ framesProcessed: 1, frameAckSuccesses: 1, active: true }); h.controller.stop();
  });
  it("validates source rollback on every arrival even while the active processing promise is held", async () => {
    const first = deferred<{ state: "observed"; featureCount: number; reason: string }>(), h = await runningOwned(() => first.promise);
    await h.controller.receiveFrame(h.ticket, event(2, epoch, texture())); await flushMailbox();
    await h.controller.receiveFrame(h.ticket, event(1, epoch, texture()));
    expect(h.controller.snapshot()).toMatchObject({ active: false, phase: "failed", reason: "nonincreasing-frame-clock", framesProcessed: 0 });
    expect(h.acknowledgements.acknowledgeFrame).toHaveBeenCalledOnce(); first.resolve({ state: "observed", featureCount: 1, reason: "late" }); await flushMailbox();
  });
  it("transport replacement synchronously retires its pending packet instead of acknowledging on a new handle", async () => {
    const first = deferred<{ state: "unknown"; featureCount: number; reason: string }>(), h = await runningOwned(() => first.promise);
    await h.controller.receiveFrame(h.ticket, event(1, epoch, texture())); await flushMailbox();
    const replacement = { acknowledgeFrame: vi.fn(async () => true), acknowledgeImu: vi.fn(async () => true) }; h.controller.setTransport(h.ticket, replacement);
    expect(h.controller.snapshot()).toMatchObject({ active: false, phase: "failed", reason: "owned-camera-transport-replaced" }); expect(h.reset).toHaveBeenCalledOnce();
    first.resolve({ state: "unknown", featureCount: 0, reason: "late" }); await flushMailbox(); expect(replacement.acknowledgeFrame).not.toHaveBeenCalled();
  });
});
describe("per-channel native ACK completion", () => {
  it("counts IMU fulfillment without inventing a pending frame ACK", async () => {
    const pending = deferred<boolean>(); const { controller: c, ticket, acknowledgements: ack } = await running();
    ack.acknowledgeFrame.mockReturnValueOnce(pending.promise);
    const frame = c.receiveFrame(ticket, event()); await c.receiveImu(ticket, imuEvent());
    expect(c.snapshot()).toMatchObject({ transportAcks: 1, frameAckSuccesses: 0, imuAckSuccesses: 1, auxiliaryAckSuccesses: 0 });
    pending.resolve(true); await frame;
    expect(c.snapshot()).toMatchObject({ transportAcks: 2, frameAckSuccesses: 1, imuAckSuccesses: 1, transportAckFailures: 0 }); c.stop();
  });
  it.each(["frame", "imu"] as const)("does not count rejected or truthy-nonboolean %s acknowledgements", async kind => {
    for (const rejected of [false, 1 as unknown as boolean]) {
      const { controller: c, ticket, acknowledgements: ack } = await running();
      (kind === "frame" ? ack.acknowledgeFrame : ack.acknowledgeImu).mockResolvedValueOnce(rejected);
      await (kind === "frame" ? c.receiveFrame(ticket, event()) : c.receiveImu(ticket, imuEvent()));
      expect(c.snapshot()).toMatchObject({ phase: "failed", transportAcks: 0, frameAckSuccesses: 0, imuAckSuccesses: 0, transportAckFailures: 1 });
    }
  });
  it.each(["frame", "imu"] as const)("ignores successful stale %s ACK after stop/restart", async kind => {
    const pending = deferred<boolean>(); const { controller: c, ticket, acknowledgements: ack } = await running();
    (kind === "frame" ? ack.acknowledgeFrame : ack.acknowledgeImu).mockReturnValueOnce(pending.promise);
    const work = kind === "frame" ? c.receiveFrame(ticket, event()) : c.receiveImu(ticket, imuEvent());
    c.stop(); await c.start(); pending.resolve(true); await work;
    expect(c.snapshot()).toMatchObject({ transportAcks: 0, frameAckSuccesses: 0, imuAckSuccesses: 0 }); c.stop();
  });
  it("requires the exact transport handle even when generation is unchanged", async () => {
    const pending = deferred<boolean>(); const { controller: c, ticket, acknowledgements: ack } = await running();
    ack.acknowledgeFrame.mockReturnValueOnce(pending.promise); const work = c.receiveFrame(ticket, event());
    c.setTransport(ticket, { acknowledgeFrame: async () => true, acknowledgeImu: async () => true });
    pending.resolve(true); await work;
    expect(c.snapshot()).toMatchObject({ transportAcks: 0, frameAckSuccesses: 0, imuAckSuccesses: 0 }); c.stop();
  });
});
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

describe("scoped native diagnostic reports", () => {
  it("keeps absent counters unknown and exact reported zero/Long values distinct", async () => {
    const { controller: c, ticket } = await running();
    await c.receiveFrame(ticket, event());
    expect(c.snapshot().nativeDiagnostics.frame?.details.droppedForUnacknowledgedFrame).toMatchObject({ state: "unknown", value: null, reason: "not-reported" });
    await c.receiveFrame(ticket, { ...event(2), droppedForUnacknowledgedFrame: "0", droppedUnmatchedCaptureResults: "9007199254740993",
      droppedBeforeCaptureResultWorker: "9223372036854775807", droppedBeforeMainDispatch: "12" });
    expect(c.snapshot().nativeDiagnostics.frame).toMatchObject({ generation: ticket, sessionEpoch: epoch, sourceToken: token("frame-transport", 2), envelopeAccepted: true,
      details: { droppedForUnacknowledgedFrame: { state: "reported", value: "0" }, droppedUnmatchedCaptureResults: { state: "reported", value: "9007199254740993" },
        droppedBeforeCaptureResultWorker: { state: "reported", value: "9223372036854775807" }, droppedBeforeMainDispatch: { state: "reported", value: "12" } } });
    await c.receiveImu(ticket, { ...imuEvent(), droppedSamples: "9007199254740993", droppedBatchesForUnacknowledgedImu: "0", requestedPeriodUs: 5000, observedCadence: null });
    expect(c.snapshot().nativeDiagnostics.imu?.details).toMatchObject({ droppedSamples: { state: "reported", value: "9007199254740993" },
      droppedBatchesForUnacknowledgedImu: { state: "reported", value: "0" }, requestedPeriodUs: { state: "reported", value: 5000 }, observedCadence: { state: "unknown", value: null } });
    expect(c.snapshot()).toMatchObject({ backendConsumedWatermark: null, metricPose: null, walkingHeadingRad: null });
  });
  it("marks malformed/overflow diagnostic counters failed without coercing them to zero", async () => {
    for (const bad of [0, -1, "-1", "01", "1.5", "9223372036854775808", "1".repeat(1000), {}, false]) {
      const { controller: c, ticket } = await running();
      await c.receiveFrame(ticket, { ...event(), droppedForUnacknowledgedFrame: bad });
      await c.receiveImu(ticket, { ...imuEvent(), droppedSamples: bad, requestedPeriodUs: "5000", observedCadence: { hz: 200 } });
      expect(c.snapshot().nativeDiagnostics.frame?.details.droppedForUnacknowledgedFrame).toMatchObject({ state: "failed", value: null });
      expect(c.snapshot().nativeDiagnostics.imu?.details).toMatchObject({ droppedSamples: { state: "failed", value: null },
        requestedPeriodUs: { state: "failed", value: null }, observedCadence: { state: "failed", value: null } });
      expect(c.snapshot()).toMatchObject({ active: true, backendConsumedWatermark: null, metricPose: null });
    }
  });
  it("retains exact raw native status and last explicit sensor report without inventing cadence", async () => {
    const { controller: c, ticket } = await running();
    const raw = { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "capturing-candidates", reason: "imu-availability",
      receiptElapsedRealtimeNs: "9007199254740993", sensors: { accelerometer: "requested", gyroscope: "failed" }, requestedPeriodUs: 5000, observedCadence: null };
    c.status(ticket, raw);
    const original = c.snapshot(); raw.sensors.accelerometer = "unavailable"; raw.reason = "changed-input";
    expect(original.nativeDiagnostics.status?.details).toMatchObject({ state: { value: "capturing-candidates" }, reason: { value: "imu-availability" },
      receiptElapsedRealtimeNs: { value: "9007199254740993" }, sensors: { accelerometer: { state: "reported", value: "requested" }, gyroscope: { state: "failed", value: "failed", reason: "native-registration-failed" } } });
    c.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "capturing-candidates", reason: "camera-bound-calibration-unknown" });
    expect(c.snapshot().nativeDiagnostics.status?.details.sensors.accelerometer).toMatchObject({ state: "unknown", value: null });
    expect(c.snapshot().nativeDiagnostics.sensorReport).toBe(original.nativeDiagnostics.sensorReport);
    expect(c.snapshot()).toMatchObject({ active: true, metricPose: null, cameraImuExtrinsics: null });
  });
  it("preserves unavailable and invalid sensor states and absence of a requested period", async () => {
    const { controller: c, ticket } = await running();
    c.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "capturing-candidates", reason: "imu-manager-unavailable",
      sensors: { accelerometer: "unavailable", gyroscope: "unavailable" } });
    expect(c.snapshot().nativeDiagnostics.sensorReport?.details).toMatchObject({ requestedPeriodUs: { state: "unknown", value: null },
      sensors: { accelerometer: { state: "reported", value: "unavailable" }, gyroscope: { state: "reported", value: "unavailable" } } });
    c.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "capturing-candidates", reason: 55, sensors: ["requested"],
      requestedPeriodUs: -1, receiptElapsedRealtimeNs: "9223372036854775808" });
    expect(c.snapshot().nativeDiagnostics.status?.details).toMatchObject({ reason: { state: "failed", value: null }, requestedPeriodUs: { state: "failed", value: null },
      receiptElapsedRealtimeNs: { state: "failed", value: null }, sensors: { accelerometer: { state: "failed", value: null }, gyroscope: { state: "failed", value: null } } });
  });
  it("clears retired diagnostics on restart and ignores stale status/frame/IMU callbacks", async () => {
    const { controller: c, ticket, acknowledgements: ack } = await running();
    await c.receiveFrame(ticket, { ...event(), droppedForUnacknowledgedFrame: "19" });
    c.stop(); expect(c.snapshot().nativeDiagnostics).toEqual({ status: null, sensorReport: null, auxiliarySensorReport: null, frame: null, imu: null, auxiliary: null });
    await c.start(); const fresh = c.snapshot().generation; c.setTransport(fresh, ack);
    c.status(fresh, { protocol: "walkthu-android-capture-v1", sessionEpoch: "fresh-native", state: "warming" }); const clean = c.snapshot();
    c.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "failed", reason: "stale-failure", sensors: { gyroscope: "failed" } });
    await c.receiveFrame(ticket, { ...event(2), droppedForUnacknowledgedFrame: "99" }); await c.receiveImu(ticket, { ...imuEvent(), droppedSamples: "99" });
    expect(c.snapshot()).toEqual(clean); expect(clean.nativeDiagnostics.status).toMatchObject({ generation: fresh, sessionEpoch: "fresh-native", details: { reason: { state: "unknown", value: null } } });
  });
  it("retains failed/rejected status provenance without restoring it to a new epoch", async () => {
    const { controller: c, ticket } = await running();
    c.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "failed", reason: "cleanup-failed", receiptElapsedRealtimeNs: "0" });
    expect(c.snapshot()).toMatchObject({ active: false, phase: "failed", nativeDiagnostics: { status: { generation: ticket, sessionEpoch: epoch,
      envelopeAccepted: false, details: { state: { value: "failed" }, reason: { value: "cleanup-failed" }, receiptElapsedRealtimeNs: { state: "reported", value: "0" } } } } });
    await c.start(); const fresh = c.snapshot().generation;
    c.status(fresh, { protocol: "walkthu-android-capture-v1", sessionEpoch: "fresh-native", state: "warming" });
    expect(c.snapshot().nativeDiagnostics.status?.details.reason).toMatchObject({ state: "unknown", value: null });
    c.status(fresh, { protocol: "walkthu-android-capture-v1", sessionEpoch: "unexpected-native", state: "warming", reason: "unexpected" });
    expect(c.snapshot().nativeDiagnostics.status).toMatchObject({ envelopeAccepted: false, sessionEpoch: "unexpected-native" });
    expect(c.snapshot()).toMatchObject({ phase: "failed", active: false });
  });
  it("hands immutable raw drop metadata to the real frontend and does not reset source reports for image geometry", async () => {
    const seen: NativeFeatureObservation[] = []; const { controller: c, ticket } = await running(createIndoorFeatureProcessor(value => { seen.push(value); }));
    c.status(ticket, { protocol: "walkthu-android-capture-v1", sessionEpoch: epoch, state: "capturing-candidates", reason: "imu-availability", sensors: { accelerometer: "requested", gyroscope: "requested" } });
    const first = { ...event(1, epoch, texture()), droppedForUnacknowledgedFrame: "9007199254740993" }; await c.receiveFrame(ticket, first); const before = c.snapshot();
    first.droppedForUnacknowledgedFrame = "0";
    await c.receiveFrame(ticket, { ...event(2, epoch, texture(2)), frameEpoch: "1", droppedForUnacknowledgedFrame: "9007199254740994" });
    expect(seen[0].rawNativeDiagnostics.droppedForUnacknowledgedFrame.value).toBe("9007199254740993");
    expect(before.nativeDiagnostics.frame?.details.droppedForUnacknowledgedFrame.value).toBe("9007199254740993");
    expect(c.snapshot().nativeDiagnostics.frame?.details.droppedForUnacknowledgedFrame.value).toBe("9007199254740994");
    expect(c.snapshot().nativeDiagnostics.sensorReport).toBe(before.nativeDiagnostics.sensorReport);
    expect(Object.isFrozen(before.nativeDiagnostics)).toBe(true); expect(Object.isFrozen(seen[0].rawNativeDiagnostics)).toBe(true);
    expect(Object.isFrozen(seen[0].rawNativeDiagnostics.droppedForUnacknowledgedFrame)).toBe(true);
    expect(c.snapshot()).toMatchObject({ backendConsumedWatermark: null, metricPose: null });
  });
});

function auxiliaryEvent(index = 1, session = epoch) {
  return { protocol: "walkthu-android-capture-v1", kind: "auxiliary-candidates", token: token("auxiliary",index,session), sessionEpoch: session,
    sourceClockId: "android-elapsed-realtime", sourceClockUnit: "ns", droppedSamples: "9007199254740993", droppedBatchesForUnacknowledgedAuxiliary: "0",
    metricPose: null, walkingHeadingRad: null, floorChange: null, acquisitionQualification: "unknown", samples: [
      { kind: "magnetic-field", typeRaw: 2, registrationId: `${session}:registered-magnetic-field`, registrationEpoch: `${session}:sensor-registrations`,
        observationOrdinal: index * 2, timestampNs: (imageNs+BigInt(index)).toString(), receiptElapsedRealtimeNs: (imageNs+100000n+BigInt(index)).toString(), values: [10,-20,30],
        unit: "uT", accuracyRaw: 2, coordinateFrame: "android-sensor-device", requestedPeriodUs: 20000, observedCadence: null, axisTransform: null },
      { kind: "pressure", typeRaw: 6, registrationId: `${session}:registered-pressure`, registrationEpoch: `${session}:sensor-registrations`,
        observationOrdinal: index * 2+1, timestampNs: (imageNs+BigInt(index)).toString(), receiptElapsedRealtimeNs: (imageNs+100000n+BigInt(index)).toString(), values: [1013.25],
        unit: "hPa", accuracyRaw: 3, coordinateFrame: "scalar-pressure", requestedPeriodUs: 100000, observedCadence: null, axisTransform: null },
    ] };
}
const microtasks = async () => { for (let i=0;i<12;i++) await Promise.resolve(); };
const readResponse = (session = epoch) => ({ status:"available", reason:"native-read", sessionEpoch:session,
  clockId:"android-elapsed-realtime",valueNs:"9007199254740993",unit:"ns",semantics:"native-read" });
async function clockCapture(read?: ()=>Promise<unknown>, now = ()=>10) {
  const handle={ acknowledgeFrame:vi.fn(async()=>true), acknowledgeImu:vi.fn(async()=>true), acknowledgeAuxiliary:vi.fn(async()=>true),
    ...(read ? {readElapsedRealtimeClock:read} : {}) };
  const controller=new IndoorCaptureController({available:true,requestPermission:async()=>({granted:true}),nowSessionMs:now});
  controller.setMounted(true);await controller.start();const ticket=controller.snapshot().generation;controller.setTransport(ticket,handle);
  controller.status(ticket,{protocol:"walkthu-android-capture-v1",state:"warming",sessionEpoch:epoch});
  return {controller,ticket,handle};
}
describe("actual native getter, auxiliary and checked metadata ingress",()=>{
  it("brackets the actual exact-ns native call and leaves relative rate/mapping/physical acquisition UNKNOWN",async()=>{
    const wait=deferred<unknown>();let now=10;const read=vi.fn(()=>wait.promise);
    const {controller:c,ticket}=await clockCapture(read,()=>now);expect(read).toHaveBeenCalledOnce();
    expect(c.snapshot().nativeClockRead).toMatchObject({state:"pending",hostBeforeMs:10,hostAfterMs:null});
    now=14;wait.resolve(readResponse());await microtasks();
    const d=c.snapshot().nativeClockRead;expect(d).toMatchObject({state:"unknown",reason:"relative-clock-rate-unbounded",hostBeforeMs:10,hostAfterMs:14,
      response:{valueNs:"9007199254740993"},bracket:{rate:null},mapping:{mapping:null,physicalAcquisitionErrorMs:null}});
    await c.readNativeClock(ticket);expect(read).toHaveBeenCalledOnce();expect(Object.isFrozen(d?.bracket?.scope)).toBe(true);
  });
  it("keeps one actual read in flight across stop/restart and ignores the late old reply",async()=>{
    const wait=deferred<unknown>(),read=vi.fn(()=>wait.promise);const {controller:c,ticket,handle}=await clockCapture(read);
    c.stop();await c.start();const fresh=c.snapshot().generation;c.setTransport(fresh,handle);c.status(fresh,{protocol:"walkthu-android-capture-v1",state:"warming",sessionEpoch:"fresh-native"});
    const snapshot=c.snapshot();expect(snapshot.nativeClockRead?.reason).toBe("prior-native-read-still-pending");
    wait.resolve(readResponse());await microtasks();expect(c.snapshot()).toEqual(snapshot);expect(read).toHaveBeenCalledOnce();
    await c.readNativeClock(ticket);expect(read).toHaveBeenCalledOnce();
  });
  it("retires a current-generation old view handle while preserving one actual native read flight",async()=>{
    const wait=deferred<unknown>(),read=vi.fn(()=>wait.promise);const {controller:c,ticket}=await clockCapture(read);
    const replacement={acknowledgeFrame:async()=>true,acknowledgeImu:async()=>true,readElapsedRealtimeClock:vi.fn(async()=>readResponse())};
    c.setTransport(ticket,replacement);const pending=c.snapshot();expect(pending.nativeClockRead?.reason).toBe("prior-native-read-still-pending");
    wait.resolve(readResponse());await microtasks();expect(c.snapshot()).toEqual(pending);expect(replacement.readElapsedRealtimeClock).not.toHaveBeenCalled();
    await c.readNativeClock(ticket);expect(replacement.readElapsedRealtimeClock).toHaveBeenCalledOnce();expect(c.snapshot().nativeClockRead?.reason).toBe("relative-clock-rate-unbounded");
  });
  it("fails and retires a same-scope decreasing native clock across two real reads without inferring an offset",async()=>{
    let now=10;const read=vi.fn().mockResolvedValueOnce(readResponse()).mockResolvedValueOnce({...readResponse(),valueNs:"9007199254740992"});
    const {controller:c,ticket}=await clockCapture(read,()=>now);await microtasks();expect(c.snapshot().nativeClockRead?.reason).toBe("relative-clock-rate-unbounded");
    now=1010;await c.readNativeClock(ticket);expect(read).toHaveBeenCalledTimes(2);
    expect(c.snapshot().nativeClockRead).toMatchObject({state:"failed",reason:"native-clock-read-rollback",response:{valueNs:"9007199254740992"},bracket:null,mapping:null});
    now=2010;await c.readNativeClock(ticket);expect(read).toHaveBeenCalledTimes(2);expect(c.snapshot().active).toBe(true);
  });
  it("retains equal native reads as unknown resolution and resets the read watermark only on a new transport scope",async()=>{
    let now=10;const read=vi.fn(async()=>readResponse());const {controller:c,ticket}=await clockCapture(read,()=>now);await microtasks();now=1010;
    await c.readNativeClock(ticket);expect(c.snapshot().nativeClockRead?.reason).toBe("relative-clock-rate-unbounded");expect(read).toHaveBeenCalledTimes(2);
    const replacement={acknowledgeFrame:async()=>true,acknowledgeImu:async()=>true,readElapsedRealtimeClock:vi.fn(async()=>({...readResponse(),valueNs:"1"}))};
    c.setTransport(ticket,replacement);await microtasks();expect(c.snapshot().nativeClockRead?.reason).toBe("relative-clock-rate-unbounded");
    expect(c.snapshot().nativeClockRead?.response?.valueNs).toBe("1");
  });
  it("reports optional-method absence separately from unavailable/failed/malformed/foreign native responses",async()=>{
    const absent=await clockCapture();expect(absent.controller.snapshot().nativeClockRead?.reason).toBe("native-clock-method-unavailable");
    for(const response of [{...readResponse(),status:"unavailable",sessionEpoch:null,valueNs:null},
      {...readResponse(),status:"failed",sessionEpoch:null,valueNs:null}, {...readResponse(),valueNs:9007199254740992},readResponse("other-native")]) {
      const {controller:c}=await clockCapture(async()=>response);await microtasks();
      expect(c.snapshot().nativeClockRead?.state).toBe(response.status==="unavailable"?"unknown":"failed");
      expect(c.snapshot().nativeClockRead?.mapping).toBeNull();expect(c.snapshot().active).toBe(true);
    }
  });
  it("records native call failure/host rollback honestly without replacing either by a zero-precision clock",async()=>{
    const rejected=await clockCapture(async()=>{throw new Error("authored native failure");});await microtasks();expect(rejected.controller.snapshot().nativeClockRead?.state).toBe("failed");
    const wait=deferred<unknown>();let now=10;const {controller:c}=await clockCapture(()=>wait.promise,()=>now);now=9;wait.resolve(readResponse());await microtasks();
    expect(c.snapshot().nativeClockRead).toMatchObject({state:"failed",reason:"host-clock-invalid-after-read",hostBeforeMs:10,hostAfterMs:9});
  });
  it("preserves requested IMU availability when the separate auxiliary status arrives",async()=>{
    const {controller:c,ticket}=await clockCapture();c.status(ticket,{protocol:"walkthu-android-capture-v1",sessionEpoch:epoch,state:"capturing-candidates",reason:"imu-availability",sensors:{accelerometer:"requested",gyroscope:"failed"},requestedPeriodUs:5000});
    const original=c.snapshot().nativeDiagnostics.sensorReport;
    c.status(ticket,{protocol:"walkthu-android-capture-v1",sessionEpoch:epoch,state:"capturing-candidates",reason:"auxiliary-availability",sensors:{"magnetic-field":"requested",pressure:"unavailable"},requestedPeriodUs:{"magnetic-field":20000,pressure:100000}});
    expect(c.snapshot().nativeDiagnostics.sensorReport).toBe(original);
    expect(c.snapshot().nativeDiagnostics.auxiliarySensorReport?.details.sensors).toMatchObject({magnetic:{value:"requested"},pressure:{value:"unavailable"}});
  });
  it("preserves raw magnetic uT/pressure hPa with distinct transport ACK and no IMU/heading/floor interpretation",async()=>{
    let seen:unknown;const processor={processFrame:async()=>({state:"unknown" as const,featureCount:0,reason:"not-used"}),processAuxiliary:async(v:unknown)=>{seen=v;},reset(){}};
    const {controller:c,ticket}=await running(processor);const ack={acknowledgeFrame:vi.fn(async()=>true),acknowledgeImu:vi.fn(async()=>true),acknowledgeAuxiliary:vi.fn(async()=>true)};c.setTransport(ticket,ack);
    const p=auxiliaryEvent();await c.receiveAuxiliary(ticket,p);p.samples[0].values[0]=999;
    expect(seen).toMatchObject({samples:[{unit:"uT",values:[10,-20,30]},{unit:"hPa",values:[1013.25]}],droppedSamples:{value:"9007199254740993"},metricPose:null,walkingHeadingRad:null,floorChange:null});
    expect(ack.acknowledgeAuxiliary).toHaveBeenCalledWith(token("auxiliary"));expect(ack.acknowledgeImu).not.toHaveBeenCalled();
    expect(c.snapshot()).toMatchObject({auxiliarySamplesReceived:2,auxiliaryBatchesProcessed:1,imuSamplesReceived:0,backendConsumedWatermark:null,metricPose:null});
  });
  it("rejects auxiliary clock/unit/scope/ordinal contradictions and missing actual ACK instead of pretending consumption",async()=>{
    for(const change of [(p:ReturnType<typeof auxiliaryEvent>)=>{p.samples[0].unit="hPa";},(p:ReturnType<typeof auxiliaryEvent>)=>{p.samples[0].registrationId="foreign";},
      (p:ReturnType<typeof auxiliaryEvent>)=>{p.samples[1].observationOrdinal=p.samples[0].observationOrdinal;},(p:ReturnType<typeof auxiliaryEvent>)=>{p.samples[0].timestampNs="9223372036854775808";}]) {
      const {controller:c,ticket}=await clockCapture();const p=auxiliaryEvent();change(p);await c.receiveAuxiliary(ticket,p);expect(c.snapshot().phase).toBe("failed");expect(c.snapshot().backendConsumedWatermark).toBeNull();
    }
    const {controller:c,ticket}=await running();await c.receiveAuxiliary(ticket,auxiliaryEvent());expect(c.snapshot().reason).toBe("transport-ack-failed");
  });
  it("keeps bounded auxiliary processing independent and rejects same-owner backpressure",async()=>{
    const wait=deferred<void>();const {controller:c,ticket}=await running({processFrame:async()=>({state:"unknown",featureCount:0,reason:"not-used"}),processAuxiliary:()=>wait.promise,reset(){}});
    c.setTransport(ticket,{acknowledgeFrame:async()=>true,acknowledgeImu:async()=>true,acknowledgeAuxiliary:async()=>true});
    const pending=c.receiveAuxiliary(ticket,auxiliaryEvent());await c.receiveAuxiliary(ticket,auxiliaryEvent(2));expect(c.snapshot().reason).toBe("auxiliary-backpressure-violation");
    wait.resolve();await pending;expect(c.snapshot().auxiliaryBatchesProcessed).toBe(0);
  });
  it("adds checked metadata to real frame processing without inventing ownership, K, native frame or acquisition mapping",async()=>{
    let seen:NativeCaptureFrame|null=null;const {controller:c,ticket}=await running({processFrame:async value=>{seen=value;return{state:"unknown",featureCount:0,reason:"authored"};},reset(){}});
    const p={...event(),cameraBindingEpoch:`${epoch}:camera-binding`,opticalFrameId:`${epoch}:logical-camera-output`,opticalEpoch:"0",observationOrdinal:1,
      sensorMetadata:{registrationEpoch:`${epoch}:sensor-registrations`,sensors:[]},sensorToBufferTransformMatrix:[1,0,0,0,1,0,0,0,1],matrixPopulationEvidence:null};
    await c.receiveFrame(ticket,p);const q=(seen as NativeCaptureFrame|null)?.metadataQualification;
    expect(q?.status).toBe("unknown");expect(q?.raw).toMatchObject({cameraBindingEpoch:`${epoch}:camera-binding`,sensorToBufferTransformMatrix:[1,0,0,0,1,0,0,0,1]});
    expect(q).toMatchObject({estimatorAdmission:false,sourceQualifiedHardware:false,cameraToImu:null,sourceToSessionMapping:null,metricPose:null});
    expect(Object.isFrozen(q?.raw)).toBe(true);expect(c.snapshot().frameMetadata).toBe(q);
  });
  it("keeps missing old-runtime metadata unknown and current raw metadata scope conflicts non-admitting",async()=>{
    const {controller:c,ticket}=await running();await c.receiveFrame(ticket,event());expect(c.snapshot().frameMetadata?.status).toBe("unknown");
    await c.receiveFrame(ticket,{...event(2),cameraBindingEpoch:"foreign-binding",opticalFrameId:`${epoch}:logical-camera-output`,opticalEpoch:"0",observationOrdinal:2,sensorMetadata:{registrationEpoch:`${epoch}:sensor-registrations`,sensors:[]}});
    expect(c.snapshot().frameMetadata?.status).toBe("unknown");expect(c.snapshot().frameMetadata?.estimatorAdmission).toBe(false);
  });
});

describe("camera mount history admission",()=>{
  it("records declared participant/unbrokered history synchronously before making the native view active",async()=>{
    for(const history of ["native-participant","unbrokered-history-recorded"] as const){
      const order:string[]=[];const c=new IndoorCaptureController({available:true,requestPermission:async()=>({granted:true}),
        beforeNativeCameraMount:()=>{order.push("native-history");return history;},onChange:s=>{if(s.active)order.push("view-active");}});
      c.setMounted(true);expect(await c.start()).toBe(true);expect(order).toEqual(["native-history","view-active"]);
      expect(c.snapshot().cameraHandoffHistory).toMatchObject({state:"reported",value:history});
      expect(c.snapshot().cameraHandoffHistory.reason).toContain("not-release-proof");
      c.stop();expect(c.snapshot().cameraHandoffHistory).toMatchObject({state:"unknown",value:null,reason:"capture-retired-release-unproven"});
    }
  });
  it("refuses native mounting when actual history registration fails and never reports closure",async()=>{
    const c=new IndoorCaptureController({available:true,requestPermission:async()=>({granted:true}),beforeNativeCameraMount:()=>{throw new Error("authored broker failure");}});
    c.setMounted(true);expect(await c.start()).toBe(false);expect(c.snapshot()).toMatchObject({active:false,phase:"failed",reason:"camera-history-registration-failed",cameraHandoffHistory:{state:"failed",value:null}});
  });
  it("cannot register a canceled permission owner or resurrect a synchronously retired mount",async()=>{
    const wait=deferred<{granted:boolean}>(),gate=vi.fn(()=>"native-participant" as const);
    const c=new IndoorCaptureController({available:true,requestPermission:()=>wait.promise,beforeNativeCameraMount:gate});c.setMounted(true);const pending=c.start();c.stop();wait.resolve({granted:true});
    expect(await pending).toBe(false);await microtasks();expect(gate).not.toHaveBeenCalled();
    const reentrant:IndoorCaptureController=new IndoorCaptureController({available:true,requestPermission:async()=>({granted:true}),beforeNativeCameraMount:()=>{reentrant.stop();return"native-participant";}});
    reentrant.setMounted(true);expect(await reentrant.start()).toBe(false);expect(reentrant.snapshot().active).toBe(false);
  });
});


describe("unrotated pixels versus presentation rotation", () => {
  it("keeps actual frontend tracks while retaining changing upright rotation provenance", async () => {
    const seen: NativeFeatureObservation[] = []; const p = createIndoorFeatureProcessor(value => { seen.push(value); });
    const { controller: c, ticket } = await running(p);
    for (const [index, rotation] of [0, 90, 180, 270].entries()) {
      const frame = event(index + 1, epoch, texture(index)); frame.rotationDegreesToUpright = rotation;
      await c.receiveFrame(ticket, frame);
    }
    expect(seen.map(value => value.rotationDegreesToUpright)).toEqual([0, 90, 180, 270]);
    expect(seen.map(value => value.observations.state)).toEqual(["seeded", "observed", "observed", "observed"]);
    expect(new Set(seen.map(value => value.observations.provenance?.imageTransformId)).size).toBe(1);
    expect(seen[3].observations.observations.length).toBeGreaterThanOrEqual(8);
    expect(c.snapshot()).toMatchObject({ active: true, framesProcessed: 4, metricPose: null }); c.stop();
  });
  it("still reseeds when actual source resolution changes with identical output dimensions", async () => {
    const seen: NativeFeatureObservation[] = []; const { controller: c, ticket } = await running(createIndoorFeatureProcessor(value => { seen.push(value); }));
    await c.receiveFrame(ticket, event(1, epoch, texture()));
    const next = event(2, epoch, texture(1)); next.sourceDimensions = [800, 600]; next.cropRect = [0, 0, 800, 600]; next.sourceRowStride = 800;
    await c.receiveFrame(ticket, next);
    expect(seen[1].observations.state).toBe("seeded");
    expect(seen[1].observations.provenance?.imageTransformId).not.toBe(seen[0].observations.provenance?.imageTransformId); c.stop();
  });
  it("still resets the frontend on a native source geometry epoch change", async () => {
    const seen: NativeFeatureObservation[] = []; const { controller: c, ticket } = await running(createIndoorFeatureProcessor(value => { seen.push(value); }));
    await c.receiveFrame(ticket, event(1, epoch, texture()));
    const next = event(2, epoch, texture(1)); next.frameEpoch = "1"; await c.receiveFrame(ticket, next);
    expect(seen[1].observations.state).toBe("seeded"); expect(seen[1].rawFrameEpoch).toBe("1"); c.stop();
  });
  it("refuses actually rotated pixels rather than treating them as display metadata", async () => {
    const seen: NativeFeatureObservation[] = []; const { controller: c, ticket } = await running(createIndoorFeatureProcessor(value => { seen.push(value); }));
    await c.receiveFrame(ticket, event(1, epoch, texture()));
    await c.receiveFrame(ticket, { ...event(2, epoch, texture(1)), rotationAppliedToPixels: true });
    expect(seen).toHaveLength(1); expect(c.snapshot()).toMatchObject({ active: false, phase: "failed", featureCount: 0 });
  });
});

describe("effect-owned synchronous capture observers",()=>{
  it("keeps same-function subscriptions independently owned and retires before presentation is suppressed",async()=>{
    const presentation=vi.fn(),observed=vi.fn(),throwing=vi.fn(()=>{throw Error("authored optional journal failure");});
    const controller=new IndoorCaptureController({available:true,requestPermission:async()=>({granted:true}),onChange:presentation});
    expect(presentation).not.toHaveBeenCalled();
    controller.setMounted(true);await controller.start();
    const removeFirst=controller.observeSnapshots(observed),removeSecond=controller.observeSnapshots(observed),removeThrowing=controller.observeSnapshots(throwing);
    const ticket=controller.snapshot().generation;
    controller.status(ticket,{protocol:"walkthu-android-capture-v1",sessionEpoch:epoch,state:"warming"});
    expect(observed).toHaveBeenCalledTimes(2);expect(controller.snapshot().active).toBe(true);
    removeFirst();observed.mockClear();presentation.mockClear();controller.setMounted(false);
    expect(observed).toHaveBeenCalledOnce();expect(observed.mock.calls[0][0]).toMatchObject({active:false,phase:"idle"});
    expect(presentation).not.toHaveBeenCalled();expect(throwing).toHaveBeenCalledTimes(2);
    removeSecond();removeThrowing();observed.mockClear();controller.stop("later-stop");expect(observed).not.toHaveBeenCalled();
  });
});

describe("reported retained32 IMU transport provenance",()=>{
  it("preserves the explicit native policy/capacity in the owned batch and scoped diagnostics without backend consumption",async()=>{
    const received: Parameters<NonNullable<IndoorCaptureProcessor["processImu"]>>[0][]=[];
    const h=await running({processFrame:()=>({state:"unknown",featureCount:0,reason:"authored"}),processImu:batch=>{received.push(batch);},reset(){}});
    await h.controller.receiveImu(h.ticket,{...imuEvent(),imuTransportPolicy:"retain-pending-32/v1",pendingImuCapacity:32,droppedSamples:"7",droppedBatchesForUnacknowledgedImu:"0"});
    expect(received).toHaveLength(1);
    expect(received[0].nativeDiagnostics).toMatchObject({imuTransportPolicy:{state:"reported",value:"retain-pending-32/v1"},pendingImuCapacity:{state:"reported",value:32},droppedSamples:{value:"7"}});
    expect(h.controller.snapshot().nativeDiagnostics.imu?.details).toEqual(received[0].nativeDiagnostics);
    expect(h.controller.snapshot()).toMatchObject({imuAckSuccesses:1,backendConsumedWatermark:null,metricPose:null});
  });
  it("keeps absent older fields unknown and malformed or incompatible reports failed without inventing policy",async()=>{
    const h=await running();await h.controller.receiveImu(h.ticket,imuEvent());
    expect(h.controller.snapshot().nativeDiagnostics.imu?.details).toMatchObject({imuTransportPolicy:{state:"unknown",value:null},pendingImuCapacity:{state:"unknown",value:null}});
    await h.controller.receiveImu(h.ticket,{...imuEvent(2),imuTransportPolicy:"unreviewed/v9",pendingImuCapacity:128});
    expect(h.controller.snapshot().nativeDiagnostics.imu?.details).toMatchObject({imuTransportPolicy:{state:"failed",value:null},pendingImuCapacity:{state:"failed",value:null}});
    expect(h.controller.snapshot()).toMatchObject({active:true,imuAckSuccesses:2,backendConsumedWatermark:null,metricPose:null});
  });
});
