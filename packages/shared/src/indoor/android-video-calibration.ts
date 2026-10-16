/** Pure Camera2/CameraX geometry candidates. No timing, IMU, native or pose qualification. */
export type Matrix3 = [number, number, number, number, number, number, number, number, number];
type Rect = [number, number, number, number];
type Scope = { sessionEpoch: string; frameId: string; frameEpoch: string; opticalFrameId: string; opticalEpoch: string;
  sourceClock: { id: string; epoch: string; value: string; unit: "ns"; semantics: "api-image-timestamp" } };
export type CalibrationDecision = {
  status: "candidate" | "unknown" | "failed"; reason: string; raw: Record<string, unknown> | null;
  geometry: {
    model: "android-brown-conrady-off"; outputConvention: "integer-pixel-centers";
    width: number; height: number; undistortedProjection: Matrix3; inverseUndistortedProjection: Matrix3;
    distortion: [number, number, number, number, number];
    /** Positive-axis, zero-distortion, unrotated/unmirrored subset only. */
    pinhole: { fx: number; fy: number; cx: number; cy: number; skew: number } | null;
    unprojection: "zero-distortion-only";
  } | null;
  lensPoseInterpretation: string; cameraToImu: null; captureTimingQualification: null;
  nativeHardwareQualification: null; position: null; walkingHeading: null; estimatorAdmission: false;
};
const noAuthority = { cameraToImu: null, captureTimingQualification: null, nativeHardwareQualification: null,
  position: null, walkingHeading: null, estimatorAdmission: false } as const;
