// SPDX-License-Identifier: MIT
// Authored API-shaped fixture derived from the existing normalizer controls; no device data.
import type {AndroidCaptureOwner} from "../../../../../packages/shared/src/indoor/android-capture-qualification";
const stamp = "1000000000123456789", receipt = "1000000000124456789";
function current(): AndroidCaptureOwner {
  return { sessionEpoch: "session", cameraBindingEpoch: "session:camera-binding", frameId: "image", frameEpoch: "1",
    opticalFrameId: "session:logical-camera-output", opticalEpoch: "1",
    sourceClock: { id: "android-camera-imageinfo", epoch: "session", value: stamp, unit: "ns", semantics: "api-image-timestamp" },
    sensorRegistrationEpoch: "session:sensor-registrations", accelerometerRegistrationId: "session:registered-accelerometer", gyroscopeRegistrationId: "session:registered-gyroscope" };
}
function frames() {
  return [
    { type: 0, serial: 0, callbackOrdinal: 10, receiptElapsedRealtimeNs: "100", floatValues: null as number[] | null, intValues: null as number[] | null, acquisitionTimestampNs: null as string | null },
    { type: 65539, serial: 1, callbackOrdinal: 11, receiptElapsedRealtimeNs: "101", floatValues: [0,1,0,10,-1,0,0,20,0,0,1,30] as number[] | null, intValues: null as number[] | null, acquisitionTimestampNs: null as string | null },
    { type: 1, serial: 0, callbackOrdinal: 12, receiptElapsedRealtimeNs: "102", floatValues: null as number[] | null, intValues: null as number[] | null, acquisitionTimestampNs: null as string | null },
  ];
}
function sensor(type: number, registrationId: string) {
  return { registrationId, registrationEpoch: "session:sensor-registrations", registered: true as boolean | null, registrationState: "requested",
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
      registrationEpoch: "session:sensor-registrations", sensors: [sensor(1,"session:registered-accelerometer"), sensor(4,"session:registered-gyroscope")],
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
export function originalFlowNativeRawFixture() {
 const raw=fixture();
 return {...raw,outputProfile:"diagnostic-160x120",token:"session:frame-transport:callback-1",nativeFrameId:null,mappingErrorNs:null,intrinsics:null,extrinsics:null,
  acquisitionQualification:"unknown",pixelsBase64:"A".repeat(25600),
  droppedForUnacknowledgedFrame:"0",droppedUnmatchedCaptureResults:"0",droppedBeforeCaptureResultWorker:"0",droppedBeforeMainDispatch:"0",
  captureResult:{...raw.captureResult,androidLensIntrinsicCalibration:[512,510,320,240,0] as number[]|null,interpretation:"raw-android-camera2-fields-not-transformed-video-calibration"}};
}
