/** Original MIT. Camera2 API-reported rotation component, never a camera/IMU calibration. */
export type FactoryRotationFrame = Readonly<{
  sessionEpoch: string; cameraBindingEpoch: string; opticalFrameId: string; opticalEpoch: string;
  frameId: string; frameEpoch: string; observationOrdinal: number;
  imageTimestampNs: string; captureResultFrameNumber: string; cameraToken: string;
}>;
type Quaternion = readonly [number, number, number, number];
export type FactoryCameraBinding = Readonly<{
  protocol: "walkthu-single-camera-identity/v1";
  sessionEpoch: string; cameraBindingEpoch: string; androidApi: number;
  boundCameraToken: string; characteristicsCameraToken: string; poseReferenceCameraToken: string;
  availableCapabilitiesRaw: readonly number[] | null;
  characteristicsSource: string; resultSource: string;
  characteristicsReadBeforeElapsedRealtimeNs: string; characteristicsReadAfterElapsedRealtimeNs: string;
  lensPoseReferenceRaw: number | null; lensPoseReferenceSource: string;
}>;
export type FactoryCameraRotation = Readonly<{
  protocol: "walkthu-android-factory-camera-rotation/v1";
  status: "candidate" | "unknown" | "failed"; reason: string;
  scope: FactoryRotationFrame | null;
  rotation: Readonly<{
    provenance: "Camera2-capture-result-device-to-native-camera-rotation-conjugated";
    reference: "primary-gyroscope";
    rawDeviceToCameraXyzw: Quaternion;
    cameraToDeviceAxesXyzw: Quaternion;
    operation: "vectorDevice=rotationCameraToDeviceAxes*vectorNativeCamera";
    arithmeticNormTolerance: number; physicalErrorBoundRad: null;
  }> | null;
  cameraToSelectedImu: null; cameraPositionInBodyM: null; rasterOpticalAxes: null;
  measuredSynchronizationErrorNs: null; physicalUp: null; walkingHeadingRad: null;
  estimatorAdmission: false; sourceQualifiedHardware: false;
}>;

// Same binary32 consistency threshold as android-camera-imu-binding.ts; not a physical error bound.
const NORM_TOLERANCE = 64 * 2 ** -24;
const SCOPE_TEXT = ["sessionEpoch", "cameraBindingEpoch", "opticalFrameId", "opticalEpoch", "frameId", "frameEpoch"] as const;
const PIXELS = "sourceX=left+floor((2*x+1)*cropWidth/(2*outputWidth));sourceY=top+floor((2*y+1)*cropHeight/(2*outputHeight));no-rotation";
class Missing extends Error {}
function data(value: unknown): object {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw new Error("non-data-object");
  return value;
}
function own(value: unknown, key: string): unknown {
  const p = Object.getOwnPropertyDescriptor(data(value), key);
  if (p && !("value" in p)) throw new Error("accessor-metadata");
  return p?.value ?? null;
}
function required(value: unknown, reason: string): unknown {
  if (value === null) throw new Missing(reason);
  return value;
}
function text(value: unknown): string {
  required(value, "identity-unavailable");
  if (typeof value !== "string" || value.length < 1 || value.length > 256 || value.trim().length === 0) throw new Error("invalid-identity");
  return value;
}
function integer(value: unknown, minimum = 0, maximum = Number.MAX_SAFE_INTEGER): number {
  required(value, "integer-unavailable");
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum || value > maximum) throw new Error("invalid-integer");
  return value;
}
function ns(value: unknown): string {
  const s = text(value);
  if (!/^(0|[1-9][0-9]{0,18})$/.test(s) || (s.length === 19 && s > "9223372036854775807")) throw new Error("invalid-exact-ns");
  return s;
}
function list(value: unknown, cap: number): unknown[] {
  required(value, "array-unavailable");
  if (!Array.isArray(value) || value.length > cap) throw new Error("array-bound");
  return Array.from({ length: value.length }, (_, i) => {
    const p = Object.getOwnPropertyDescriptor(value, String(i));
    if (!p || !("value" in p)) throw new Error("non-data-array");
    return p.value;
  });
}
function freeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function frame(value: unknown): FactoryRotationFrame {
  const out = Object.fromEntries(SCOPE_TEXT.map(k => [k, text(own(value, k))]));
  const imageTimestampNs = ns(own(value, "imageTimestampNs"));
  if (imageTimestampNs === "0") throw new Error("nonpositive-image-timestamp");
  return { ...out, observationOrdinal: integer(own(value, "observationOrdinal"), 1), imageTimestampNs,
    captureResultFrameNumber: ns(own(value, "captureResultFrameNumber")), cameraToken: text(own(value, "cameraToken")) } as FactoryRotationFrame;
}

