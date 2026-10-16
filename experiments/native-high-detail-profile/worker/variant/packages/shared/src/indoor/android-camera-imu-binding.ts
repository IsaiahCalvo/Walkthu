/** Original MIT; see android-camera-imu-binding.LICENSE. Conditional metadata, never hardware qualification. */
export type CameraImuVector3 = readonly [number, number, number];
export type CameraImuMatrix3 = readonly [number, number, number, number, number, number, number, number, number];
export type CameraImuQuaternion = readonly [number, number, number, number];
export type CameraImuComponent<T> = {
  status: "candidate" | "unknown" | "failed";
  reason: string;
  value: T | null;
};
export type AndroidCameraImuScope = {
  sessionEpoch: string; cameraBindingEpoch: string; opticalFrameId: string; opticalEpoch: string;
  frameId: string; frameEpoch: string; imageTimestampNs: string; observationOrdinal: number;
  sensorRegistrationEpoch: string; accelerometerRegistrationId: string | null; gyroscopeRegistrationId: string | null;
};
export type AndroidAdditionalInfoFrame = {
  type: number; serial: number; callbackOrdinal: number; receiptElapsedRealtimeNs: string;
  floatValues: readonly number[] | null; intValues: readonly number[] | null;
};
export type AndroidSensorPlacementBatch = {
  registrationId: string; registrationEpoch: string; deviceFrameId: string;
  frames: readonly AndroidAdditionalInfoFrame[];
};
export type AndroidBindingSensor = {
  registrationId: string; registrationEpoch: string; registered: boolean | null;
  id: number | null; type: number; stringType: string | null; name: string | null; vendor: string | null;
  version: number | null; wakeUp: boolean | null; dynamic: boolean | null;
  composite: boolean | null; physicalSourceEvidence: string | null;
  vectorFrame: string | null; clockFamily: string | null; additionalInfoSupported: boolean | null;
  lastVector: readonly number[] | null; estimatedBias: readonly number[] | null;
  placement: AndroidSensorPlacementBatch | null;
};
export type AndroidCameraImuSnapshot = {
  protocol: "walkthu-android-camera-imu-binding/v1";
  scope: AndroidCameraImuScope;
  camera: {
    scope: AndroidCameraImuScope; resultTimestampNs: string; resultFrameNumber: string;
    poseSource: string | null; poseReference: string | number | null;
    poseRotation: readonly number[] | null; poseTranslation: readonly number[] | null;
    timestampSource: string | number | null; opticalAxes: string | null; rigidity: string | null;
  };
  accelerometer: AndroidBindingSensor | null;
  gyroscope: AndroidBindingSensor | null;
  primaryGyroscopeBinding: {
    kind: string; evidenceId: string; sessionEpoch: string;
    registrationId: string; registrationEpoch: string;
  } | null;
  declaredPrior: {
    kind: "experimental-declared-prior"; declarationId: string;
    rotationCameraToBodyXyzw: readonly number[]; translationCameraInBodyM: readonly number[];
  } | null;
};
export type AndroidCameraImuTransform = {
  operation: "pointBody=rotationCameraToBody*pointCamera+cameraPositionInBodyM";
  bodyAxes: "android-device-axes"; bodyOrigin: "selected-accelerometer-center";
  rotationCameraToBody: CameraImuMatrix3; cameraPositionInBodyM: CameraImuVector3;
  provenance: "conditional-api-metadata-with-explicit-primary-gyro-identity";
};
export type AndroidCameraImuBindingDecision = {
  status: "candidate" | "unknown" | "failed"; reason: string;
  raw: {
    scope: AndroidCameraImuScope | null;
    camera: AndroidCameraImuSnapshot["camera"] | null;
    accelerometer: AndroidBindingSensor | null; gyroscope: AndroidBindingSensor | null;
    primaryGyroscopeBinding: AndroidCameraImuSnapshot["primaryGyroscopeBinding"];
    declaredPrior: AndroidCameraImuSnapshot["declaredPrior"];
  };
  deviceToCameraRotation: CameraImuComponent<CameraImuMatrix3>;
  cameraPositionRelativeToPrimaryGyroscopeM: CameraImuComponent<CameraImuVector3>;
  sensorPositionsInDeviceM: { accelerometer: CameraImuComponent<CameraImuVector3>; gyroscope: CameraImuComponent<CameraImuVector3> };
  cameraToBody: CameraImuComponent<AndroidCameraImuTransform>;
  clockFamily: CameraImuComponent<"android-elapsed-realtime-ns">;
  experimentalPrior: CameraImuComponent<{
    declarationId: string; rotationCameraToBody: CameraImuMatrix3; cameraPositionInBodyM: CameraImuVector3;
    provenance: "experimental-declared-prior-not-source-metadata"; selectedAutomatically: false;
  }>;
  eventVectorOperation: "preserve-android-device-axis-values-no-placement-rotation";
  timestampReference: "first-active-array-row-exposure-start" | null;
  arithmeticTolerance: { value: number; meaning: "binary32-metadata-consistency-not-physical-error" };
  physicalRotationErrorRad: null; physicalTranslationErrorM: null; clockMappingErrorNs: null;
  sourceToSessionMapping: null; nativeHardwareQualification: null; positionM: null; walkingHeadingRad: null;
  estimatorAdmission: false; sourceQualifiedHardware: false;
};

