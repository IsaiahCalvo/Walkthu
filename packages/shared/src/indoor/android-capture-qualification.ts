/** Original MIT; see android-capture-qualification.LICENSE. No native/hardware admission. */
import { qualifyAndroidVideoCalibration } from "./android-video-calibration";
import type { CalibrationDecision } from "./android-video-calibration";
import { deriveCameraImuBinding } from "./android-camera-imu-binding";
import type { AndroidBindingSensor, AndroidCameraImuBindingDecision, AndroidCameraImuScope } from "./android-camera-imu-binding";
import { deriveBoundFactoryCameraRotation } from "./android-factory-camera-rotation";
import type { FactoryCameraBinding, FactoryCameraRotation } from "./android-factory-camera-rotation";

export type AndroidCaptureOwner = {
  sessionEpoch: string; cameraBindingEpoch: string; frameId: string; frameEpoch: string;
  opticalFrameId: string; opticalEpoch: string;
  sourceClock: { id: string; epoch: string; value: string; unit: "ns"; semantics: "api-image-timestamp" };
  sensorRegistrationEpoch: string;
  accelerometerRegistrationId: string | null; gyroscopeRegistrationId: string | null;
  /** Optional source-owned bind snapshot, independently retained before frame delivery. */
  factoryCameraBinding?: FactoryCameraBinding | null;
  factoryCameraBindingFailed?: boolean;
  factoryObservationOrdinal?: number | null;
  factoryCaptureResultFrameNumber?: string | null;
};
export type AndroidCaptureQualification = {
  status: "candidate" | "unknown" | "failed"; reason: string;
  /** Owned, bounded metadata only. Pixel payloads, arbitrary extras and auxiliary samples are excluded. */
  raw: Record<string, unknown> | null;
  scope: AndroidCaptureOwner | null;
  geometry: CalibrationDecision | null;
  binding: AndroidCameraImuBindingDecision | null;
  factoryRotation?: FactoryCameraRotation | null;
  estimatorAdmission: false; sourceQualifiedHardware: false;
  nativeHardwareQualification: null; clockMappingErrorNs: null; sourceToSessionMapping: null;
  cameraToImu: null; metricPose: null; walkingHeadingRad: null;
};
type Reader = (value: unknown) => unknown;
type Spec = Record<string, Reader>;
type Data = Record<string, unknown>;
class Invalid extends Error {}
class Missing extends Error {}
function required(value: unknown, reason: string): unknown {
  if (value === null || value === undefined) throw new Missing(reason);
  return value;
}
const PIXELS = "sourceX=left+floor((2*x+1)*cropWidth/(2*outputWidth));sourceY=top+floor((2*y+1)*cropHeight/(2*outputHeight));no-rotation";
function object(value: unknown): Data {
  if (value === null || typeof value !== "object" || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw new Invalid("non-data-object");
  return value as Data;
}
function own(value: unknown, key: string): unknown {
  const d = Object.getOwnPropertyDescriptor(object(value), key);
  if (d && !("value" in d)) throw new Invalid("accessor-metadata");
  return d?.value ?? null;
}
function finite(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Invalid("nonfinite-number");
  return value;
}
function integer(value: unknown, low = 0, high = Number.MAX_SAFE_INTEGER): number {
  const n = finite(value);
  if (!Number.isSafeInteger(n) || n < low || n > high) throw new Invalid("integer-bound");
  return n;
}
function text(value: unknown): string {
  if (typeof value !== "string" || value.length < 1 || value.length > 256) throw new Invalid("string-bound");
  return value;
}
function flag(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Invalid("invalid-boolean");
  return value;
}
function nanos(value: unknown): string {
  const s = text(value);
  if (!/^(0|[1-9][0-9]{0,18})$/.test(s) || (s.length === 19 && s > "9223372036854775807")) throw new Invalid("invalid-exact-ns");
  return s;
}
const nullable = (read: Reader): Reader => value => value === null ? null : read(value);
function array(value: unknown, cap: number, read: Reader): unknown[] {
  if (!Array.isArray(value) || value.length > cap) throw new Invalid("array-cap");
  return Array.from({ length: value.length }, (_, i) => {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d || !("value" in d)) throw new Invalid("non-data-array");
    return read(d.value);
  });
}
const tuple = (length: number): Reader => value => {
  const a = array(value, length, finite);
  if (a.length !== length) throw new Invalid("tuple-length");
  return a;
};
function record(value: unknown, spec: Spec): Data {
  const result: Data = {};
  for (const [key, read] of Object.entries(spec)) result[key] = nullable(read)(own(value, key));
  return result;
}
const structure = (spec: Spec): Reader => value => record(value, spec);
const rawInteger: Reader = value => integer(value, -2147483648, 2147483647);
const clockSpec: Spec = { id: text, epoch: text, value: nanos, unit: text, semantics: text, timestampSource: text };
const additionalSpec: Spec = { type: rawInteger, serial: rawInteger, callbackOrdinal: value => integer(value),
  receiptElapsedRealtimeNs: nanos, floatValues: value => array(value, 64, finite),
  intValues: value => array(value, 64, rawInteger), acquisitionTimestampNs: nanos };