/** Called only on the matching native camera-bound status by the generation owner.
 * This snapshot carries source metadata, not a successful calibration or estimator admission.
 */
export function ownFactoryCameraBinding(value: unknown, current: { sessionEpoch: string; cameraBindingEpoch: string; receiptElapsedRealtimeNs?: string }): FactoryCameraBinding {
  if (own(value, "protocol") !== "walkthu-single-camera-identity/v1") throw new Error("unsupported-camera-binding-protocol");
  const sessionEpoch = text(own(value, "sessionEpoch")), cameraBindingEpoch = text(own(value, "cameraBindingEpoch"));
  if (sessionEpoch !== current.sessionEpoch || cameraBindingEpoch !== current.cameraBindingEpoch) throw new Error("camera-binding-owner-conflict");
  const before = ns(own(value, "characteristicsReadBeforeElapsedRealtimeNs")), after = ns(own(value, "characteristicsReadAfterElapsedRealtimeNs"));
  if (BigInt(before) > BigInt(after)) throw new Error("camera-binding-read-bracket-conflict");
  if (current.receiptElapsedRealtimeNs !== undefined && BigInt(after) > BigInt(ns(current.receiptElapsedRealtimeNs))) throw new Error("camera-binding-read-after-status");
  const bound = text(own(value, "boundCameraToken")), characteristics = text(own(value, "characteristicsCameraToken")), referenceCamera = text(own(value, "poseReferenceCameraToken"));
  if (bound !== characteristics || bound !== referenceCamera) throw new Error("camera-binding-camera-role-conflict");
  const rawCapabilities = own(value, "availableCapabilitiesRaw");
  const capabilities = rawCapabilities === null ? null : list(rawCapabilities, 64).map(v => integer(v, 0, 2147483647));
  if (capabilities && new Set(capabilities).size !== capabilities.length) throw new Error("duplicate-camera-capabilities");
  const reference = own(value, "lensPoseReferenceRaw");
  return freeze({ protocol: "walkthu-single-camera-identity/v1", sessionEpoch, cameraBindingEpoch,
    androidApi: integer(own(value, "androidApi"), 1, 1000), boundCameraToken: bound,
    characteristicsCameraToken: characteristics, poseReferenceCameraToken: referenceCamera,
    availableCapabilitiesRaw: capabilities, characteristicsSource: text(own(value, "characteristicsSource")), resultSource: text(own(value, "resultSource")),
    characteristicsReadBeforeElapsedRealtimeNs: before, characteristicsReadAfterElapsedRealtimeNs: after,
    lensPoseReferenceRaw: reference === null ? null : integer(reference, -2147483648, 2147483647),
    lensPoseReferenceSource: text(own(value, "lensPoseReferenceSource")) });
}

/** The capture qualifier uses this entry, joining frame claims to the separately latched bind snapshot.
 * Keeping the low-level component decoder separate avoids treating that decoder as owner evidence.
 */