// A fixed float-metadata consistency tolerance; never a measured calibration/error bound.
const ROUNDING = 64 * 2 ** -24;
const DEVICE = "android-sensor-device";
const CLOCK = "android-elapsed-realtime-ns";
class Missing extends Error {}
class Invalid extends Error {}
const absent = <T>(reason: string): CameraImuComponent<T> => ({ status: "unknown", reason, value: null });
const candidate = <T>(value: T, reason: string): CameraImuComponent<T> => ({ status: "candidate", reason, value });
function object(value: unknown): object {
  if (value === null || typeof value !== "object" || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw new Invalid("non-data-object");
  return value;
}
function own(value: unknown, key: string): unknown {
  const property = Object.getOwnPropertyDescriptor(object(value), key);
  if (property && !("value" in property)) throw new Invalid("accessor-metadata");
  return property?.value ?? null;
}
function text(value: unknown): string {
  if (typeof value !== "string" || value.length < 1 || value.length > 256 || value.trim().length === 0) throw new Invalid("invalid-identifier");
  return value;
}
const maybeText = (value: unknown): string | null => value === null ? null : text(value);
function finite(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Invalid("nonfinite-number");
  return value;
}
function integer(value: unknown, minimum = 0, maximum = Number.MAX_SAFE_INTEGER): number {
  const n = finite(value);
  if (!Number.isSafeInteger(n) || n < minimum || n > maximum) throw new Invalid("invalid-integer");
  return n;
}
function flag(value: unknown): boolean | null {
  if (value !== null && typeof value !== "boolean") throw new Invalid("invalid-boolean");
  return value;
}
function rawEnum(value: unknown): string | number | null {
  return value === null ? null : typeof value === "string" ? text(value) : integer(value, -2147483648, 2147483647);
}
function ns(value: unknown): string {
  const s = text(value);
  if (!/^(0|[1-9][0-9]{0,18})$/.test(s) || (s.length === 19 && s > "9223372036854775807")) throw new Invalid("invalid-exact-ns");
  return s;
}
function numbers(value: unknown, cap = 64, integers = false): number[] | null {
  if (value === null) return null;
  if (!Array.isArray(value) || value.length > cap) throw new Invalid("array-cap-or-type");
  return Array.from({ length: value.length }, (_, index) => {
    const property = Object.getOwnPropertyDescriptor(value, String(index));
    if (!property || !("value" in property)) throw new Invalid("non-data-array");
    return integers ? integer(property.value, -2147483648, 2147483647) : finite(property.value);
  });
}
function tuple(value: readonly number[] | null, length: number): number[] {
  if (!value || value.length !== length) throw new Invalid("invalid-tuple-length");
  return [...value];
}
function scope(value: unknown): AndroidCameraImuScope {
  const imageTimestampNs = ns(own(value, "imageTimestampNs"));
  if (imageTimestampNs === "0") throw new Invalid("nonpositive-image-timestamp");
  return { sessionEpoch: text(own(value, "sessionEpoch")), cameraBindingEpoch: text(own(value, "cameraBindingEpoch")),
    opticalFrameId: text(own(value, "opticalFrameId")), opticalEpoch: text(own(value, "opticalEpoch")),
    frameId: text(own(value, "frameId")), frameEpoch: text(own(value, "frameEpoch")),
    imageTimestampNs, observationOrdinal: integer(own(value, "observationOrdinal")),
    sensorRegistrationEpoch: text(own(value, "sensorRegistrationEpoch")),
    accelerometerRegistrationId: maybeText(own(value, "accelerometerRegistrationId")),
    gyroscopeRegistrationId: maybeText(own(value, "gyroscopeRegistrationId")) };
}
function placement(value: unknown): AndroidSensorPlacementBatch | null {
  if (value === null) return null;
  const frames = own(value, "frames");
  if (!Array.isArray(frames) || frames.length > 16) throw new Invalid("additional-info-frame-cap");
  const copied = Array.from({ length: frames.length }, (_, index): AndroidAdditionalInfoFrame => {
    const property = Object.getOwnPropertyDescriptor(frames, String(index));
    if (!property || !("value" in property)) throw new Invalid("non-data-array");
    const frame = property.value;
    return { type: integer(own(frame, "type"), 0, 2147483647), serial: integer(own(frame, "serial"), 0, 2147483647),
      callbackOrdinal: integer(own(frame, "callbackOrdinal")), receiptElapsedRealtimeNs: ns(own(frame, "receiptElapsedRealtimeNs")),
      floatValues: numbers(own(frame, "floatValues")), intValues: numbers(own(frame, "intValues"), 64, true) };
  });
  return { registrationId: text(own(value, "registrationId")), registrationEpoch: text(own(value, "registrationEpoch")),
    deviceFrameId: text(own(value, "deviceFrameId")), frames: copied };
}
function sensor(value: unknown): AndroidBindingSensor | null {
  if (value === null) return null;
  const id = own(value, "id"), version = own(value, "version");
  return { registrationId: text(own(value, "registrationId")), registrationEpoch: text(own(value, "registrationEpoch")),
    registered: flag(own(value, "registered")), id: id === null ? null : integer(id, -2147483648, 2147483647),
    type: integer(own(value, "type"), 0, 2147483647), stringType: maybeText(own(value, "stringType")),
    name: maybeText(own(value, "name")), vendor: maybeText(own(value, "vendor")), version: version === null ? null : integer(version),
    wakeUp: flag(own(value, "wakeUp")), dynamic: flag(own(value, "dynamic")), composite: flag(own(value, "composite")),
    physicalSourceEvidence: maybeText(own(value, "physicalSourceEvidence")), vectorFrame: maybeText(own(value, "vectorFrame")),
    clockFamily: maybeText(own(value, "clockFamily")), additionalInfoSupported: flag(own(value, "additionalInfoSupported")),
    lastVector: numbers(own(value, "lastVector")), estimatedBias: numbers(own(value, "estimatedBias")), placement: placement(own(value, "placement")) };
}
function immutable<T>(value: T): T {
  if (value !== null && typeof value === "object") { for (const item of Object.values(value)) immutable(item); Object.freeze(value); }
  return value;
}
const same = (a: AndroidCameraImuScope, b: AndroidCameraImuScope) => JSON.stringify(a) === JSON.stringify(b);
function quaternion(value: readonly number[] | null): CameraImuMatrix3 {
  const q = tuple(value, 4), norm = Math.hypot(...q);
  if (!Number.isFinite(norm) || Math.abs(norm - 1) > ROUNDING) throw new Invalid("nonunit-quaternion");
  // Preserve the raw Float values; normalize only their accepted arithmetic representation.
  const [x, y, z, w] = q.map(n => n / norm);
  return [1-2*y*y-2*z*z, 2*x*y-2*z*w, 2*x*z+2*y*w, 2*x*y+2*z*w, 1-2*x*x-2*z*z,
    2*y*z-2*x*w, 2*x*z-2*y*w, 2*y*z+2*x*w, 1-2*x*x-2*y*y].map(finite) as unknown as CameraImuMatrix3;
}
const transpose = (r: CameraImuMatrix3): CameraImuMatrix3 => [r[0],r[3],r[6],r[1],r[4],r[7],r[2],r[5],r[8]];
function properRotation(r: readonly number[]): void {
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
    let dot = 0; for (let k = 0; k < 3; k++) dot += r[a*3+k] * r[b*3+k];
    if (Math.abs(finite(dot) - (a === b ? 1 : 0)) > ROUNDING) throw new Invalid("nonrigid-placement-rotation");
  }
  const det = finite(r[0]*(r[4]*r[8]-r[5]*r[7])-r[1]*(r[3]*r[8]-r[5]*r[6])+r[2]*(r[3]*r[7]-r[4]*r[6]));
  if (Math.abs(det - 1) > ROUNDING) throw new Invalid("reflected-placement-rotation");
}
function sensorReason(s: AndroidBindingSensor | null, role: "accelerometer" | "gyroscope", current: AndroidCameraImuScope): string | null {
  if (!s) return "missing-" + role;
  const expected = role === "accelerometer" ? current.accelerometerRegistrationId : current.gyroscopeRegistrationId;
  if (s.registrationId !== expected || s.registrationEpoch !== current.sensorRegistrationEpoch) return "sensor-registration-scope-conflict";
  if (s.registered !== true || s.vectorFrame !== DEVICE) return "sensor-registration-or-device-axes-unknown";
  if (!(role === "accelerometer" ? [1,35] : [4,16]).includes(s.type)) return "unsupported-sensor-type";
  if (s.lastVector !== null) tuple(s.lastVector, 3);
  if (s.estimatedBias !== null) tuple(s.estimatedBias, 3);
  return null;
}
function position(s: AndroidBindingSensor, current: AndroidCameraImuScope): CameraImuVector3 {
  const p = s.placement;
  if (s.composite !== false || !s.physicalSourceEvidence) throw new Missing("physical-sensor-origin-evidence-unknown");
  if (s.dynamic !== false) throw new Missing("dynamic-sensor-rigidity-unknown");
  if (s.additionalInfoSupported !== true || !p) throw new Missing("sensor-placement-unavailable");
  if (p.registrationId !== s.registrationId || p.registrationEpoch !== s.registrationEpoch || p.deviceFrameId !== DEVICE) throw new Missing("placement-sensor-scope-conflict");
  const frames = p.frames;
  if (frames.length < 3 || frames[0].type !== 0 || frames[frames.length-1].type !== 1 ||
      frames.filter(f => f.type === 0).length !== 1 || frames.filter(f => f.type === 1).length !== 1) throw new Missing("incomplete-placement-batch");
  let previous = -1;
  for (const frame of frames) {
    if (frame.callbackOrdinal <= previous || frame.callbackOrdinal > current.observationOrdinal) throw new Missing("placement-availability-or-order-unknown");
    previous = frame.callbackOrdinal;
  }
  const values = frames.filter(f => f.type === 0x10003);
  if (values.length !== 1) throw new Missing("placement-absent-or-ambiguous");
  const m = tuple(values[0].floatValues, 12);
  properRotation([m[0],m[1],m[2],m[4],m[5],m[6],m[8],m[9],m[10]]);
  return [m[3]/1000, m[7]/1000, m[11]/1000].map(finite) as unknown as CameraImuVector3;
}
function optionalComponent<T>(derive: () => T, reason: string): CameraImuComponent<T> {
  try { return candidate(derive(), reason); }
  catch (error) { return { status: error instanceof Missing ? "unknown" : "failed", reason: error instanceof Error ? error.message : "invalid-metadata", value: null }; }
}