function additionalFrame(value: unknown): Data {
  // Do not even copy vendor-defined payloads into the failed-result diagnostic.
  if (![0,1,65536,65537,65538,65539,65540].includes(integer(own(value, "type")))) throw new Invalid("unsupported-additional-info-type");
  return record(value, additionalSpec);
}
const sensorSpec: Spec = {
  registrationId: text, registrationEpoch: text, registered: flag, registrationState: text, observationState: text,
  typeRaw: rawInteger, wakeUp: flag, dynamic: flag, composite: flag, physicalSourceEvidence: text,
  vectorFrame: text, clockFamily: text, additionalInfoSupported: flag, requestedPeriodUs: value => integer(value),
  lastVector: value => array(value, 3, finite), lastVectorTimestampNs: nanos,
  additionalInfo: value => array(value, 16, additionalFrame), additionalInfoCompleteness: text,
  additionalInfoDroppedFrames: nanos,
};
const characteristicsSpec: Spec = { source: text, scope: text, activeArrayRect: tuple(4), preCorrectionActiveArrayRect: tuple(4),
  timestampSourceRaw: rawInteger, sensorOrientationDegreesRaw: rawInteger, lensFacingRaw: rawInteger,
  lensPoseReferenceRaw: rawInteger, lensPoseReferenceSource: text, physicalCharacteristicsMatch: flag,
  readBeforeElapsedRealtimeNs: nanos, readAfterElapsedRealtimeNs: nanos, readClockSemantics: text };
const resultSpec: Spec = { sensorTimestampNs: nanos, exposureDurationNs: nanos, rollingShutterSkewNs: nanos,
  androidLensIntrinsicCalibration: tuple(5), androidLensDistortion: tuple(5), cropRegion: tuple(4),
  poseRotationXyzw: tuple(4), poseTranslationMetersDeviceAxes: tuple(3), poseSource: text, poseReference: rawInteger,
  distortionCorrectionModeRaw: rawInteger, sensorPixelModeRaw: rawInteger, zoomRatioRaw: finite,
  rotateAndCropModeRaw: rawInteger, videoStabilizationModeRaw: rawInteger, opticalStabilizationModeRaw: rawInteger,
  extensionModeRaw: rawInteger, extensionRequestedByModule: flag, modeInterpretation: text };
const factoryIdentitySpec: Spec = { protocol: text, sessionEpoch: text, cameraBindingEpoch: text, androidApi: rawInteger,
  boundCameraToken: text, characteristicsCameraToken: text, poseReferenceCameraToken: text,
  captureSessionDeviceCameraToken: text, poseResultCameraToken: text, activePhysicalCameraToken: text,
  availableCapabilitiesRaw: value => array(value, 64, rawInteger), characteristicsSource: text, resultSource: text,
  characteristicsReadBeforeElapsedRealtimeNs: nanos, characteristicsReadAfterElapsedRealtimeNs: nanos,
  lensPoseReferenceRaw: rawInteger, lensPoseReferenceSource: text };