export function deriveBoundFactoryCameraRotation(event: unknown, current: unknown, binding: FactoryCameraBinding | null,
  bindingFailed = false): FactoryCameraRotation {
  const result = deriveFactoryCameraRotation(event, current);
  const refuse = (status: "failed" | "unknown", reason: string) => freeze({ ...result, status, reason, rotation: null });
  if (bindingFailed) return refuse("failed", "factory-camera-binding-retired");
  if (!binding) return refuse("unknown", "independent-camera-binding-unavailable");
  try {
    const expected = frame(current), held = ownFactoryCameraBinding(binding, expected);
    if (held.boundCameraToken !== expected.cameraToken) throw new Error("factory-binding-camera-conflict");
    const payload = own(event, "nativeEvent") ?? event, identity = own(payload, "factoryCameraIdentity");
    if (JSON.stringify(ownFactoryCameraBinding(identity, expected)) !== JSON.stringify(held)) throw new Error("factory-frame-bind-snapshot-conflict");
    const characteristics = own(payload, "rawCameraCharacteristics");
    if (own(characteristics, "readBeforeElapsedRealtimeNs") !== held.characteristicsReadBeforeElapsedRealtimeNs ||
      own(characteristics, "readAfterElapsedRealtimeNs") !== held.characteristicsReadAfterElapsedRealtimeNs ||
      own(characteristics, "lensPoseReferenceRaw") !== held.lensPoseReferenceRaw ||
      own(characteristics, "lensPoseReferenceSource") !== held.lensPoseReferenceSource) throw new Error("factory-characteristics-bind-snapshot-conflict");
    return result;
  } catch (error) {
    return refuse(error instanceof Missing ? "unknown" : "failed", error instanceof Error ? error.message : "unreadable-factory-binding");
  }
}

/** `current` is held by the capture owner; never construct it from this event inside the decoder.
 * Identity tokens are native recording-local aliases of actual Camera2 IDs, not arbitrary caller labels.
 * Old producers omit factoryCameraIdentity and remain unknown. No numeric/default fallback exists.
 */