class Missing extends Error {}
class Invalid extends Error {}
function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw new Invalid("non-data-object");
  return value as Record<string, unknown>;
}
function get(value: unknown, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(object(value), key);
  if (!descriptor) throw new Missing(key);
  if (!("value" in descriptor)) throw new Invalid("accessor-metadata");
  if (descriptor.value === null || descriptor.value === undefined) throw new Missing(key);
  return descriptor.value;
}
function optional(value: unknown, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(object(value), key);
  if (!descriptor) return null;
  if (!("value" in descriptor)) throw new Invalid("accessor-metadata");
  return descriptor.value ?? null;
}
function scalar(value: unknown): string | number | boolean | null {
  if (value === null) return null;
  if (typeof value === "string") return text(value);
  if (typeof value === "number") return number(value);
  if (typeof value === "boolean") return value;
  throw new Invalid("non-scalar-mode");
}
function immutable<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const item of Object.values(value)) immutable(item);
    Object.freeze(value);
  }
  return value;
}
function text(value: unknown): string {
  if (typeof value !== "string" || value.length < 1 || value.length > 128) throw new Invalid("invalid-scope-string");
  return value;
}
function number(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Invalid("nonfinite-number");
  return value;
}
function integer(value: unknown): number {
  const result = number(value); if (!Number.isSafeInteger(result) || result < 0 || result > 65536) throw new Invalid("dimension-bound");
  return result;
}
function list(value: unknown, length: number): number[] {
  if (!Array.isArray(value) || value.length !== length) throw new Invalid("invalid-array-length");
  return Array.from({ length }, (_, index) => {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor || !("value" in descriptor)) throw new Invalid("non-data-array");
    return number(descriptor.value);
  });
}
function rect(value: unknown): Rect {
  const result = list(value, 4).map(integer) as Rect;
  if (result[2] <= result[0] || result[3] <= result[1]) throw new Invalid("empty-rectangle");
  return result;
}
function nanos(value: unknown): string {
  const result = text(value);
  if (!/^(0|[1-9][0-9]{0,18})$/.test(result) || (result.length === 19 && result > "9223372036854775807")) throw new Invalid("invalid-raw-ns");
  return result;
}
function scope(value: unknown): Scope {
  const clock = get(value, "sourceClock");
  if (get(clock, "unit") !== "ns" || get(clock, "semantics") !== "api-image-timestamp") throw new Missing("source-clock-contract");
  return { sessionEpoch: text(get(value, "sessionEpoch")), frameId: text(get(value, "frameId")), frameEpoch: text(get(value, "frameEpoch")),
    opticalFrameId: text(get(value, "opticalFrameId")), opticalEpoch: text(get(value, "opticalEpoch")), sourceClock: {
      id: text(get(clock, "id")), epoch: text(get(clock, "epoch")), value: nanos(get(clock, "value")), unit: "ns", semantics: "api-image-timestamp" } };
}
function multiply(a: Matrix3, b: Matrix3): Matrix3 {
  return Array.from({ length: 9 }, (_, index) => {
    const row = Math.floor(index / 3), col = index % 3;
    return number(a[row * 3] * b[col] + a[row * 3 + 1] * b[col + 3] + a[row * 3 + 2] * b[col + 6]);
  }) as Matrix3;
}
function inverseAffine(a: Matrix3): Matrix3 {
  const determinant = number(a[0] * a[4] - a[1] * a[3]);
  if (determinant === 0) throw new Invalid("singular-projection");
  return [a[4] / determinant, -a[1] / determinant, (a[1] * a[5] - a[4] * a[2]) / determinant,
    -a[3] / determinant, a[0] / determinant, (a[3] * a[2] - a[0] * a[5]) / determinant, 0, 0, 1].map(number) as Matrix3;
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const requireKnown = (condition: boolean, reason: string) => { if (!condition) throw new Missing(reason); };

/** `current` is supplied independently by the owning capture lifecycle, never by a browsed page. */
export function qualifyAndroidVideoCalibration(input: unknown, current: unknown): CalibrationDecision {
  let raw: Record<string, unknown> | null = null;
  let lensPoseInterpretation = "unknown-reference-no-camera-imu-transform";
  try {
    requireKnown(get(input, "protocol") === "walkthu-android-calibration-input/v1", "unsupported-input-contract");
    const expected = scope(current), observed = scope(get(input, "scope"));
    requireKnown(same(expected, observed), "not-current-owned-frame");
    const image = get(input, "image"), result = get(input, "result"), characteristics = get(input, "characteristics");
    requireKnown(same(scope(get(image, "scope")), observed) && same(scope(get(result, "scope")), observed), "frame-result-scope-conflict");
    requireKnown(nanos(get(result, "sensorTimestampNs")) === observed.sourceClock.value, "capture-result-source-time-conflict");
    const frameNumber = nanos(get(result, "frameNumber"));
    requireKnown(get(characteristics, "opticalFrameId") === observed.opticalFrameId &&
      get(characteristics, "opticalEpoch") === observed.opticalEpoch, "physical-optical-scope-unmatched");
    const active = rect(get(characteristics, "activeArray")), pre = rect(get(characteristics, "preCorrectionActiveArray"));
    const intrinsics = list(get(result, "intrinsics"), 5), distortion = list(get(result, "distortion"), 5) as [number, number, number, number, number];
    const [fx, fy, cx, cy, skew] = intrinsics;
    if (fx <= 0 || fy <= 0) throw new Invalid("nonpositive-focal-length");
    const width = integer(get(image, "width")), height = integer(get(image, "height"));
    const crop = rect(get(image, "cropRect"));
    if (width < 1 || height < 1 || crop[2] > width || crop[3] > height) throw new Invalid("crop-outside-source-buffer");
    const matrix = list(get(image, "sensorToBuffer"), 9) as Matrix3;
    const matrixOrigin = text(get(image, "sensorToBufferProvenance"));
    const rawPose = { reference: optional(characteristics, "lensPoseReference"), rotation: optional(result, "lensPoseRotation"),
      translation: optional(result, "lensPoseTranslation") };
    const poseReference = rawPose.reference;
    if (typeof poseReference === "string" && ["PRIMARY_CAMERA", "GYROSCOPE", "UNDEFINED", "AUTOMOTIVE"].includes(poseReference)) {
      lensPoseInterpretation = poseReference === "UNDEFINED" ? "undefined-reference-may-be-default-values" :
        poseReference === "GYROSCOPE" ? "primary-gyroscope-reference-candidate-no-actual-imu-binding" :
        poseReference === "PRIMARY_CAMERA" ? "primary-camera-origin-is-not-imu-origin" : "automotive-origin-is-not-handset-imu";
    }
    // Raw known fields are copied, never caller-owned nested objects or arbitrary extras.
    const poseRotation = rawPose.rotation === null ? null : list(rawPose.rotation, 4);
    const poseTranslation = rawPose.translation === null ? null : list(rawPose.translation, 3);
    raw = { scope: observed, frameNumber, sensorTimestampNs: observed.sourceClock.value,
      activeArray: active, preCorrectionActiveArray: pre, intrinsics, distortion, sourceDimensions: [width, height],
      sourceCropRect: crop, sensorToBuffer: matrix, sensorToBufferProvenance: matrixOrigin,
      lensPose: { reference: scalar(poseReference), rotation: poseRotation, translation: poseTranslation },
      distortionCorrectionMode: scalar(optional(result, "distortionCorrectionMode")), pixelMode: scalar(optional(result, "pixelMode")),
      zoomRatio: scalar(optional(result, "zoomRatio")), rotateAndCrop: scalar(optional(result, "rotateAndCrop")),
      videoStabilization: scalar(optional(result, "videoStabilization")), opticalStabilization: scalar(optional(result, "opticalStabilization")),
      extensionMode: scalar(optional(result, "extensionMode")), resultCropRegion: rect(get(result, "cropRegion")),
      sourceRotationAppliedToPixels: scalar(optional(image, "rotationAppliedToPixels")),
      sourceMirroringAppliedToPixels: scalar(optional(image, "mirroringAppliedToPixels")) };
    // Camera2 K is PRE_CORRECTION-local; CameraX matrix is ACTIVE. No undocumented warp/offset bridge.
    requireKnown(same(active, pre) && active[0] === 0 && active[1] === 0, "active-precorrection-coordinate-bridge-unknown");
    requireKnown(get(result, "distortionCorrectionMode") === "OFF", "processed-distortion-warp-unknown");
    requireKnown(get(result, "pixelMode") === "DEFAULT" && get(result, "zoomRatio") === 1 &&
      get(result, "rotateAndCrop") === "NONE" && get(result, "videoStabilization") === "OFF" &&
      get(result, "opticalStabilization") === "OFF" && get(result, "extensionMode") === "NONE", "unmodelled-camera-geometry-mode");
    requireKnown(same(rect(get(result, "cropRegion")), pre), "camera2-digital-crop-not-qualified");
    requireKnown(matrixOrigin === "concrete-camerax-1.5.1-image-analysis", "default-or-unverified-sensor-matrix");
    requireKnown(get(image, "rotationAppliedToPixels") === false && get(image, "mirroringAppliedToPixels") === false,
      "source-buffer-rotation-or-mirror-unknown");
    const upright = get(image, "rotationDegreesToUpright");
    requireKnown([0, 90, 180, 270].includes(upright as number), "upright-rotation-unknown");
    raw.rotationDegreesToUpright = upright;
    requireKnown(matrix[1] === 0 && matrix[3] === 0 && matrix[6] === 0 && matrix[7] === 0 && matrix[8] === 1 &&
      matrix[0] > 0 && matrix[4] > 0, "unsupported-sensor-buffer-affine");
    // CameraUseCaseAdapter uses centered uniform ScaleToFit.CENTER then inversion.
    // Eight binary32 unit-roundoffs for scale, separate cancellation bound for translation.
    // These bound metadata arithmetic consistency only; the supplied map is never snapped.
    const expectedScale = Math.max(width / active[2], height / active[3]);
    const expectedTx = (width - expectedScale * active[2]) / 2, expectedTy = (height - expectedScale * active[3]) / 2;
    const unitRoundoff = 2 ** -24;
    const scaleBound = 8 * unitRoundoff * Math.abs(expectedScale);
    const txBound = 16 * unitRoundoff * (width + Math.abs(expectedScale) * active[2]);
    const tyBound = 16 * unitRoundoff * (height + Math.abs(expectedScale) * active[3]);
    raw.derivedSensorMatrixConsistency = { expectedScale, expectedTx, expectedTy, scaleBound, txBound, tyBound,
      interpretation: "metadata-binary32-roundoff-only-not-optical-accuracy", suppliedMapPreserved: true };
    requireKnown(matrix[0] === matrix[4] && Math.abs(matrix[0]-expectedScale) <= scaleBound &&
      Math.abs(matrix[2]-expectedTx) <= txBound && Math.abs(matrix[5]-expectedTy) <= tyBound,
      "sensor-buffer-map-contradicts-concrete-source-geometry");
    const sampling = get(input, "sampling");
    raw.sampling = { kind: scalar(optional(sampling, "kind")), width: scalar(optional(sampling, "width")), height: scalar(optional(sampling, "height")),
      rotationAppliedDegrees: scalar(optional(sampling, "rotationAppliedDegrees")), horizontalMirrorApplied: scalar(optional(sampling, "horizontalMirrorApplied")) };
    requireKnown(get(sampling, "kind") === "floor-nearest-center", "unknown-sampling-kernel");
    const outputWidth = integer(get(sampling, "width")), outputHeight = integer(get(sampling, "height"));
    if (outputWidth < 1 || outputHeight < 1) throw new Invalid("empty-output");
    const qx = (crop[2] - crop[0]) / outputWidth, qy = (crop[3] - crop[1]) / outputHeight;
    // For noninteger ratios floor makes a nonuniform raster: no exact single transformed K.
    requireKnown(Number.isInteger(qx) && qx >= 1 && Number.isInteger(qy) && qy >= 1, "nonaffine-nearest-sampling-grid");
    const rotation = get(sampling, "rotationAppliedDegrees"), mirrored = get(sampling, "horizontalMirrorApplied");
    requireKnown([0, 90, 180, 270].includes(rotation as number) && typeof mirrored === "boolean", "output-orientation-operation-unknown");
    const rotations: Record<number, Matrix3> = { 0: [1,0,0,0,1,0,0,0,1], 90: [0,-1,outputHeight-1,1,0,0,0,0,1],
      180: [-1,0,outputWidth-1,0,-1,outputHeight-1,0,0,1], 270: [0,1,0,-1,0,outputWidth-1,0,0,1] };
    const rotatedWidth = rotation === 90 || rotation === 270 ? outputHeight : outputWidth;
    const rotatedHeight = rotation === 90 || rotation === 270 ? outputWidth : outputHeight;
    const mirror: Matrix3 = mirrored ? [-1,0,rotatedWidth-1,0,1,0,0,0,1] : [1,0,0,0,1,0,0,0,1];
    // Android K uses pixel-edge coordinates, but downstream output pixels have integer centers.
    // floor(q*(x+.5))+.5 = q*x+floor(q/2)+.5 for integer q, including even-factor half-pixel offset.
    const sourceFromOutput: Matrix3 = [qx,0,crop[0]+Math.floor(qx/2)+.5,0,qy,crop[1]+Math.floor(qy/2)+.5,0,0,1];
    const projection = multiply(mirror, multiply(rotations[rotation as number], multiply(inverseAffine(sourceFromOutput),
      multiply(matrix, [fx,skew,cx,0,fy,cy,0,0,1]))));
    const inverse = inverseAffine(projection);
    raw.sampling = { kind: "floor-nearest-center", width: outputWidth, height: outputHeight,
      rotationAppliedDegrees: rotation, horizontalMirrorApplied: mirrored, integerFactors: [qx,qy] };
    const pinhole = rotation === 0 && mirrored === false && distortion.every(value => value === 0) ?
      { fx: projection[0], fy: projection[4], cx: projection[2], cy: projection[5], skew: projection[1] } : null;
    return immutable<CalibrationDecision>({ status: "candidate", reason: "conditional-api-source-geometry-only", raw, geometry: {
      model: "android-brown-conrady-off", outputConvention: "integer-pixel-centers", width: rotatedWidth, height: rotatedHeight,
      undistortedProjection: projection, inverseUndistortedProjection: inverse, distortion, pinhole, unprojection: "zero-distortion-only" },
      lensPoseInterpretation, ...noAuthority });
  } catch (error) {
    return immutable<CalibrationDecision>({ status: error instanceof Missing ? "unknown" : "failed", reason: error instanceof Missing ? "missing-or-unsupported:" + error.message :
      error instanceof Invalid ? error.message : "unreadable-or-invalid-metadata", raw, geometry: null, lensPoseInterpretation, ...noAuthority });
  }
}

/** Forward camera-ray projection, including all five Android Brown-Conrady coefficients. */
export function projectCameraRay(decision: CalibrationDecision, ray: readonly number[]): [number, number] | null {
  if (decision.status !== "candidate" || decision.geometry === null || ray.length !== 3 || !ray.every(Number.isFinite) || ray[2] <= 0) return null;
  const x = ray[0] / ray[2], y = ray[1] / ray[2], r2 = x*x+y*y;
  const [k1,k2,k3,p1,p2] = decision.geometry.distortion;
  const radial = 1+k1*r2+k2*r2*r2+k3*r2*r2*r2;
  const xd = x*radial+2*p1*x*y+p2*(r2+2*x*x), yd = y*radial+p1*(r2+2*y*y)+2*p2*x*y;
  const m = decision.geometry.undistortedProjection;
  const output: [number,number] = [m[0]*xd+m[1]*yd+m[2],m[3]*xd+m[4]*yd+m[5]];
  return output.every(Number.isFinite) ? output : null;
}

/** No guessed iterative inverse for nonzero distortion; downstream must supply a qualified model. */
export function zeroDistortionCameraRay(decision: CalibrationDecision, pixel: readonly number[]): [number,number,number] | null {
  if (decision.status !== "candidate" || decision.geometry === null || pixel.length !== 2 || !pixel.every(Number.isFinite) ||
      !decision.geometry.distortion.every(value => value === 0)) return null;
  const m = decision.geometry.inverseUndistortedProjection;
  const result: [number,number,number] = [m[0]*pixel[0]+m[1]*pixel[1]+m[2],m[3]*pixel[0]+m[4]*pixel[1]+m[5],1];
  return result.every(Number.isFinite) ? result : null;
}