const payloadSpec: Spec = {
  protocol: text, kind: text, sessionEpoch: text, cameraBindingEpoch: text, frameId: text, frameEpoch: text,
  opticalFrameId: text, opticalEpoch: text, observationOrdinal: value => integer(value),
  opticalFrameQualification: text, rawCameraCharacteristics: structure(characteristicsSpec),
  sensorToBufferTransformMatrix: tuple(9), matrixSource: text, imageInfoImplementationClass: text,
  matrixPopulationEvidence: text, matrixQualification: text,
  sourceClock: structure(clockSpec), receiptClock: structure(clockSpec), dispatchElapsedRealtimeNs: nanos,
  captureResultMatched: flag, captureResultFrameNumber: nanos, opticalContextMatched: flag,
  captureResult: structure(resultSpec), sourceDimensions: tuple(2), cropRect: tuple(4),
  sourceRowStride: value => integer(value), sourcePixelStride: value => integer(value),
  rotationDegreesToUpright: value => integer(value), rotationAppliedToPixels: flag, mirroring: text,
  outputProfile: text, outputWidth: value => integer(value), outputHeight: value => integer(value), outputRowStride: value => integer(value),
  format: text, pixelTransform: text,
  droppedForUnacknowledgedFrame: nanos, droppedUnmatchedCaptureResults: nanos,
  droppedBeforeCaptureResultWorker: nanos, droppedBeforeMainDispatch: nanos,
  sensorMetadata: structure({ registrationEpoch: text, sensors: value => array(value, 4, structure(sensorSpec)),
    droppedMismatchedSensorCallbacks: nanos, droppedAdditionalInfoCallbacks: nanos, auxiliaryDroppedSamples: nanos,
    auxiliaryDroppedBatchesForUnacknowledged: nanos }),
};
function frozen<T>(value: T): T {
  if (value !== null && typeof value === "object") { for (const v of Object.values(value)) frozen(v); Object.freeze(value); }
  return value;
}
function same(a: unknown, b: unknown): boolean { return JSON.stringify(a) === JSON.stringify(b); }
function owner(value: unknown): AndroidCaptureOwner {
  const source = required(own(value, "sourceClock"), "source-clock-unavailable");
  const scopedText = (key: string) => text(required(own(value, key), "scope-unavailable:" + key));
  const clockField = (key: string) => required(own(source, key), "source-clock-field-unavailable:" + key);
  const sessionEpoch = scopedText("sessionEpoch");
  if (clockField("id") !== "android-camera-imageinfo" || clockField("epoch") !== sessionEpoch ||
      clockField("unit") !== "ns" || clockField("semantics") !== "api-image-timestamp") throw new Invalid("source-clock-scope");
  const result: AndroidCaptureOwner = {
    sessionEpoch, cameraBindingEpoch: scopedText("cameraBindingEpoch"), frameId: scopedText("frameId"),
    frameEpoch: scopedText("frameEpoch"), opticalFrameId: scopedText("opticalFrameId"), opticalEpoch: scopedText("opticalEpoch"),
    sourceClock: { id: "android-camera-imageinfo", epoch: sessionEpoch, value: nanos(clockField("value")), unit: "ns", semantics: "api-image-timestamp" },
    sensorRegistrationEpoch: text(required(own(value, "sensorRegistrationEpoch"), "sensor-registration-epoch-unavailable")),
    accelerometerRegistrationId: own(value, "accelerometerRegistrationId") === null ? null : text(own(value, "accelerometerRegistrationId")),
    gyroscopeRegistrationId: own(value, "gyroscopeRegistrationId") === null ? null : text(own(value, "gyroscopeRegistrationId")),
  };
  if (result.sourceClock.value === "0") throw new Invalid("nonpositive-image-time");
  return result;
}
function validateSensors(sensors: Data[], registrationEpoch: string, ordinal: number, receipt: string): void {
  const types = new Set(), registrations = new Set();
  for (const s of sensors) {
    const type = integer(s.typeRaw), id = text(s.registrationId);
    if (![1,4,2,6].includes(type) || types.has(type) || registrations.has(id) || s.registrationEpoch !== registrationEpoch) throw new Invalid("sensor-registration-conflict");
    types.add(type); registrations.add(id);
    if (!["unknown", "requested", "failed"].includes(s.registrationState as string) ||
        s.registered !== (s.registrationState === "requested" ? true : s.registrationState === "failed" ? false : null)) throw new Invalid("sensor-registration-state-conflict");
    if (!["unknown", "observed", "failed"].includes(s.observationState as string)) throw new Invalid("sensor-observation-state");
    if (s.lastVector !== null && (s.lastVector as number[]).length !== (type === 6 ? 1 : 3)) throw new Invalid("sensor-vector-length");
    if (s.lastVectorTimestampNs !== null && BigInt(s.lastVectorTimestampNs as string) > BigInt(receipt)) throw new Invalid("future-sensor-observation");
    const frames = s.additionalInfo as Data[] | null;
    if (frames === null) continue;
    if (s.additionalInfoCompleteness !== "complete-bounded-api-frame-set" || frames.length < 2 ||
        frames[0].type !== 0 || frames[frames.length - 1].type !== 1) throw new Invalid("incomplete-additional-info-set");
    let last = 0, lastReceipt = BigInt("0");
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i], n = integer(f.callbackOrdinal, 1, ordinal), time = BigInt(f.receiptElapsedRealtimeNs as string);
      if (![0,1,65536,65537,65538,65539,65540].includes(f.type as number) || n <= last ||
          (i > 0 && f.type === 0) || (i < frames.length - 1 && f.type === 1) ||
          integer(f.serial, 0, 2147483647) < 0 || time < lastReceipt || time > BigInt(receipt) || f.acquisitionTimestampNs !== null) throw new Invalid("invalid-additional-info-provenance");
      last = n; lastReceipt = time;
    }
  }
}
function bindingSensor(s: Data | undefined): AndroidBindingSensor | null {
  if (!s) return null;
  const frames = s.additionalInfo as Data[] | null;
  return {
    registrationId: s.registrationId as string, registrationEpoch: s.registrationEpoch as string, registered: s.registered as boolean | null,
    id: null, name: null, vendor: null, stringType: null, version: null, type: s.typeRaw as number,
    wakeUp: s.wakeUp as boolean | null, dynamic: s.dynamic as boolean | null,
    // Current producer has no physical-sensor/composite/primary-gyro identity evidence.
    composite: null, physicalSourceEvidence: null, vectorFrame: s.vectorFrame as string | null,
    clockFamily: s.clockFamily as string | null, additionalInfoSupported: s.additionalInfoSupported as boolean | null,
    lastVector: s.lastVector as number[] | null, estimatedBias: null,
    placement: frames === null ? null : { registrationId: s.registrationId as string, registrationEpoch: s.registrationEpoch as string,
      deviceFrameId: "android-sensor-device", frames: frames.map(f => ({ type: f.type as number, serial: f.serial as number,
        callbackOrdinal: f.callbackOrdinal as number, receiptElapsedRealtimeNs: f.receiptElapsedRealtimeNs as string,
        floatValues: f.floatValues as number[] | null, intValues: f.intValues as number[] | null })) },
  };
}
function validateRaster(raw: Data): void {
  if (raw.sourceDimensions === null || raw.cropRect === null) throw new Missing("source-raster-unavailable");
  const [w, h] = raw.sourceDimensions as number[], crop = raw.cropRect as number[];
  integer(w, 1, 8192); integer(h, 1, 8192);
  crop.forEach(n => integer(n, 0, 8192));
  if (crop[2] <= crop[0] || crop[3] <= crop[1] || crop[2] > w || crop[3] > h) throw new Invalid("source-crop-bounds");
  const row = integer(raw.sourceRowStride, 1, 1048576), pixel = integer(raw.sourcePixelStride, 1, 16);
  if ((w - 1) * pixel >= row) throw new Invalid("source-stride-bounds");
  const profile = raw.outputProfile;
  if (profile !== null && profile !== "diagnostic-160x120" && profile !== "tracking-320x240") throw new Invalid("output-profile-invalid");
  const maxWidth = profile === "tracking-320x240" ? 320 : 160;
  const maxHeight = profile === "tracking-320x240" ? 240 : 120;
  const width = integer(raw.outputWidth, 1, maxWidth), height = integer(raw.outputHeight, 1, maxHeight);
  if (profile !== null) {
    const cropWidth = crop[2] - crop[0], cropHeight = crop[3] - crop[1];
    const scale = Math.min(1, maxWidth / cropWidth, maxHeight / cropHeight);
    if (width !== Math.max(1, Math.floor(cropWidth * scale)) || height !== Math.max(1, Math.floor(cropHeight * scale))) throw new Invalid("output-profile-sampling-conflict");
    if (raw.outputRowStride !== width || raw.format !== "gray8" || raw.rotationAppliedToPixels !== false || raw.mirroring !== "unknown" || raw.pixelTransform !== PIXELS) throw new Invalid("output-profile-raster-flags-conflict");
  }
  if (![0,90,180,270].includes(raw.rotationDegreesToUpright as number)) throw new Invalid("invalid-image-rotation");
  const k = (raw.captureResult as Data | null)?.androidLensIntrinsicCalibration as number[] | null | undefined;
  if (k && (k[0] <= 0 || k[1] <= 0)) throw new Invalid("nonpositive-focal-length");
}

