import { describe, expect, it } from "vitest";
import { qualifyAndroidCaptureFrame } from "./android-capture-qualification";
import type { AndroidCaptureOwner } from "./android-capture-qualification";
import { ownFactoryCameraBinding } from "./android-factory-camera-rotation";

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
const qualify = (f = fixture()) => qualifyAndroidCaptureFrame(f, current());
const data = (value: unknown) => value as Record<string, unknown>;

function factoryFixture() {
  const event = { ...fixture(), factoryCameraIdentity: {
    protocol: "walkthu-single-camera-identity/v1", sessionEpoch: "session", cameraBindingEpoch: "camera", androidApi: 35,
    availableCapabilitiesRaw: [0, 1], activePhysicalCameraToken: null, boundCameraToken: "0", characteristicsCameraToken: "0",
    captureSessionDeviceCameraToken: "0", poseReferenceCameraToken: "0", poseResultCameraToken: "0",
    characteristicsSource: "Camera2CameraInfo.getCameraCharacteristic", resultSource: "CameraCaptureSession.device.id+TotalCaptureResult",
    characteristicsReadBeforeElapsedRealtimeNs: "50", characteristicsReadAfterElapsedRealtimeNs: "60",
    lensPoseReferenceRaw: 1, lensPoseReferenceSource: "CameraCharacteristics.LENS_POSE_REFERENCE",
  } };
  const owner: AndroidCaptureOwner = { ...current(), factoryCameraBinding: ownFactoryCameraBinding(event.factoryCameraIdentity, current()),
    factoryObservationOrdinal: 100, factoryCaptureResultFrameNumber: "42" };
  return { event, owner };
}

describe("optional factory rotation qualification", () => {
  it("joins the independently retained bind and leaves all existing physical authorities unchanged", () => {
    const { event, owner } = factoryFixture(), out = qualifyAndroidCaptureFrame(event, owner);
    expect(out.factoryRotation).toMatchObject({ status: "candidate", cameraToSelectedImu: null, cameraPositionInBodyM: null, rasterOpticalAxes: null, estimatorAdmission: false });
    expect(out.status).toBe("candidate");
    expect(out.binding?.deviceToCameraRotation.value).toBeNull(); expect(out.binding?.cameraToBody.value).toBeNull();
    expect(out.geometry?.geometry).toBeNull(); expect(out.cameraToImu).toBeNull(); expect(out.sourceQualifiedHardware).toBe(false);
    event.factoryCameraIdentity.availableCapabilitiesRaw.push(11);
    expect(data(out.raw?.factoryCameraIdentity).availableCapabilitiesRaw).toEqual([0, 1]);
  });
  it("does not borrow a frame's own bind claim when owner evidence is missing", () => {
    const { event } = factoryFixture(), out = qualifyAndroidCaptureFrame(event, current());
    expect(out.factoryRotation).toMatchObject({ status: "unknown", rotation: null });
    expect(out.status).toBe("candidate");
  });
  it("rejects a logical actual bind changed to nonlogical only in the frame", () => {
    const { event, owner } = factoryFixture();
    owner.factoryCameraBinding = ownFactoryCameraBinding({ ...event.factoryCameraIdentity, availableCapabilitiesRaw: [0, 11] }, current());
    expect(qualifyAndroidCaptureFrame(event, owner).factoryRotation).toMatchObject({ status: "failed", rotation: null });
  });
  it("keeps consistently reported logical-camera metadata unsupported", () => {
    const { event, owner } = factoryFixture(); event.factoryCameraIdentity.availableCapabilitiesRaw.push(11);
    owner.factoryCameraBinding = ownFactoryCameraBinding(event.factoryCameraIdentity, current());
    expect(qualifyAndroidCaptureFrame(event, owner).factoryRotation).toMatchObject({ status: "unknown", reason: "logical-multicamera-unsupported", rotation: null });
  });
  it("checks independent ordinal and frame number, not just image timestamp", () => {
    const { event, owner } = factoryFixture();
    expect(qualifyAndroidCaptureFrame(event, { ...owner, factoryObservationOrdinal: 99 }).factoryRotation?.status).toBe("failed");
    expect(qualifyAndroidCaptureFrame(event, { ...owner, factoryCaptureResultFrameNumber: "41" }).factoryRotation?.status).toBe("failed");
  });
  it("keeps retirement sticky without retiring unrelated current capture components", () => {
    const { event, owner } = factoryFixture(), out = qualifyAndroidCaptureFrame(event, { ...owner, factoryCameraBindingFailed: true });
    expect(out.factoryRotation).toMatchObject({ status: "failed", reason: "factory-camera-binding-retired", rotation: null });
    expect(out.status).toBe("candidate"); expect(out.binding?.clockFamily.status).toBe("candidate");
  });
  it("fails malformed optional metadata without changing the existing profile qualification", () => {
    const { event, owner } = factoryFixture();
    Object.defineProperty(event.factoryCameraIdentity, "availableCapabilitiesRaw", { value: [true] });
    const out = qualifyAndroidCaptureFrame(event, owner);
    expect(out.factoryRotation).toMatchObject({ status: "failed", rotation: null });
    expect(out.status).toBe("candidate"); expect(out.raw?.factoryCameraIdentity).toBeNull();
  });
  it("does not execute an optional identity accessor or promote it", () => {
    const { event, owner } = factoryFixture(); let invoked = false;
    Object.defineProperty(event, "factoryCameraIdentity", { get() { invoked = true; return {}; } });
    const out = qualifyAndroidCaptureFrame(event, owner);
    expect(invoked).toBe(false); expect(out.factoryRotation?.status).toBe("failed"); expect(out.status).toBe("candidate");
  });
});

