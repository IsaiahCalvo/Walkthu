import { describe, expect, it } from "vitest";
import { qualifyAndroidCaptureFrame } from "./android-capture-qualification";
import type { AndroidCaptureOwner } from "./android-capture-qualification";

// Authored DTOs matching native stage-C 512f8ca; these are not hardware recordings.
const stamp = "1000000000123456789", receipt = "1000000000124456789";
function current(): AndroidCaptureOwner {
  return { sessionEpoch: "session", cameraBindingEpoch: "camera", frameId: "image", frameEpoch: "1",
    opticalFrameId: "logical-output", opticalEpoch: "1",
    sourceClock: { id: "android-camera-imageinfo", epoch: "session", value: stamp, unit: "ns", semantics: "api-image-timestamp" },
    sensorRegistrationEpoch: "sensors", accelerometerRegistrationId: "accel", gyroscopeRegistrationId: "gyro" };
}
function frames() {
  return [
    { type: 0, serial: 0, callbackOrdinal: 10, receiptElapsedRealtimeNs: "100", floatValues: null as number[] | null, intValues: null as number[] | null, acquisitionTimestampNs: null as string | null },
    { type: 65539, serial: 1, callbackOrdinal: 11, receiptElapsedRealtimeNs: "101", floatValues: [0,1,0,10,-1,0,0,20,0,0,1,30] as number[] | null, intValues: null as number[] | null, acquisitionTimestampNs: null as string | null },
    { type: 1, serial: 0, callbackOrdinal: 12, receiptElapsedRealtimeNs: "102", floatValues: null as number[] | null, intValues: null as number[] | null, acquisitionTimestampNs: null as string | null },
  ];
}
function sensor(type: number, registrationId: string) {
  return { registrationId, registrationEpoch: "sensors", registered: true as boolean | null, registrationState: "requested",
    observationState: "observed", typeRaw: type, id: null, name: null, vendor: null, stringType: null, version: null,
    wakeUp: false, dynamic: false, composite: null, physicalSourceEvidence: null, vectorFrame: "android-sensor-device",
    clockFamily: "android-elapsed-realtime-ns", additionalInfoSupported: true, requestedPeriodUs: 5000,
    lastVector: [2,3,4], lastVectorTimestampNs: "1000000000123356789", additionalInfo: frames(),
    additionalInfoCompleteness: "complete-bounded-api-frame-set", additionalInfoDroppedFrames: "0", placement: null };
}
function fixture() {
  const c = current();
  return { protocol: "walkthu-android-capture-v1", kind: "camera-frame-candidate", sessionEpoch: c.sessionEpoch,
    cameraBindingEpoch: c.cameraBindingEpoch, frameId: c.frameId, frameEpoch: c.frameEpoch,
    opticalFrameId: c.opticalFrameId, opticalEpoch: c.opticalEpoch, observationOrdinal: 100,
    sourceClock: { ...c.sourceClock, timestampSource: "api-reported-realtime" },
    receiptClock: { id: "android-elapsed-realtime", epoch: "session", value: receipt, unit: "ns", semantics: "receipt-only" },
    dispatchElapsedRealtimeNs: "1000000000124456790", opticalContextMatched: true, captureResultMatched: true, captureResultFrameNumber: "42",
    opticalFrameQualification: "logical-output-candidate;physical-lens-binding-unknown",
    rawCameraCharacteristics: { source: "Camera2CameraInfo.getCameraCharacteristic-at-logical-camera-bind",
      scope: "logical-camera-info;physical-lens-characteristics-binding-unknown", activeArrayRect: [0,0,640,480],
      preCorrectionActiveArrayRect: [0,0,640,480], timestampSourceRaw: 1, sensorOrientationDegreesRaw: 90,
      lensFacingRaw: 1, lensPoseReferenceRaw: 1, lensPoseReferenceSource: "CameraCharacteristics.LENS_POSE_REFERENCE",
      physicalCharacteristicsMatch: null, readBeforeElapsedRealtimeNs: "50", readAfterElapsedRealtimeNs: "60",
      readClockSemantics: "native-processing-bracket-not-acquisition" },
    sensorToBufferTransformMatrix: [1,0,0,0,1,0,0,0,1], matrixSource: "ImageInfo.getSensorToBufferTransformMatrix;ACTIVE-to-buffer",
    imageInfoImplementationClass: "androidx.camera.core.AutoValue_ImmutableImageInfo", matrixPopulationEvidence: null,
    matrixQualification: "unknown;interface-default-identity-is-not-evidence", sensorMetadata: {
      registrationEpoch: "sensors", sensors: [sensor(1,"accel"), sensor(4,"gyro")],
      droppedMismatchedSensorCallbacks: "0", droppedAdditionalInfoCallbacks: "0", auxiliaryDroppedSamples: "0",
      auxiliaryDroppedBatchesForUnacknowledged: "0", primaryGyroscopeBinding: null, cameraImuExtrinsics: null },
    captureResult: { sensorTimestampNs: stamp, exposureDurationNs: "500", rollingShutterSkewNs: "900",
      androidLensIntrinsicCalibration: [512,510,320,240,2], androidLensDistortion: [0,0,0,0,0], cropRegion: [0,0,640,480],
      poseRotationXyzw: [0,0,0,1], poseTranslationMetersDeviceAxes: [.02,.01,0], poseSource: "capture-result", poseReference: null,
      distortionCorrectionModeRaw: 0, sensorPixelModeRaw: 0, zoomRatioRaw: 1, rotateAndCropModeRaw: 0,
      videoStabilizationModeRaw: 0, opticalStabilizationModeRaw: 0, extensionModeRaw: null, extensionRequestedByModule: false,
      modeInterpretation: "raw-native-integer-constants;no-inferred-defaults" },
    sourceDimensions: [640,480], cropRect: [0,0,640,480], sourceRowStride: 640, sourcePixelStride: 1,
    rotationDegreesToUpright: 90, rotationAppliedToPixels: false, mirroring: "unknown",
    outputWidth: 160, outputHeight: 120, outputRowStride: 160, format: "gray8",
    pixelTransform: "sourceX=left+floor((2*x+1)*cropWidth/(2*outputWidth));sourceY=top+floor((2*y+1)*cropHeight/(2*outputHeight));no-rotation",
    pixelsBase64: "authored-private-raster-do-not-copy", droppedForUnacknowledgedFrame: "2", droppedUnmatchedCaptureResults: "3",
    droppedBeforeCaptureResultWorker: "4", droppedBeforeMainDispatch: "5", backendCalibrationEligible: false,
  };
}