/**
 * `current` comes independently from the live capture owner, never a saved/browsed snapshot.
 * Optional raw identifiers are caller-controlled local metadata, not an export/telemetry policy.
 */
export function deriveCameraImuBinding(input: unknown, current: unknown): AndroidCameraImuBindingDecision {
  const out: AndroidCameraImuBindingDecision = {
    status: "unknown", reason: "missing-binding-metadata",
    raw: { scope: null, camera: null, accelerometer: null, gyroscope: null, primaryGyroscopeBinding: null, declaredPrior: null },
    deviceToCameraRotation: absent("camera-pose-unavailable"), cameraPositionRelativeToPrimaryGyroscopeM: absent("camera-pose-unavailable"),
    sensorPositionsInDeviceM: { accelerometer: absent("sensor-placement-unavailable"), gyroscope: absent("sensor-placement-unavailable") },
    cameraToBody: absent("primary-gyro-origin-binding-unknown"), clockFamily: absent("clock-family-unknown"), experimentalPrior: absent("no-declared-prior"),
    eventVectorOperation: "preserve-android-device-axis-values-no-placement-rotation", timestampReference: null,
    arithmeticTolerance: { value: ROUNDING, meaning: "binary32-metadata-consistency-not-physical-error" },
    physicalRotationErrorRad: null, physicalTranslationErrorM: null, clockMappingErrorNs: null, sourceToSessionMapping: null,
    nativeHardwareQualification: null, positionM: null, walkingHeadingRad: null, estimatorAdmission: false, sourceQualifiedHardware: false,
  };
  try {
    if (own(input, "protocol") !== "walkthu-android-camera-imu-binding/v1") throw new Missing("unsupported-input-contract");
    const camera = own(input, "camera");
    out.raw.camera = { scope: scope(own(camera, "scope")), resultTimestampNs: ns(own(camera, "resultTimestampNs")), resultFrameNumber: ns(own(camera, "resultFrameNumber")),
      poseSource: maybeText(own(camera, "poseSource")), poseReference: rawEnum(own(camera, "poseReference")),
      poseRotation: numbers(own(camera, "poseRotation")), poseTranslation: numbers(own(camera, "poseTranslation")),
      timestampSource: rawEnum(own(camera, "timestampSource")), opticalAxes: maybeText(own(camera, "opticalAxes")), rigidity: maybeText(own(camera, "rigidity")) };
    out.raw.scope = scope(own(input, "scope"));
    out.raw.accelerometer = sensor(own(input, "accelerometer")); out.raw.gyroscope = sensor(own(input, "gyroscope"));
    const join = own(input, "primaryGyroscopeBinding");
    if (join !== null) out.raw.primaryGyroscopeBinding = { kind: text(own(join, "kind")), evidenceId: text(own(join, "evidenceId")),
      sessionEpoch: text(own(join, "sessionEpoch")), registrationId: text(own(join, "registrationId")), registrationEpoch: text(own(join, "registrationEpoch")) };
    const prior = own(input, "declaredPrior");
    if (prior !== null) {
      if (own(prior, "kind") !== "experimental-declared-prior") throw new Invalid("undeclared-prior-kind");
      out.raw.declaredPrior = { kind: "experimental-declared-prior", declarationId: text(own(prior, "declarationId")),
        rotationCameraToBodyXyzw: numbers(own(prior, "rotationCameraToBodyXyzw")) ?? [], translationCameraInBodyM: numbers(own(prior, "translationCameraInBodyM")) ?? [] };
    }
    if (current === null || current === undefined) throw new Missing("active-capture-owner-unavailable");
    const expected = scope(current), observed = out.raw.scope, c = out.raw.camera;
    if (!same(expected, observed) || !same(c.scope, observed) || c.resultTimestampNs !== observed.imageTimestampNs) throw new Missing("not-current-owned-camera-frame");
    out.timestampReference = "first-active-array-row-exposure-start";
    const a = out.raw.accelerometer, g = out.raw.gyroscope;
    const ar = sensorReason(a, "accelerometer", expected), gr = sensorReason(g, "gyroscope", expected);
    out.sensorPositionsInDeviceM.accelerometer = optionalComponent(() => {
      if (ar || !a) throw new Missing(ar ?? "missing-accelerometer");
      return position(a, expected);
    }, "api-selected-accelerometer-position-in-device-axes-metres");
    out.sensorPositionsInDeviceM.gyroscope = optionalComponent(() => {
      if (gr || !g) throw new Missing(gr ?? "missing-gyroscope");
      return position(g, expected);
    }, "api-selected-gyroscope-position-in-device-axes-metres");
    const pose = c.poseReference === 0 || c.poseReference === "PRIMARY_CAMERA" ? "primary-camera" :
      c.poseReference === 1 || c.poseReference === "GYROSCOPE" ? "primary-gyroscope" :
      c.poseReference === 2 || c.poseReference === "UNDEFINED" ? "undefined" : "unsupported-reference";
    const knownPose = ["capture-result", "camera-characteristics-explicit-fallback"].includes(c.poseSource ?? "") &&
      c.opticalAxes === "native-optical-axes-confirmed" && ["primary-camera", "primary-gyroscope"].includes(pose);
    if (knownPose && c.poseRotation !== null) out.deviceToCameraRotation = optionalComponent(() => quaternion(c.poseRotation), "conditional-api-device-to-camera-rotation");
    else out.deviceToCameraRotation = absent(pose === "undefined" ? "undefined-reference-default-facing-is-not-calibration" : "camera-pose-reference-or-axes-unknown");
    if (pose === "primary-gyroscope" && knownPose && c.poseTranslation !== null) out.cameraPositionRelativeToPrimaryGyroscopeM = optionalComponent(
      () => tuple(c.poseTranslation, 3) as unknown as CameraImuVector3, "api-camera-position-relative-to-primary-gyro-not-selected-sensor");
    else out.cameraPositionRelativeToPrimaryGyroscopeM = absent("camera-position-origin-is-not-bound-primary-gyro");
    if ((c.timestampSource === 1 || c.timestampSource === "REALTIME") && !ar && !gr && a?.clockFamily === CLOCK && g?.clockFamily === CLOCK) {
      out.clockFamily = candidate<"android-elapsed-realtime-ns">(CLOCK, "common-api-timebase-not-measured-synchronization-error");
    }
    out.cameraToBody = optionalComponent<AndroidCameraImuTransform>(() => {
      if (ar || gr || !a || !g) throw new Missing(ar ?? gr ?? "missing-sensor");
      const identity = out.raw.primaryGyroscopeBinding;
      if (!identity || identity.kind !== "device-oem-primary-gyroscope-binding" || identity.sessionEpoch !== expected.sessionEpoch ||
          identity.registrationId !== g.registrationId || identity.registrationEpoch !== g.registrationEpoch) throw new Missing("primary-gyro-origin-binding-unknown");
      if (c.rigidity !== "device-source-static-rigid") throw new Missing("camera-device-rigidity-unknown");
      if (!out.deviceToCameraRotation.value || !out.cameraPositionRelativeToPrimaryGyroscopeM.value) throw new Missing("camera-pose-or-primary-gyro-origin-unknown");
      const pg = out.sensorPositionsInDeviceM.gyroscope.value, pa = out.sensorPositionsInDeviceM.accelerometer.value;
      if (!pg || !pa) throw new Missing("current-physical-sensor-placements-unknown");
      const pcg = out.cameraPositionRelativeToPrimaryGyroscopeM.value;
      const translation = pg.map((n, i) => finite(finite(n + pcg[i]) - pa[i])) as unknown as CameraImuVector3;
      return { operation: "pointBody=rotationCameraToBody*pointCamera+cameraPositionInBodyM", bodyAxes: "android-device-axes",
        bodyOrigin: "selected-accelerometer-center", rotationCameraToBody: transpose(out.deviceToCameraRotation.value),
        cameraPositionInBodyM: translation, provenance: "conditional-api-metadata-with-explicit-primary-gyro-identity" };
    }, "conditional-api-camera-to-selected-accelerometer-body");
    if (out.raw.declaredPrior) out.experimentalPrior = optionalComponent<NonNullable<AndroidCameraImuBindingDecision["experimentalPrior"]["value"]>>(() => {
      const p = out.raw.declaredPrior!;
      return { declarationId: p.declarationId, rotationCameraToBody: quaternion(p.rotationCameraToBodyXyzw),
        cameraPositionInBodyM: tuple(p.translationCameraInBodyM, 3) as unknown as CameraImuVector3,
        provenance: "experimental-declared-prior-not-source-metadata", selectedAutomatically: false };
    }, "explicit-experimental-prior-not-source-derived-fallback");
    const components = [out.deviceToCameraRotation, out.cameraPositionRelativeToPrimaryGyroscopeM, out.cameraToBody, out.clockFamily,
      out.sensorPositionsInDeviceM.accelerometer, out.sensorPositionsInDeviceM.gyroscope, out.experimentalPrior];
    out.status = components.some(v => v.status === "failed") ? "failed" : components.some(v => v.status === "candidate") ? "candidate" : "unknown";
    out.reason = out.status === "failed" ? "invalid-binding-component" : "per-component-metadata-only-no-estimator-admission";
  } catch (error) {
    out.status = error instanceof Missing ? "unknown" : "failed";
    out.reason = error instanceof Error ? error.message : "invalid-binding-metadata";
  }
  return immutable(out);
}