describe("native frame normalization without added authority", () => {
  it("calls the checked helpers, keeping geometry, rotation and full origin unknown", () => {
    const out = qualify();
    expect(out.status).toBe("candidate"); // Only a common API clock family component.
    expect(out.geometry?.status).toBe("unknown"); expect(out.geometry?.geometry).toBeNull();
    expect(out.binding?.clockFamily.value).toBe("android-elapsed-realtime-ns");
    expect(out.binding?.cameraToBody.value).toBeNull(); expect(out.binding?.deviceToCameraRotation.value).toBeNull();
    expect(out.estimatorAdmission).toBe(false); expect(out.sourceQualifiedHardware).toBe(false);
    for (const field of [out.cameraToImu,out.clockMappingErrorNs,out.nativeHardwareQualification,out.sourceToSessionMapping,out.metricPose,out.walkingHeadingRad]) expect(field).toBeNull();
  });
  it("unwraps the actual React nativeEvent boundary", () => {
    expect(qualifyAndroidCaptureFrame({ nativeEvent: fixture() }, current())).toEqual(qualify());
  });
  it("preserves exact ns beyond binary64 integers and never uses receipt time as acquisition", () => {
    const out = qualify(); expect(out.scope?.sourceClock.value).toBe(stamp);
    expect(data(out.raw?.receiptClock).value).toBe(receipt);
    expect(out.binding?.raw.camera?.resultTimestampNs).toBe(stamp); expect(out.clockMappingErrorNs).toBeNull();
  });
  it("preserves characteristics reference provenance separately from per-result pose", () => {
    const out = qualify();
    expect(data(out.raw?.rawCameraCharacteristics).lensPoseReferenceRaw).toBe(1);
    expect(data(out.raw?.captureResult).poseReference).toBeNull();
    expect(out.binding?.raw.camera?.poseReference).toBeNull();
    expect(data(out.raw?.captureResult).poseTranslationMetersDeviceAxes).toEqual([.02,.01,0]);
  });
  it("keeps the supplied source matrix, skew, unrotated sampler and pixel-edge metadata unchanged", () => {
    const f = fixture(); f.sensorToBufferTransformMatrix[2] = .125;
    const out = qualify(f);
    expect(out.raw?.sensorToBufferTransformMatrix).toEqual(f.sensorToBufferTransformMatrix);
    expect(data(out.raw?.captureResult).androidLensIntrinsicCalibration).toEqual([512,510,320,240,2]);
    expect(out.raw?.pixelTransform).toBe(f.pixelTransform); expect(out.raw?.rotationAppliedToPixels).toBe(false);
    expect(out.geometry?.geometry).toBeNull();
  });
  it("does not turn class names, plausible identity matrices or optical-context flags into population evidence", () => {
    const out = qualify(); expect(out.raw?.matrixPopulationEvidence).toBeNull();
    expect(out.geometry?.status).toBe("unknown"); expect(out.binding?.cameraToBody.value).toBeNull();
  });
  it("does not reapply placement rotation or invent physical sensor origins", () => {
    const out = qualify(); expect(out.binding?.raw.gyroscope?.lastVector).toEqual([2,3,4]);
    expect(out.binding?.raw.gyroscope?.placement?.frames[1].floatValues).toEqual([0,1,0,10,-1,0,0,20,0,0,1,30]);
    expect(out.binding?.sensorPositionsInDeviceM.gyroscope.value).toBeNull();
    expect(out.binding?.eventVectorOperation).toBe("preserve-android-device-axis-values-no-placement-rotation");
  });
  it("preserves delivery losses and does not include pixels or identifying extras", () => {
    const out = qualify(), serialized = JSON.stringify(out);
    expect(out.raw?.droppedForUnacknowledgedFrame).toBe("2");
    expect(serialized).not.toContain("authored-private-raster"); expect(serialized).not.toContain("pixelsBase64");
    expect(out.binding?.raw.gyroscope?.name).toBeNull();
  });
  it("owns and freezes copied nested metadata", () => {
    const f = fixture(), out = qualify(f); f.sensorToBufferTransformMatrix[0] = 9;
    f.sensorMetadata.sensors[1].additionalInfo[1].floatValues![0] = 99;
    expect((out.raw?.sensorToBufferTransformMatrix as number[])[0]).toBe(1);
    expect(out.binding?.raw.gyroscope?.placement?.frames[1].floatValues?.[0]).toBe(0);
    expect(Object.isFrozen(out.binding?.raw.gyroscope?.placement?.frames[1].floatValues)).toBe(true);
  });
  it("keeps absent REALTIME evidence unknown rather than defaulting the enum", () => {
    const f = fixture(); f.sourceClock.timestampSource = "unknown";
    expect(qualify(f).binding?.clockFamily.value).toBeNull();
  });
  it("does not treat registration failure or missing actual gyroscope samples as calibrated hardware", () => {
    const f = fixture(); f.sensorMetadata.sensors[1].registrationState = "failed"; f.sensorMetadata.sensors[1].registered = false;
    const out = qualify(f); expect(out.binding?.clockFamily.status).toBe("unknown"); expect(out.estimatorAdmission).toBe(false);
  });
  it("rejects an unknown owner without recovering one from the event", () => {
    const out = qualifyAndroidCaptureFrame(fixture(), null); expect(out.status).toBe("unknown"); expect(out.binding).toBeNull();
  });
  it("keeps an older real-shaped v1 camera DTO unknown when the new stage-C metadata is absent", () => {
    const older = fixture();
    for (const key of ["sensorMetadata", "observationOrdinal", "cameraBindingEpoch", "opticalFrameId", "opticalEpoch",
      "rawCameraCharacteristics", "matrixPopulationEvidence", "opticalFrameQualification"]) Reflect.deleteProperty(older, key);
    const out = qualify(older);
    expect(out.status).toBe("unknown"); expect(out.reason).toBe("sensor-metadata-unavailable");
    expect(data(out.raw?.sourceClock).value).toBe(stamp);
    expect(out.raw?.sourceDimensions).toEqual([640,480]);
    expect(data(out.raw?.captureResult).androidLensIntrinsicCalibration).toEqual([512,510,320,240,2]);
    expect(out.geometry).toBeNull(); expect(out.binding).toBeNull(); expect(out.estimatorAdmission).toBe(false);
  });
  for (const missing of ["omitted-sensor-metadata", "null-sensor-metadata", "source-clock", "registration-epoch", "registration-list", "observation-ordinal"] as const) {
    it(`keeps ${missing} unavailable rather than malformed`, () => {
      const f = fixture();
      if (missing === "omitted-sensor-metadata") Reflect.deleteProperty(f, "sensorMetadata");
      if (missing === "null-sensor-metadata") Object.defineProperty(f, "sensorMetadata", { value: null });
      if (missing === "source-clock") Reflect.deleteProperty(f, "sourceClock");
      if (missing === "registration-epoch") Reflect.deleteProperty(f.sensorMetadata, "registrationEpoch");
      if (missing === "registration-list") Reflect.deleteProperty(f.sensorMetadata, "sensors");
      if (missing === "observation-ordinal") Reflect.deleteProperty(f, "observationOrdinal");
      const out = qualify(f); expect(out.status).toBe("unknown"); expect(out.binding).toBeNull();
    });
  }
  it("still fails malformed supplied metadata rather than hiding it as older-runtime absence", () => {
    const f = fixture(); Object.defineProperty(f, "sensorMetadata", { value: "not-a-data-map" });
    expect(qualify(f).status).toBe("failed");
  });
  it("still fails a supplied source-clock identity contradiction", () => {
    const f = fixture(); f.sourceClock.id = "host-clock";
    expect(qualify(f).reason).toBe("source-clock-scope"); expect(qualify(f).status).toBe("failed");
  });
  for (const key of ["sessionEpoch","cameraBindingEpoch","frameId","frameEpoch","opticalFrameId","opticalEpoch","sensorRegistrationEpoch","gyroscopeRegistrationId"] as const) {
    it(`does not reuse a frame across a changed ${key}`, () => {
      const c = current(); c[key] = "other";
      if (key === "sessionEpoch") c.sourceClock.epoch = "other";
      const out = qualifyAndroidCaptureFrame(fixture(), c); expect(out.status).toBe("unknown"); expect(out.binding).toBeNull();
    });
  }
  it("detects a one-nanosecond source-time mismatch in the owning scope", () => {
    const c = current(); c.sourceClock.value = "1000000000123456790";
    expect(qualifyAndroidCaptureFrame(fixture(), c).status).toBe("unknown");
  });
  it("keeps unavailable exact CaptureResult matching unknown", () => {
    const f = fixture(); f.captureResultMatched = false; const out = qualify(f);
    expect(out.status).toBe("unknown"); expect(out.binding).toBeNull();
  });
  it("rejects a result timestamp differing by one ns", () => {
    const f = fixture(); f.captureResult.sensorTimestampNs = "1000000000123456790";
    expect(qualify(f).reason).toBe("capture-result-timestamp-conflict");
  });
  it("keeps magnetic/pressure callbacks out of the camera and IMU boundary", () => {
    const f = fixture(); f.kind = "auxiliary-candidates";
    expect(qualify(f).reason).toBe("unsupported-capture-kind"); expect(qualify(f).binding).toBeNull();
  });
  it("never substitutes an auxiliary registration for the selected gyro", () => {
    const f = fixture(); f.sensorMetadata.sensors[1].typeRaw = 2;
    expect(qualify(f).status).toBe("unknown"); expect(qualify(f).binding).toBeNull();
  });
});