// Same authored DTO family as the existing normalization tests; no camera or pixel access.
const qualify = (value: unknown) => qualifyAndroidCaptureFrame(value, current());
describe("explicit native output profile metadata admission", () => {
  it("retains legacy default metadata without inventing an explicit profile", () => {
    const out = qualify(fixture()); expect(out.status).toBe("candidate"); expect(out.raw?.outputProfile).toBeNull();
    expect(out.estimatorAdmission).toBe(false); expect(out.metricPose).toBeNull();
  });
  it.each(["diagnostic-160x120", "tracking-320x240"])("admits exact declared %s raster without adding authority", outputProfile => {
    const f = fixture(), large = outputProfile === "tracking-320x240";
    Object.assign(f, { outputProfile, outputWidth: large ? 320 : 160, outputHeight: large ? 240 : 120, outputRowStride: large ? 320 : 160 });
    const out = qualify({ nativeEvent: f }); expect(out.status).toBe("candidate"); expect(out.raw?.outputProfile).toBe(outputProfile);
    expect(out.scope?.sourceClock.value).toBe(stamp); expect((out.raw?.receiptClock as Record<string, unknown>).value).toBe(receipt);
    expect(out.geometry?.geometry).toBeNull(); expect(out.sourceQualifiedHardware).toBe(false); expect(out.estimatorAdmission).toBe(false);
    expect(out.metricPose).toBeNull(); expect(out.sourceToSessionMapping).toBeNull(); expect(out.clockMappingErrorNs).toBeNull();
  });
  it.each([null, undefined, "", "tracking-1280x720", 1, true])("rejects malformed declared profile %s", outputProfile => {
    expect(qualify({ ...fixture(), outputProfile }).status).toBe("failed");
  });
  it("rejects accessor profile without running it", () => {
    let called = false; const f = fixture(); Object.defineProperty(f, "outputProfile", { get() { called = true; return "tracking-320x240"; } });
    expect(qualify(f).status).toBe("failed"); expect(called).toBe(false);
  });
  it.each([
    { outputWidth: 320, outputHeight: 240, outputRowStride: 320 }, // enlarged raster cannot be legacy diagnostic
    { outputProfile: "diagnostic-160x120", outputWidth: 320, outputHeight: 240, outputRowStride: 320 },
    { outputProfile: "tracking-320x240", outputWidth: 321, outputHeight: 240, outputRowStride: 321 },
    { outputProfile: "tracking-320x240", outputWidth: 320, outputHeight: 241, outputRowStride: 320 },
    { outputProfile: "tracking-320x240", outputWidth: 160, outputHeight: 120, outputRowStride: 160 },
    { outputProfile: "tracking-320x240", outputWidth: 320, outputHeight: 200, outputRowStride: 320 },
  ])("rejects oversized or mixed-resolution output %#", delta => { expect(qualify({ ...fixture(), ...delta }).status).toBe("failed"); });
  it.each([
    { outputRowStride: 640 }, { format: "jpeg" }, { rotationAppliedToPixels: true },
    { mirroring: "false" }, { pixelTransform: "scaled-but-unspecified" },
  ])("rejects contradictory declared raster flags %#", delta => {
    expect(qualify({ ...fixture(), outputProfile: "tracking-320x240", outputWidth: 320, outputHeight: 240, outputRowStride: 320, ...delta }).status).toBe("failed");
  });
  it.each([
    { sourceDimensions: [640,480], cropRect: [0,0,640,360], sourceRowStride: 640, outputWidth: 320, outputHeight: 180, outputRowStride: 320 },
    { sourceDimensions: [120,640], cropRect: [0,0,120,640], sourceRowStride: 120, outputWidth: 45, outputHeight: 240, outputRowStride: 45 },
    { sourceDimensions: [8,6], cropRect: [1,1,7,5], sourceRowStride: 8, outputWidth: 6, outputHeight: 4, outputRowStride: 6 },
  ])("accepts the original cropped/isotropic/no-upsample dimensions %#", delta => {
    const out = qualify({ ...fixture(), outputProfile: "tracking-320x240", ...delta });
    expect(out.status).not.toBe("failed"); expect(out.raw?.outputWidth).toBe(delta.outputWidth); expect(out.metricPose).toBeNull();
  });
});