export function deriveFactoryCameraRotation(event: unknown, current: unknown): FactoryCameraRotation {
  const out: FactoryCameraRotation = { protocol: "walkthu-android-factory-camera-rotation/v1", status: "unknown",
    reason: "factory-camera-identity-unavailable", scope: null, rotation: null,
    cameraToSelectedImu: null, cameraPositionInBodyM: null, rasterOpticalAxes: null,
    measuredSynchronizationErrorNs: null, physicalUp: null, walkingHeadingRad: null,
    estimatorAdmission: false, sourceQualifiedHardware: false };
  let scope: FactoryRotationFrame | null = null;
  try {
    const payload = own(event, "nativeEvent") ?? event;
    if (own(payload, "protocol") !== "walkthu-android-capture-v1" || own(payload, "kind") !== "camera-frame-candidate") throw new Missing("unsupported-capture-kind");
    const identity = required(own(payload, "factoryCameraIdentity"), "factory-camera-identity-unavailable");
    if (own(identity, "protocol") !== "walkthu-single-camera-identity/v1") throw new Missing("unsupported-camera-identity");
    const expected = frame(current), source = own(payload, "sourceClock");
    scope = frame({ ...Object.fromEntries(SCOPE_TEXT.map(k => [k, own(payload, k)])),
      observationOrdinal: own(payload, "observationOrdinal"), imageTimestampNs: own(source, "value"),
      captureResultFrameNumber: own(payload, "captureResultFrameNumber"), cameraToken: own(identity, "boundCameraToken") });
    if (JSON.stringify(scope) !== JSON.stringify(expected)) throw new Error("current-frame-or-camera-conflict");
    if (own(source, "id") !== "android-camera-imageinfo" || own(source, "epoch") !== scope.sessionEpoch ||
      own(source, "unit") !== "ns" || own(source, "semantics") !== "api-image-timestamp") throw new Error("source-clock-scope-conflict");
    if (own(identity, "sessionEpoch") !== scope.sessionEpoch || own(identity, "cameraBindingEpoch") !== scope.cameraBindingEpoch) throw new Error("identity-owner-conflict");
    if (integer(own(identity, "androidApi"), 1, 1000) < 28) throw new Missing("pose-reference-api-unavailable");
    const capabilities = list(own(identity, "availableCapabilitiesRaw"), 64).map(v => integer(v, 0, 2147483647));
    if (capabilities.length === 0) throw new Missing("camera-capabilities-unavailable");
    if (new Set(capabilities).size !== capabilities.length) throw new Error("duplicate-camera-capabilities");
    if (capabilities.includes(11)) throw new Missing("logical-multicamera-unsupported");
    if (own(identity, "activePhysicalCameraToken") !== null) throw new Error("unexpected-physical-camera-on-single-camera-path");
    for (const key of ["characteristicsCameraToken", "captureSessionDeviceCameraToken", "poseReferenceCameraToken", "poseResultCameraToken"]) {
      if (text(own(identity, key)) !== scope.cameraToken) throw new Error("camera-provenance-conflict:" + key);
    }
    if (own(identity, "characteristicsSource") !== "Camera2CameraInfo.getCameraCharacteristic" ||
      own(identity, "resultSource") !== "CameraCaptureSession.device.id+TotalCaptureResult") throw new Error("camera-source-role-conflict");
    if (own(payload, "captureResultMatched") !== true || own(payload, "opticalContextMatched") !== true) throw new Missing("exact-capture-result-unavailable");
    const result = required(own(payload, "captureResult"), "capture-result-unavailable");
    if (ns(own(result, "sensorTimestampNs")) !== scope.imageTimestampNs) throw new Error("capture-result-timestamp-conflict");
    const c = required(own(payload, "rawCameraCharacteristics"), "camera-characteristics-unavailable");
    if (own(c, "lensPoseReferenceSource") !== "CameraCharacteristics.LENS_POSE_REFERENCE") throw new Missing("pose-reference-source-unavailable");
    const before = ns(own(c, "readBeforeElapsedRealtimeNs")), after = ns(own(c, "readAfterElapsedRealtimeNs"));
    const receipt = required(own(payload, "receiptClock"), "receipt-clock-unavailable");
    if (own(c, "readClockSemantics") !== "native-processing-bracket-not-acquisition" ||
      own(receipt, "id") !== "android-elapsed-realtime" || own(receipt, "epoch") !== scope.sessionEpoch ||
      own(receipt, "unit") !== "ns" || own(receipt, "semantics") !== "receipt-only") throw new Error("characteristics-read-clock-conflict");
    if (BigInt(before) > BigInt(after) || BigInt(after) > BigInt(ns(own(receipt, "value")))) throw new Error("characteristics-read-bracket-conflict");
    if (integer(own(c, "lensPoseReferenceRaw"), -2147483648, 2147483647) !== 1) throw new Missing("primary-gyro-pose-reference-unavailable");
    if (own(result, "poseSource") !== "capture-result" || own(result, "poseReference") !== null) throw new Error("pose-result-source-conflict");
    // The component is for native camera axes only. These guards prevent a proposed consumer
    // from treating a rotated/stabilized raster as if this were its optical-axis qualification.
    if (own(payload, "rotationAppliedToPixels") !== false || own(payload, "pixelTransform") !== PIXELS ||
      ["videoStabilizationModeRaw", "opticalStabilizationModeRaw", "rotateAndCropModeRaw"].some(k => own(result, k) !== 0)) throw new Missing("unaccounted-camera-processing");
    const raw = list(own(result, "poseRotationXyzw"), 4);
    if (raw.length !== 4 || raw.some(v => typeof v !== "number" || !Number.isFinite(v))) throw new Error("invalid-pose-quaternion");
    const q = raw as number[], norm = Math.hypot(...q);
    if (!Number.isFinite(norm) || Math.abs(norm - 1) > NORM_TOLERANCE) throw new Error("nonunit-pose-quaternion");
    // Camera2 gives device→camera in XYZW order. Unit conjugation reverses direction;
    // no display rotation, SensorPlacement rotation, or translation is applied here.
    const inverse: Quaternion = [-q[0] / norm, -q[1] / norm, -q[2] / norm, q[3] / norm];
    return freeze({ ...out, status: "candidate", reason: "api-reported-native-camera-to-device-rotation-only", scope,
      rotation: { provenance: "Camera2-capture-result-device-to-native-camera-rotation-conjugated", reference: "primary-gyroscope",
        rawDeviceToCameraXyzw: [...q] as unknown as Quaternion, cameraToDeviceAxesXyzw: inverse,
        operation: "vectorDevice=rotationCameraToDeviceAxes*vectorNativeCamera", arithmeticNormTolerance: NORM_TOLERANCE, physicalErrorBoundRad: null } });
  } catch (error) {
    return freeze({ ...out, scope, status: error instanceof Missing ? "unknown" : "failed",
      reason: error instanceof Error ? error.message : "unreadable-camera-metadata" });
  }
}