describe("bounded data-only and malformed provenance checks", () => {
  it("does not invoke a recognized getter", () => {
    const f = fixture(); let calls = 0;
    Object.defineProperty(f.sourceClock, "value", { get: () => { calls++; return stamp; } });
    expect(qualify(f).status).toBe("failed"); expect(calls).toBe(0);
  });
  it("ignores arbitrary cyclic extras and unread pixel getters", () => {
    const f = fixture(); Object.defineProperty(f, "pixelsBase64", { get: () => { throw new Error("pixel getter invoked"); } });
    Object.defineProperty(f, "extra", { value: f }); expect(qualify(f).status).toBe("candidate");
  });
  it("rejects array element getters without calling them", () => {
    const f = fixture(); let calls = 0;
    Object.defineProperty(f.sensorToBufferTransformMatrix, "0", { get: () => { calls++; return 1; } });
    expect(qualify(f).status).toBe("failed"); expect(calls).toBe(0);
  });
  it("rejects oversized AdditionalInfo arrays before copying their elements", () => {
    const f = fixture(); f.sensorMetadata.sensors[1].additionalInfo[1].floatValues = Array(65).fill(0);
    expect(qualify(f).reason).toBe("array-cap");
  });
  it("does not read or retain a vendor-defined AdditionalInfo payload", () => {
    const f = fixture(), frame = f.sensorMetadata.sensors[1].additionalInfo[1]; let calls = 0;
    frame.type = 268435456;
    Object.defineProperty(frame, "floatValues", { get: () => { calls++; throw new Error("vendor payload read"); } });
    const out = qualify(f); expect(out.reason).toBe("unsupported-additional-info-type");
    expect(out.raw).toBeNull(); expect(calls).toBe(0);
  });
  it("preserves malformed negative packet serial as a failure, never coercing it to zero", () => {
    const f = fixture(); f.sensorMetadata.sensors[1].additionalInfo[1].serial = -1;
    const out = qualify(f); expect(out.status).toBe("failed");
    expect(data((data(out.raw?.sensorMetadata).sensors as unknown[])[1]).additionalInfo).toEqual(f.sensorMetadata.sensors[1].additionalInfo);
  });
  for (const corruption of ["vendor", "no-end", "future-ordinal", "future-receipt", "acquisition-time"] as const) {
    it(`rejects ${corruption} AdditionalInfo provenance`, () => {
      const f = fixture(), a = f.sensorMetadata.sensors[1].additionalInfo;
      if (corruption === "vendor") a[1].type = 268435456;
      if (corruption === "no-end") a.pop();
      if (corruption === "future-ordinal") a[1].callbackOrdinal = 101;
      if (corruption === "future-receipt") a[1].receiptElapsedRealtimeNs = "1000000000124456790";
      if (corruption === "acquisition-time") a[1].acquisitionTimestampNs = "100";
      const out = qualify(f); expect(out.status).toBe("failed"); expect(out.binding).toBeNull();
    });
  }
  it("rejects duplicate sensor slots", () => {
    const f = fixture(); f.sensorMetadata.sensors.push(sensor(4,"other")); expect(qualify(f).reason).toBe("sensor-registration-conflict");
  });
  it("rejects a native registration flag contradicting its request status", () => {
    const f = fixture(); f.sensorMetadata.sensors[1].registered = false;
    expect(qualify(f).reason).toBe("sensor-registration-state-conflict");
  });
  it("rejects impossible crop/stride bounds before returning helper components", () => {
    const f = fixture(); f.cropRect[2] = 641; expect(qualify(f).reason).toBe("source-crop-bounds");
    f.cropRect[2] = 640; f.sourceRowStride = 1; expect(qualify(f).reason).toBe("source-stride-bounds");
  });
  it("rejects negative focal length without needing physical-optical authority", () => {
    const f = fixture(); f.captureResult.androidLensIntrinsicCalibration[0] = -1;
    expect(qualify(f).reason).toBe("nonpositive-focal-length");
  });
  it("rejects a nonfinite raw matrix", () => {
    const f = fixture(); f.sensorToBufferTransformMatrix[0] = Infinity; expect(qualify(f).status).toBe("failed");
  });
  it("rejects an inverted native characteristics read bracket", () => {
    const f = fixture(); f.rawCameraCharacteristics.readBeforeElapsedRealtimeNs = "61";
    expect(qualify(f).reason).toBe("characteristics-read-bracket");
  });
  it("does not turn a nonmatching receipt clock into a session mapping", () => {
    const f = fixture(); f.receiptClock.epoch = "other"; expect(qualify(f).reason).toBe("receipt-clock-scope");
  });
  it("rejects numeric source clocks instead of rounding them to strings", () => {
    const f = fixture(); Object.defineProperty(f.sourceClock, "value", { value: 1000000000123456789 });
    expect(qualify(f).status).toBe("failed");
  });
});