/** Pure normalization of the stage-C native DTO (or React's {nativeEvent: DTO}).
 * `current` must be an independently owned capture/frame expectation, never copied from this event.
 * Native logical characteristics and an interface matrix do not establish physical optical provenance.
 */
export function qualifyAndroidCaptureFrame(event: unknown, current: unknown): AndroidCaptureQualification {
  const out: AndroidCaptureQualification = { status: "unknown", reason: "capture-metadata-unavailable", raw: null, scope: null,
    geometry: null, binding: null, factoryRotation: null, estimatorAdmission: false, sourceQualifiedHardware: false, nativeHardwareQualification: null,
    clockMappingErrorNs: null, sourceToSessionMapping: null, cameraToImu: null, metricPose: null, walkingHeadingRad: null };
  try {
    const nested = own(event, "nativeEvent"), payload = nested === null ? event : nested;
    if (own(payload, "protocol") !== "walkthu-android-capture-v1" || own(payload, "kind") !== "camera-frame-candidate") throw new Missing("unsupported-capture-kind");
    // Only omission denotes the old diagnostic producer. Explicit null/undefined is not a profile.
    const profileField = Object.getOwnPropertyDescriptor(object(payload), "outputProfile");
    if (profileField && (!("value" in profileField) || (profileField.value !== "diagnostic-160x120" && profileField.value !== "tracking-320x240"))) throw new Invalid("output-profile-invalid");
    const raw = record(payload, payloadSpec); out.raw = raw;
    const metadata = object(required(raw.sensorMetadata, "sensor-metadata-unavailable"));
    const sensors = required(metadata.sensors, "sensor-registrations-unavailable") as Data[];
    const observed = owner({ ...raw, sensorRegistrationEpoch: metadata.registrationEpoch,
      accelerometerRegistrationId: sensors.find(s => s.typeRaw === 1)?.registrationId ?? null,
      gyroscopeRegistrationId: sensors.find(s => s.typeRaw === 4)?.registrationId ?? null });
    out.scope = observed;
    if (current === null || current === undefined || !same(owner(current), observed)) throw new Missing("not-current-owned-frame");
    const ordinal = integer(required(raw.observationOrdinal, "observation-ordinal-unavailable"), 1);
    const receipt = object(required(raw.receiptClock, "receipt-clock-unavailable"));
    if (receipt.id !== "android-elapsed-realtime" || receipt.epoch !== observed.sessionEpoch || receipt.unit !== "ns" || receipt.semantics !== "receipt-only") throw new Invalid("receipt-clock-scope");
    const receiptNs = nanos(receipt.value);
    if (raw.dispatchElapsedRealtimeNs !== null && BigInt(raw.dispatchElapsedRealtimeNs as string) < BigInt(receiptNs)) throw new Invalid("dispatch-before-receipt");
    validateSensors(sensors, observed.sensorRegistrationEpoch, ordinal, receiptNs);
    validateRaster(raw);
    if (raw.captureResultMatched !== true || raw.captureResult === null) throw new Missing("exact-capture-result-unavailable");
    const result = object(raw.captureResult), characteristics = raw.rawCameraCharacteristics === null ? {} : object(raw.rawCameraCharacteristics);
    if (result.sensorTimestampNs !== observed.sourceClock.value) throw new Invalid("capture-result-timestamp-conflict");
    const frameNumber = nanos(raw.captureResultFrameNumber);
    const before = characteristics.readBeforeElapsedRealtimeNs, after = characteristics.readAfterElapsedRealtimeNs;
    if (before !== null && before !== undefined && after !== null && after !== undefined &&
        (BigInt(before as string) > BigInt(after as string) || BigInt(after as string) > BigInt(receiptNs))) throw new Invalid("characteristics-read-bracket");
    if (raw.format !== "gray8" || raw.pixelTransform !== PIXELS || raw.rotationAppliedToPixels !== false || raw.outputRowStride !== raw.outputWidth) throw new Missing("unsupported-pixel-pipeline");
    const geometryScope = { sessionEpoch: observed.sessionEpoch, frameId: observed.frameId, frameEpoch: observed.frameEpoch,
      opticalFrameId: observed.opticalFrameId, opticalEpoch: observed.opticalEpoch, sourceClock: observed.sourceClock };
    const off = (v: unknown, name: string) => v === 0 ? name : v;
    out.geometry = qualifyAndroidVideoCalibration({ protocol: "walkthu-android-calibration-input/v1", scope: geometryScope,
      image: { scope: geometryScope, width: (raw.sourceDimensions as number[] | null)?.[0] ?? null,
        height: (raw.sourceDimensions as number[] | null)?.[1] ?? null, cropRect: raw.cropRect,
        sensorToBuffer: raw.sensorToBufferTransformMatrix, sensorToBufferProvenance: "unverified-native-interface",
        rotationAppliedToPixels: raw.rotationAppliedToPixels, mirroringAppliedToPixels: null, rotationDegreesToUpright: raw.rotationDegreesToUpright },
      result: { scope: geometryScope, sensorTimestampNs: result.sensorTimestampNs, frameNumber,
        intrinsics: result.androidLensIntrinsicCalibration, distortion: result.androidLensDistortion, cropRegion: result.cropRegion,
        lensPoseRotation: result.poseRotationXyzw, lensPoseTranslation: result.poseTranslationMetersDeviceAxes,
        distortionCorrectionMode: off(result.distortionCorrectionModeRaw, "OFF"), pixelMode: off(result.sensorPixelModeRaw, "DEFAULT"),
        zoomRatio: result.zoomRatioRaw, rotateAndCrop: off(result.rotateAndCropModeRaw, "NONE"),
        videoStabilization: off(result.videoStabilizationModeRaw, "OFF"), opticalStabilization: off(result.opticalStabilizationModeRaw, "OFF"),
        extensionMode: result.extensionModeRaw },
      // No fabricated per-frame physical-optical join from logical bind metadata.
      characteristics: { opticalFrameId: null, opticalEpoch: null, activeArray: characteristics.activeArrayRect ?? null,
        preCorrectionActiveArray: characteristics.preCorrectionActiveArrayRect ?? null, lensPoseReference: null },
      sampling: { kind: "floor-nearest-center", width: raw.outputWidth, height: raw.outputHeight,
        rotationAppliedDegrees: 0, horizontalMirrorApplied: false } }, geometryScope);
    const scope: AndroidCameraImuScope = { ...observed, imageTimestampNs: observed.sourceClock.value, observationOrdinal: ordinal };
    const source = object(raw.sourceClock);
    const commonApiClock = source.timestampSource === "api-reported-realtime" && characteristics.timestampSourceRaw === 1 &&
      characteristics.source === "Camera2CameraInfo.getCameraCharacteristic-at-logical-camera-bind" &&
      characteristics.scope === "logical-camera-info;physical-lens-characteristics-binding-unknown" &&
      characteristics.readClockSemantics === "native-processing-bracket-not-acquisition" && before !== null && before !== undefined && after !== null && after !== undefined;
    out.binding = deriveCameraImuBinding({ protocol: "walkthu-android-camera-imu-binding/v1", scope,
      camera: { scope, resultTimestampNs: result.sensorTimestampNs, resultFrameNumber: frameNumber, poseSource: result.poseSource,
        poseReference: null, poseRotation: result.poseRotationXyzw, poseTranslation: result.poseTranslationMetersDeviceAxes,
        timestampSource: commonApiClock ? 1 : null, opticalAxes: null, rigidity: null },
      accelerometer: bindingSensor(sensors.find(s => s.typeRaw === 1)), gyroscope: bindingSensor(sensors.find(s => s.typeRaw === 4)),
      primaryGyroscopeBinding: null, declaredPrior: null }, scope);
    // Malformed optional factory metadata fails that component, not the existing profile path.
    raw.factoryCameraIdentity = null;
    try {
      const identity = own(payload, "factoryCameraIdentity");
      raw.factoryCameraIdentity = identity === null ? null : record(identity, factoryIdentitySpec);
    } catch { /* The independent component decoder reports the original malformed input below. */ }
    const factoryBinding = own(current, "factoryCameraBinding") as FactoryCameraBinding | null;
    out.factoryRotation = deriveBoundFactoryCameraRotation(payload, { ...observed, imageTimestampNs: observed.sourceClock.value,
      cameraToken: factoryBinding === null ? null : own(factoryBinding, "boundCameraToken"), observationOrdinal: own(current, "factoryObservationOrdinal"),
      captureResultFrameNumber: own(current, "factoryCaptureResultFrameNumber") }, factoryBinding,
    own(current, "factoryCameraBindingFailed") === true);
    out.status = out.geometry.status === "failed" || out.binding.status === "failed" ? "failed" :
      out.binding.clockFamily.status === "candidate" ? "candidate" : "unknown";
    out.reason = out.status === "failed" ? "invalid-checked-metadata" : "per-component-only-physical-optical-and-origin-binding-unknown";
  } catch (error) {
    out.status = error instanceof Missing ? "unknown" : "failed";
    out.reason = error instanceof Error ? error.message : "unreadable-capture-metadata";
  }
  return frozen(out);
}
