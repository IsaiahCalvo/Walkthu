import { captureProcessingFeatureCap, type CaptureProcessingCapabilities } from "./capture-processing-cap";
import { createOwnedCameraMailbox, type OwnedCameraMailbox, type OwnedCameraSnapshot } from "./owned-camera-mailbox.mjs";
import { DEFAULT_NATIVE_CAPTURE_OUTPUT_PROFILE, NATIVE_CAPTURE_OUTPUT_PROFILES, isNativeCaptureOutputProfile, type NativeCaptureOutputProfile } from "../../../modules/walkthu-indoor-capture/capture-output-profile";
import { VisualFeatureTracker } from "../../../../../experiments/visual-features/tracker.js";
import { FeatureObservationAdapter, type FeatureObservationResult } from "../../../../../experiments/visual-features/feature-observations.js";
import { mapIndoorClockBracket, qualifyAndroidCaptureFrame, ownFactoryCameraBinding, type FactoryCameraBinding, type AndroidCaptureOwner, type AndroidCaptureQualification,
  type IndoorClockBracket, type IndoorClockBracketResult, type IndoorClockScope } from "@walkthrough/shared";

const PROTOCOL = "walkthu-android-capture-v1";
const MAX_NS = 9223372036854775807n;
const MAX_RELATIVE_NS = 3_600_000_000_000n;
const MIN_FRAME_PERIOD_NS = 100_000_000n;
type JsonMap = Record<string, unknown>;
const object = (value: unknown): value is JsonMap => value !== null && typeof value === "object" && !Array.isArray(value);
const id = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 256;
function ns(value: unknown): value is string {
  return typeof value === "string" && /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= MAX_NS;
}
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const integer = (value: unknown, min: number, max: number): value is number => finite(value) && Number.isInteger(value) && value >= min && value <= max;
const count = (value: number, add = 1) => Math.min(Number.MAX_SAFE_INTEGER, value + add);
let nextHostClockEpoch = 0;

/** Native diagnostics are reports, never measured cadence, processing ACKs or pose authority. */
export type NativeDiagnostic<T> = Readonly<{ state: "reported" | "unknown" | "failed"; value: T | null; reason: string }>;
export type NativeSensorAvailability = "requested" | "unavailable" | "failed";
export type NativeFrameDiagnostics = Readonly<{
  droppedForUnacknowledgedFrame: NativeDiagnostic<string>;
  droppedUnmatchedCaptureResults: NativeDiagnostic<string>;
  droppedBeforeCaptureResultWorker: NativeDiagnostic<string>;
  droppedBeforeMainDispatch: NativeDiagnostic<string>;
}>;
export type NativeImuDiagnostics = Readonly<{
  requestedPeriodUs: NativeDiagnostic<number>; observedCadence: NativeDiagnostic<null>;
  droppedSamples: NativeDiagnostic<string>; droppedBatchesForUnacknowledgedImu: NativeDiagnostic<string>;
  /** Optional reported implementation identity, never a loss/acquisition guarantee. */
  imuTransportPolicy?: NativeDiagnostic<"retain-pending-32/v1">;
  pendingImuCapacity?: NativeDiagnostic<32>;
}>;
export type NativeStatusDiagnostics = Readonly<{
  state: NativeDiagnostic<string>; reason: NativeDiagnostic<string>; receiptElapsedRealtimeNs: NativeDiagnostic<string>;
  requestedPeriodUs: NativeDiagnostic<number>; observedCadence: NativeDiagnostic<null>;
  sensors: Readonly<{ accelerometer: NativeDiagnostic<NativeSensorAvailability>; gyroscope: NativeDiagnostic<NativeSensorAvailability>;
    magnetic: NativeDiagnostic<NativeSensorAvailability>; pressure: NativeDiagnostic<NativeSensorAvailability> }>;
}>;
export type ScopedNativeDiagnostic<T> = Readonly<{
  generation: number; sessionEpoch: string | null; sourceToken: string | null;
  envelopeAccepted: boolean; details: T;
}>;
export type NativeCaptureDiagnostics = Readonly<{
  status: ScopedNativeDiagnostic<NativeStatusDiagnostics> | null;
  /** Last explicit sensor report in this native epoch; not inferred from later status omissions. */
  sensorReport: ScopedNativeDiagnostic<NativeStatusDiagnostics> | null;
  auxiliarySensorReport: ScopedNativeDiagnostic<NativeStatusDiagnostics> | null;
  frame: ScopedNativeDiagnostic<NativeFrameDiagnostics> | null;
  imu: ScopedNativeDiagnostic<NativeImuDiagnostics> | null;
  auxiliary: ScopedNativeDiagnostic<NativeAuxiliaryBatch> | null;
}>;
const emptyDiagnostics = (): NativeCaptureDiagnostics => Object.freeze({ status: null, sensorReport: null, auxiliarySensorReport: null, frame: null, imu: null, auxiliary: null });
const diagnostic = <T>(value: unknown, validate: (v: unknown) => v is T): NativeDiagnostic<T> =>
  Object.freeze(value === undefined || value === null ? { state: "unknown", value: null, reason: value === null ? "explicit-null" : "not-reported" } :
    validate(value) ? { state: "reported", value, reason: "native-reported" } : { state: "failed", value: null, reason: "invalid-native-field" });
const period = (value: unknown) => diagnostic(value, (v): v is number => integer(v, 0, 2147483647));
const unqualifiedCadence = (value: unknown): NativeDiagnostic<null> => Object.freeze({
  state: value === undefined || value === null ? "unknown" : "failed", value: null,
  reason: value === undefined ? "not-reported" : value === null ? "native-observed-cadence-unknown" : "unsupported-native-cadence-field",
});
function sensor(value: unknown): NativeDiagnostic<NativeSensorAvailability> {
  const parsed = diagnostic(value, (v): v is NativeSensorAvailability => v === "requested" || v === "unavailable" || v === "failed");
  return parsed.value === "failed" ? Object.freeze({ ...parsed, state: "failed", reason: "native-registration-failed" }) : parsed;
}
function frameDiagnostics(value: JsonMap): NativeFrameDiagnostics {
  return Object.freeze({ droppedForUnacknowledgedFrame: diagnostic(value.droppedForUnacknowledgedFrame, ns),
    droppedUnmatchedCaptureResults: diagnostic(value.droppedUnmatchedCaptureResults, ns),
    droppedBeforeCaptureResultWorker: diagnostic(value.droppedBeforeCaptureResultWorker, ns),
    droppedBeforeMainDispatch: diagnostic(value.droppedBeforeMainDispatch, ns) });
}
function imuDiagnostics(value: JsonMap): NativeImuDiagnostics {
  return Object.freeze({ requestedPeriodUs: period(value.requestedPeriodUs), observedCadence: unqualifiedCadence(value.observedCadence),
    droppedSamples: diagnostic(value.droppedSamples, ns), droppedBatchesForUnacknowledgedImu: diagnostic(value.droppedBatchesForUnacknowledgedImu, ns),
    imuTransportPolicy: diagnostic(value.imuTransportPolicy, (v): v is "retain-pending-32/v1" => v === "retain-pending-32/v1"),
    pendingImuCapacity: diagnostic(value.pendingImuCapacity, (v): v is 32 => v === 32) });
}
function statusDiagnostics(value: JsonMap): NativeStatusDiagnostics {
  const sensors = value.sensors;
  const invalidSensors = sensors !== undefined && sensors !== null && !object(sensors);
  const failedSensor: NativeDiagnostic<NativeSensorAvailability> = Object.freeze({ state: "failed", value: null, reason: "invalid-native-sensors-map" });
  return Object.freeze({ state: diagnostic(value.state, id), reason: diagnostic(value.reason, id), receiptElapsedRealtimeNs: diagnostic(value.receiptElapsedRealtimeNs, ns),
    requestedPeriodUs: period(value.requestedPeriodUs), observedCadence: unqualifiedCadence(value.observedCadence), sensors: Object.freeze({
      accelerometer: invalidSensors ? failedSensor : sensor(object(sensors) ? sensors.accelerometer : undefined),
      gyroscope: invalidSensors ? failedSensor : sensor(object(sensors) ? sensors.gyroscope : undefined),
      magnetic: invalidSensors ? failedSensor : sensor(object(sensors) ? sensors["magnetic-field"] : undefined),
      pressure: invalidSensors ? failedSensor : sensor(object(sensors) ? sensors.pressure : undefined) }) });
}
const scopedDiagnostic = <T>(generation: number, sessionEpoch: string | null, sourceToken: string | null, envelopeAccepted: boolean, details: T): ScopedNativeDiagnostic<T> =>
  Object.freeze({ generation, sessionEpoch, sourceToken, envelopeAccepted, details });

type RawClock = Readonly<{ id: string; epoch: string; value: string; unit: "ns"; semantics: string; timestampSource: "unknown" | "api-reported-realtime" | null }>;
type RawCaptureResult = Readonly<{ sensorTimestampNs: string | null; exposureDurationNs: string | null; rollingShutterSkewNs: string | null;
  androidLensIntrinsicCalibration: readonly number[] | null; androidLensDistortion: readonly number[] | null; cropRegion: readonly number[] | null;
  interpretation: "raw-android-camera2-fields-not-transformed-video-calibration" }>;
const nativeToken = (value: string, epoch: string, stream: "frame-transport" | "imu" | "auxiliary") => {
  const prefix = `${epoch}:${stream}:callback-`;
  return value.startsWith(prefix) && /^[1-9][0-9]{0,18}$/.test(value.slice(prefix.length)) && BigInt(value.slice(prefix.length)) <= MAX_NS;
};
export type NativeCaptureFrame = Readonly<{
  token: string; sessionEpoch: string; frameId: string; frameEpoch: string;
  sourceClock: RawClock; receiptClock: RawClock;
  outputProfile: NativeCaptureOutputProfile;
  outputWidth: number; outputHeight: number; outputRowStride: number;
  rotationDegreesToUpright: number; pixelsBase64: string | null;
  sourceDimensions: readonly [number, number]; cropRect: readonly [number, number, number, number];
  sourceRowStride: number; sourcePixelStride: number; pixelTransform: string;
  captureResult: RawCaptureResult | null; captureResultFrameNumber: string | null;
  /** Optional original producer ordinal, validated before forming the factory component expectation. */
  observationOrdinal?: number | null;
  nativeDiagnostics: NativeFrameDiagnostics;
  metadataQualification: AndroidCaptureQualification | null;
  nativeClockRead: NativeClockReadDiagnostic | null;
}>;
export type NativeImuSample = Readonly<{
  kind: "accelerometer" | "gyroscope"; timestampNs: string; receiptElapsedRealtimeNs: string;
  values: readonly [number, number, number]; unit: "m/s2" | "rad/s";
  gravityIncluded: true | null; accuracyRaw: number; coordinateFrame: "android-sensor-device";
  registrationId: NativeDiagnostic<string>; registrationEpoch: NativeDiagnostic<string>; observationOrdinal: NativeDiagnostic<number>;
}>;
export type NativeImuBatch = Readonly<{ token: string; sessionEpoch: string; samples: readonly NativeImuSample[]; nativeDiagnostics: NativeImuDiagnostics }>;
export type NativeAuxiliarySample = Readonly<{
  kind: "magnetic-field" | "pressure"; typeRaw: 2 | 6; registrationId: string; registrationEpoch: string;
  observationOrdinal: number; timestampNs: string; receiptElapsedRealtimeNs: string;
  values: readonly number[]; unit: "uT" | "hPa"; accuracyRaw: number;
  coordinateFrame: "android-sensor-device" | "scalar-pressure";
  requestedPeriodUs: NativeDiagnostic<number>; observedCadence: NativeDiagnostic<null>;
}>;
export type NativeAuxiliaryBatch = Readonly<{
  token: string; sessionEpoch: string; samples: readonly NativeAuxiliarySample[];
  droppedSamples: NativeDiagnostic<string>; droppedBatchesForUnacknowledgedAuxiliary: NativeDiagnostic<string>;
  metricPose: null; walkingHeadingRad: null; floorChange: null;
}>;
export type NativeClockReadDiagnostic = Readonly<{
  state: "pending" | "unknown" | "failed"; reason: string; generation: number; sessionEpoch: string;
  hostBeforeMs: number | null; hostAfterMs: number | null;
  response: Readonly<{ status: "available" | "unavailable" | "failed"; reason: string;
    sessionEpoch: string | null; clockId: "android-elapsed-realtime"; valueNs: string | null; unit: "ns"; semantics: "native-read" }> | null;
  bracket: IndoorClockBracket | null; mapping: IndoorClockBracketResult | null;
  physicalAcquisitionErrorMs: null;
}>;
export type FrameProcessing = Readonly<{ state: "unknown" | "seeded" | "observed"; featureCount: number; reason: string }>;
/** Local software processing only. No return value authorizes an estimator/world pose. */
export type IndoorCaptureProcessor = {
  readonly processingCapabilities?: CaptureProcessingCapabilities;
  processFrame(frame: NativeCaptureFrame): FrameProcessing | Promise<FrameProcessing>;
  processImu?(batch: NativeImuBatch): void | Promise<void>;
  processAuxiliary?(batch: NativeAuxiliaryBatch): void | Promise<void>;
  /** Optional source-owned full current model check; null means startup is still unadmitted. */
  readonly cameraOwnership?: Readonly<{ protocol: "walkthu-owned-latest-camera/v1";
    admitFrame(frame: NativeCaptureFrame): string | null; dispose(): void | Promise<void> }>;
  reset(): void;
};
export type CaptureTransport = { acknowledgeFrame(token: string): Promise<boolean>; acknowledgeImu(token: string): Promise<boolean>;
  acknowledgeAuxiliary?(token: string): Promise<boolean>; readElapsedRealtimeClock?(): Promise<unknown> };
export type IndoorCaptureSnapshot = Readonly<{
  phase: "idle" | "permission" | "starting" | "capturing" | "unsupported" | "denied" | "failed";
  reason: string; generation: number; active: boolean; pixelsEnabled: boolean;
  framesReceived: number; framesProcessed: number; framesSkipped: number;
  imuBatchesReceived: number; imuSamplesReceived: number; imuBatchesProcessed: number;
  auxiliaryBatchesReceived: number; auxiliarySamplesReceived: number; auxiliaryBatchesProcessed: number;
  transportAcks: number; transportAckFailures: number;
  frameAckSuccesses: number; imuAckSuccesses: number; auxiliaryAckSuccesses: number;
  featureState: FrameProcessing["state"]; featureCount: number; nativeDiagnostics: NativeCaptureDiagnostics;
  nativeClockRead: NativeClockReadDiagnostic | null; frameMetadata: AndroidCaptureQualification | null;
  /** Implementation/history report only. Neither value is an actual native CLOSED acknowledgement. */
  cameraHandoffHistory: NativeDiagnostic<"native-participant" | "unbrokered-history-recorded">;
  backendConsumedWatermark: null; cameraCalibration: null; cameraImuExtrinsics: null;
  metricPose: null; walkingHeadingRad: null;
  /** Present only for the explicit owned-latest option; these are publication/callback counters, not backend consumption. */
  frameMailbox?: OwnedCameraSnapshot;
}>;
function clock(value: unknown, epoch: string): RawClock | null {
  if (!object(value) || !id(value.id) || value.epoch !== epoch || !ns(value.value) || value.unit !== "ns" || !id(value.semantics)) return null;
  if (value.timestampSource !== undefined && value.timestampSource !== "unknown" && value.timestampSource !== "api-reported-realtime") return null;
  return Object.freeze({ id: value.id, epoch, value: value.value, unit: "ns", semantics: value.semantics, timestampSource: value.timestampSource as RawClock["timestampSource"] ?? null });
}
function frame(value: unknown, expectedProfile: NativeCaptureOutputProfile): NativeCaptureFrame | null {
  if (!object(value) || value.protocol !== PROTOCOL || value.kind !== "camera-frame-candidate" || !id(value.token) || !id(value.sessionEpoch) || !id(value.frameId) || !ns(value.frameEpoch) || !nativeToken(value.token, value.sessionEpoch, "frame-transport")) return null;
  const sourceClock = clock(value.sourceClock, value.sessionEpoch), receiptClock = clock(value.receiptClock, value.sessionEpoch);
  // Legacy native builds omitted this field and can supply only the original diagnostic budget.
  const profileField = Object.getOwnPropertyDescriptor(value, "outputProfile");
  if (profileField && !("value" in profileField)) return null;
  const outputProfile = profileField ? profileField.value : DEFAULT_NATIVE_CAPTURE_OUTPUT_PROFILE;
  if (!isNativeCaptureOutputProfile(outputProfile) || outputProfile !== expectedProfile) return null;
  const limits = NATIVE_CAPTURE_OUTPUT_PROFILES[outputProfile];
  const width = value.outputWidth, height = value.outputHeight;
  if (!sourceClock || !receiptClock || sourceClock.id !== "android-camera-imageinfo" || receiptClock.id !== "android-elapsed-realtime" || sourceClock.semantics !== "api-image-timestamp" || receiptClock.semantics !== "receipt-only" ||
    !integer(width, 1, limits.maxWidth) || !integer(height, 1, limits.maxHeight) || value.outputRowStride !== width || value.format !== "gray8" ||
    value.rotationAppliedToPixels !== false || ![0, 90, 180, 270].includes(value.rotationDegreesToUpright as number) ||
    !Array.isArray(value.sourceDimensions) || value.sourceDimensions.length !== 2 || !value.sourceDimensions.every(x => integer(x, 1, 8192)) ||
    !Array.isArray(value.cropRect) || value.cropRect.length !== 4 || !value.cropRect.every(x => integer(x, 0, 8192)) ||
    !integer(value.sourceRowStride, 1, 1048576) || !integer(value.sourcePixelStride, 1, 16)) return null;
  const [left, top, right, bottom] = value.cropRect as number[], [sourceWidth, sourceHeight] = value.sourceDimensions as number[];
  if (left >= right || top >= bottom || right > sourceWidth || bottom > sourceHeight) return null;
  if (profileField) {
    const cropWidth = right - left, cropHeight = bottom - top;
    const scale = Math.min(1, limits.maxWidth / cropWidth, limits.maxHeight / cropHeight);
    if (width !== Math.max(1, Math.floor(cropWidth * scale)) || height !== Math.max(1, Math.floor(cropHeight * scale))) return null;
  }
  if (value.pixelsBase64 !== null && (typeof value.pixelsBase64 !== "string" || value.pixelsBase64.length > limits.maxBase64Characters || value.pixelsBase64.length !== 4 * Math.ceil(width * height / 3))) return null;
  if (typeof value.pixelTransform !== "string" || value.pixelTransform.length > 512 || value.nativeFrameId !== null || value.mappingErrorNs !== null ||
    value.intrinsics !== null || value.extrinsics !== null || value.acquisitionQualification !== "unknown" || value.backendCalibrationEligible !== false || value.mirroring !== "unknown") return null;
  let captureResult: RawCaptureResult | null = null;
  if (value.captureResultMatched === true) {
    const raw = value.captureResult;
    if (!object(raw) || raw.sensorTimestampNs !== sourceClock.value || raw.interpretation !== "raw-android-camera2-fields-not-transformed-video-calibration" || !ns(value.captureResultFrameNumber)) return null;
    for (const key of ["exposureDurationNs", "rollingShutterSkewNs"] as const) if (raw[key] !== null && !ns(raw[key])) return null;
    for (const key of ["androidLensIntrinsicCalibration", "androidLensDistortion", "cropRegion"] as const) {
      const values = raw[key]; if (values !== null && (!Array.isArray(values) || values.length !== (key === "cropRegion" ? 4 : 5) || !values.every(finite))) return null;
    }
    captureResult = Object.freeze({ sensorTimestampNs: sourceClock.value, exposureDurationNs: raw.exposureDurationNs as string | null,
      rollingShutterSkewNs: raw.rollingShutterSkewNs as string | null,
      androidLensIntrinsicCalibration: raw.androidLensIntrinsicCalibration === null ? null : Object.freeze([...(raw.androidLensIntrinsicCalibration as number[])]),
      androidLensDistortion: raw.androidLensDistortion === null ? null : Object.freeze([...(raw.androidLensDistortion as number[])]),
      cropRegion: raw.cropRegion === null ? null : Object.freeze([...(raw.cropRegion as number[])]), interpretation: "raw-android-camera2-fields-not-transformed-video-calibration" });
  } else if (value.captureResultMatched !== false || value.captureResult !== null || value.captureResultFrameNumber !== null) return null;
  return Object.freeze({ token: value.token, sessionEpoch: value.sessionEpoch, frameId: value.frameId, frameEpoch: value.frameEpoch,
    sourceClock, receiptClock, outputProfile, outputWidth: width, outputHeight: height, outputRowStride: width,
    rotationDegreesToUpright: value.rotationDegreesToUpright as number, pixelsBase64: value.pixelsBase64,
    sourceDimensions: Object.freeze([sourceWidth, sourceHeight]) as readonly [number, number],
    cropRect: Object.freeze([left, top, right, bottom]) as readonly [number, number, number, number], sourceRowStride: value.sourceRowStride, sourcePixelStride: value.sourcePixelStride,
    pixelTransform: value.pixelTransform, captureResult, captureResultFrameNumber: value.captureResultFrameNumber as string | null,
    observationOrdinal: integer(value.observationOrdinal, 1, Number.MAX_SAFE_INTEGER) ? value.observationOrdinal as number : null,
    nativeDiagnostics: frameDiagnostics(value), metadataQualification: null, nativeClockRead: null });
}
function imu(value: unknown): NativeImuBatch | null {
  if (!object(value) || value.protocol !== PROTOCOL || value.kind !== "imu-candidates" || !id(value.token) || !id(value.sessionEpoch) ||
    !nativeToken(value.token, value.sessionEpoch, "imu") || value.sourceClockId !== "android-elapsed-realtime" || value.sourceClockUnit !== "ns" || !Array.isArray(value.samples) || value.samples.length < 1 || value.samples.length > 32) return null;
  const samples: NativeImuSample[] = [];
  for (const raw of value.samples) {
    if (!object(raw) || !["accelerometer", "gyroscope"].includes(raw.kind as string) || !ns(raw.timestampNs) || !ns(raw.receiptElapsedRealtimeNs) ||
      !Array.isArray(raw.values) || raw.values.length !== 3 || !raw.values.every(finite) || !integer(raw.accuracyRaw, -1, 3) ||
      raw.coordinateFrame !== "android-sensor-device" || raw.axisTransform !== null ||
      (raw.kind === "accelerometer" ? raw.unit !== "m/s2" || raw.gravityIncluded !== true : raw.unit !== "rad/s" || raw.gravityIncluded !== null)) return null;
    samples.push(Object.freeze({ kind: raw.kind as NativeImuSample["kind"], timestampNs: raw.timestampNs, receiptElapsedRealtimeNs: raw.receiptElapsedRealtimeNs,
      values: Object.freeze([...raw.values]) as readonly [number, number, number], unit: raw.unit as NativeImuSample["unit"], gravityIncluded: raw.gravityIncluded as true | null,
      accuracyRaw: raw.accuracyRaw, coordinateFrame: "android-sensor-device",
      registrationId: diagnostic(raw.registrationId, id), registrationEpoch: diagnostic(raw.registrationEpoch, id),
      observationOrdinal: diagnostic(raw.observationOrdinal, (v): v is number => integer(v, 1, Number.MAX_SAFE_INTEGER)) }));
  }
  return Object.freeze({ token: value.token, sessionEpoch: value.sessionEpoch, samples: Object.freeze(samples), nativeDiagnostics: imuDiagnostics(value) });
}

function auxiliary(value: unknown): NativeAuxiliaryBatch | null {
  if (!object(value) || value.protocol !== PROTOCOL || value.kind !== "auxiliary-candidates" || !id(value.sessionEpoch) || !id(value.token) ||
    !nativeToken(value.token, value.sessionEpoch, "auxiliary") || value.sourceClockId !== "android-elapsed-realtime" || value.sourceClockUnit !== "ns" ||
    !Array.isArray(value.samples) || value.samples.length < 1 || value.samples.length > 32 || value.metricPose !== null ||
    value.walkingHeadingRad !== null || value.floorChange !== null || value.acquisitionQualification !== "unknown") return null;
  const samples: NativeAuxiliarySample[] = [];
  for (const raw of value.samples) {
    if (!object(raw) || (raw.kind !== "magnetic-field" && raw.kind !== "pressure") ||
      raw.registrationId !== `${value.sessionEpoch}:registered-${raw.kind}` || raw.registrationEpoch !== `${value.sessionEpoch}:sensor-registrations` ||
      !integer(raw.observationOrdinal, 1, Number.MAX_SAFE_INTEGER) || !ns(raw.timestampNs) || !ns(raw.receiptElapsedRealtimeNs) ||
      BigInt(raw.timestampNs) > BigInt(raw.receiptElapsedRealtimeNs) || !Array.isArray(raw.values) ||
      raw.values.length !== (raw.kind === "pressure" ? 1 : 3) || !raw.values.every(finite) || !integer(raw.accuracyRaw, -1, 3) || raw.axisTransform !== null ||
      (raw.kind === "pressure" ? raw.typeRaw !== 6 || raw.unit !== "hPa" || raw.coordinateFrame !== "scalar-pressure" :
        raw.typeRaw !== 2 || raw.unit !== "uT" || raw.coordinateFrame !== "android-sensor-device")) return null;
    samples.push(Object.freeze({ kind: raw.kind, typeRaw: raw.typeRaw as 2 | 6, registrationId: raw.registrationId as string, registrationEpoch: raw.registrationEpoch as string,
      observationOrdinal: raw.observationOrdinal, timestampNs: raw.timestampNs, receiptElapsedRealtimeNs: raw.receiptElapsedRealtimeNs,
      values: Object.freeze([...raw.values]), unit: raw.unit as "uT" | "hPa", accuracyRaw: raw.accuracyRaw, coordinateFrame: raw.coordinateFrame as "android-sensor-device" | "scalar-pressure",
      requestedPeriodUs: period(raw.requestedPeriodUs), observedCadence: unqualifiedCadence(raw.observedCadence) }));
  }
  return Object.freeze({ token: value.token, sessionEpoch: value.sessionEpoch, samples: Object.freeze(samples),
    droppedSamples: diagnostic(value.droppedSamples, ns), droppedBatchesForUnacknowledgedAuxiliary: diagnostic(value.droppedBatchesForUnacknowledgedAuxiliary, ns),
    metricPose: null, walkingHeadingRad: null, floorChange: null });
}

/** One packet per stream in flight; no event queue, journal, upload or retained pixel snapshots. */
export class IndoorCaptureController {
  private readonly outputProfile: NativeCaptureOutputProfile;
  private readonly featureLimit: 80 | 512;
  private mounted = false;
  private appActive = true;
  private nativeEpoch: string | null = null;
  private factoryCameraBinding: FactoryCameraBinding | null = null;
  private factoryCameraBindingFailed = false;
  private factoryObservationOrdinal: number | null = null;
  private transport: CaptureTransport | null = null;
  private pendingStart: { generation: number; cancel(): void } | null = null;
  private frameBusy: { ticket: number } | null = null;
  private frameMailbox: { value: OwnedCameraMailbox; owner: object; profileKey: string } | null = null;
  private stopping = false;
  private imuBusy: { ticket: number } | null = null;
  private auxiliaryBusy: { ticket: number } | null = null;
  private clockBusy: { ticket: number; handle: CaptureTransport } | null = null;
  private lastClockRequestMs: number | null = null;
  private lastNativeReadNs: bigint | null = null;
  private nativeReadScopeFailed = false;
  private readonly clockOrigin = performance.now();
  private readonly hostClockEpoch: string;
  private auxiliaryNs: Partial<Record<NativeAuxiliarySample["kind"], bigint>> = {};
  private auxiliaryReceiptNs: Partial<Record<NativeAuxiliarySample["kind"], bigint>> = {};
  private auxiliaryOrdinal: number | null = null;
  private frameNs: bigint | null = null;
  private frameReceiptNs: bigint | null = null;
  private processedReceiptNs: bigint | null = null;
  private imuNs: Partial<Record<NativeImuSample["kind"], bigint>> = {};
  private state: IndoorCaptureSnapshot = { phase: "idle", reason: "not-started", generation: 0, active: false, pixelsEnabled: false,
    framesReceived: 0, framesProcessed: 0, framesSkipped: 0, imuBatchesReceived: 0, imuSamplesReceived: 0, imuBatchesProcessed: 0,
    transportAcks: 0, transportAckFailures: 0, featureState: "unknown", featureCount: 0, nativeDiagnostics: emptyDiagnostics(),
    frameAckSuccesses: 0, imuAckSuccesses: 0, auxiliaryAckSuccesses: 0,
    auxiliaryBatchesReceived: 0, auxiliarySamplesReceived: 0, auxiliaryBatchesProcessed: 0, nativeClockRead: null, frameMetadata: null,
    cameraHandoffHistory: Object.freeze({ state: "unknown", value: null, reason: "camera-not-started" }),
    backendConsumedWatermark: null, cameraCalibration: null, cameraImuExtrinsics: null, metricPose: null, walkingHeadingRad: null };
  constructor(private readonly options: { available: boolean | (() => boolean); requestPermission(): Promise<{ granted: boolean }>; processor?: IndoorCaptureProcessor;
    onChange?(snapshot: IndoorCaptureSnapshot): void; nowSessionMs?(): number; outputProfile?: NativeCaptureOutputProfile;
    frameScheduling?: "completion-ack" | "owned-latest";
    /** Optional synchronous owned-frame journal; not native/backend or disk-durability evidence. */
    onOwnedCameraFrame?(frame: NativeCaptureFrame, sequence: number): void;
    /** Synchronous native history/capability admission immediately before mounting the view. */
    beforeNativeCameraMount?(): "native-participant" | "unbrokered-history-recorded" | "unavailable" }) {
    this.featureLimit = captureProcessingFeatureCap(options.processor?.processingCapabilities);
    this.outputProfile = options.outputProfile ?? DEFAULT_NATIVE_CAPTURE_OUTPUT_PROFILE;
    if (!isNativeCaptureOutputProfile(this.outputProfile)) throw new RangeError("Capture output profile invalid");
    if (options.frameScheduling !== undefined && !["completion-ack", "owned-latest"].includes(options.frameScheduling)) throw new RangeError("Camera scheduling invalid");
    if (options.frameScheduling === "owned-latest" && options.processor?.cameraOwnership?.protocol !== "walkthu-owned-latest-camera/v1") throw new RangeError("Owned camera admission unavailable");
    if (nextHostClockEpoch === Number.MAX_SAFE_INTEGER) throw new RangeError("Host clock epoch exhausted");
    this.hostClockEpoch = `capture-controller-host:${++nextHostClockEpoch}`;
  }
  snapshot(): IndoorCaptureSnapshot { return { ...this.state, ...(this.frameMailbox ? { frameMailbox: this.frameMailbox.value.snapshot() } : {}) }; }
  private readonly snapshotObservers = new Set<(snapshot: IndoorCaptureSnapshot) => void>();
  /** Effect-installed journal observers run synchronously before presentation.
   * Identity cleanup removes only this registration, including under StrictMode.
   * No subscription or construction itself starts capture or replays ownership. */
  observeSnapshots(observer: (snapshot: IndoorCaptureSnapshot) => void): () => void {
    const registration = (snapshot: IndoorCaptureSnapshot) => observer(snapshot);
    this.snapshotObservers.add(registration);
    return () => { this.snapshotObservers.delete(registration); };
  }
  private update(patch: Partial<IndoorCaptureSnapshot>) {
    this.state = { ...this.state, ...patch };
    const snapshot = this.snapshot();
    for (const observer of this.snapshotObservers) {
      try { observer(snapshot); } catch { /* Optional journal cannot change capture/ACK ownership. */ }
    }
    if (this.mounted) this.options.onChange?.(snapshot);
  }
  private owns(ticket: number) { return this.mounted && this.appActive && this.state.active && this.state.generation === ticket; }
  private invalidateFactoryBinding() {
    this.factoryCameraBindingFailed = true;
    const prior = this.state.frameMetadata;
    if (prior?.factoryRotation) this.update({ frameMetadata: Object.freeze({ ...prior, factoryRotation: Object.freeze({ ...prior.factoryRotation,
      status: "failed", reason: "factory-camera-binding-retired", rotation: null }) }) });
  }
  setMounted(value: boolean) { this.mounted = value; if (!value) this.stop("unmounted"); }
  setAppActive(value: boolean) { this.appActive = value; if (!value) this.stop("app-backgrounded"); }
  setTransport(ticket: number, value: CaptureTransport | null) {
    if (ticket === this.state.generation) {
      if (this.frameMailbox && this.transport !== value) { this.stop("owned-camera-transport-replaced"); this.update({ phase: "failed" }); return; }
      if (this.transport !== value) {
        if (this.factoryCameraBinding) this.invalidateFactoryBinding();
        this.lastClockRequestMs = null; this.lastNativeReadNs = null; this.nativeReadScopeFailed = false; this.update({ nativeClockRead: null });
      }
      this.transport = value; if (value && this.nativeEpoch) void this.readNativeClock(ticket);
    }
  }
  private hostNow() { return this.options.nowSessionMs?.() ?? performance.now() - this.clockOrigin; }
  /** One actual native call at a time, at most once per second of this host clock. No first-callback offset. */
  async readNativeClock(ticket: number): Promise<void> {
    const handle = this.transport, epoch = this.nativeEpoch;
    if (!this.owns(ticket) || !handle || !epoch) return;
    if (this.nativeReadScopeFailed) return;
    const diagnostic = (state: NativeClockReadDiagnostic["state"], reason: string, extra: Partial<NativeClockReadDiagnostic> = {}): NativeClockReadDiagnostic =>
      Object.freeze({ state, reason, generation: ticket, sessionEpoch: epoch, hostBeforeMs: null, hostAfterMs: null,
        response: null, bracket: null, mapping: null, physicalAcquisitionErrorMs: null, ...extra });
    if (this.clockBusy) {
      if (this.clockBusy.ticket !== ticket || this.clockBusy.handle !== handle) this.update({ nativeClockRead: diagnostic("unknown", "prior-native-read-still-pending") });
      return;
    }
    if (!handle.readElapsedRealtimeClock) { this.update({ nativeClockRead: diagnostic("unknown", "native-clock-method-unavailable") }); return; }
    const before = this.hostNow();
    if (!finite(before) || before < 0 || before > 86400000) { this.update({ nativeClockRead: diagnostic("failed", "host-clock-invalid") }); return; }
    if (this.lastClockRequestMs !== null && before >= this.lastClockRequestMs && before - this.lastClockRequestMs < 1000) return;
    if (this.lastClockRequestMs !== null && before < this.lastClockRequestMs) { this.update({ nativeClockRead: diagnostic("failed", "host-clock-rollback") }); return; }
    this.lastClockRequestMs = before;
    const flight = { ticket, handle }; this.clockBusy = flight;
    const owns = () => this.owns(ticket) && this.transport === handle && this.nativeEpoch === epoch;
    try {
      // Keep the send/read/response bracket at the actual call boundary, not at an earlier frame.
      const request = handle.readElapsedRealtimeClock();
      this.update({ nativeClockRead: diagnostic("pending", "native-read-pending", { hostBeforeMs: before }) });
      const response = await request;
      const after = this.hostNow();
      if (!owns()) return;
      if (!finite(after) || after < before || after > 86400000) {
        this.update({ nativeClockRead: diagnostic("failed", "host-clock-invalid-after-read", { hostBeforeMs: before, hostAfterMs: finite(after) ? after : null }) }); return;
      }
      if (!object(response) || !["available", "unavailable", "failed"].includes(response.status as string) || !id(response.reason) ||
        response.clockId !== "android-elapsed-realtime" || response.unit !== "ns" || response.semantics !== "native-read" ||
        (response.status === "available" ? response.sessionEpoch !== epoch || !ns(response.valueNs) : response.sessionEpoch !== null || response.valueNs !== null)) {
        this.update({ nativeClockRead: diagnostic("failed", "invalid-native-clock-response", { hostBeforeMs: before, hostAfterMs: after }) }); return;
      }
      const raw = Object.freeze({ status: response.status as "available" | "unavailable" | "failed", reason: response.reason,
        sessionEpoch: response.sessionEpoch as string | null, clockId: "android-elapsed-realtime" as const,
        valueNs: response.valueNs as string | null, unit: "ns" as const, semantics: "native-read" as const });
      if (raw.status !== "available") {
        this.update({ nativeClockRead: diagnostic(raw.status === "failed" ? "failed" : "unknown", raw.reason,
          { hostBeforeMs: before, hostAfterMs: after, response: raw }) }); return;
      }
      const nativeNs = BigInt(raw.valueNs!);
      if (this.lastNativeReadNs !== null && nativeNs < this.lastNativeReadNs) {
        // Native clock reads are nondecreasing, independently of unbounded source↔host rate.
        // Retire this scope until a fresh generation/epoch/transport; never reuse the old bracket.
        this.nativeReadScopeFailed = true;
        this.update({ nativeClockRead: diagnostic("failed", "native-clock-read-rollback",
          { hostBeforeMs: before, hostAfterMs: after, response: raw }) }); return;
      }
      // Equality is retained: API/read resolution is unknown and no observed cadence is inferred.
      this.lastNativeReadNs = nativeNs;
      const scope: IndoorClockScope = Object.freeze({ sessionId: `${this.hostClockEpoch}:generation:${ticket}`, sourceClockId: raw.clockId,
        sourceEpoch: epoch, hostClockId: "js-performance-session", hostEpoch: `${this.hostClockEpoch}:generation:${ticket}` });
      const bracket: IndoorClockBracket = Object.freeze({ scope, sourceNanoseconds: raw.valueNs!, hostBeforeMs: before, hostAfterMs: after, rate: null });
      const mapping = mapIndoorClockBracket(raw.valueNs!, bracket, scope, after);
      this.update({ nativeClockRead: diagnostic(mapping.state === "failed" ? "failed" : "unknown", mapping.reason,
        { hostBeforeMs: before, hostAfterMs: after, response: raw, bracket, mapping }) });
    } catch { if (owns()) this.update({ nativeClockRead: diagnostic("failed", "native-clock-call-failed", { hostBeforeMs: before }) }); }
    finally { if (this.clockBusy === flight) this.clockBusy = null; }
  }
  start(): Promise<boolean> {
    if (!this.mounted || !this.appActive || this.pendingStart || this.state.active) return Promise.resolve(false);
    if (!(typeof this.options.available === "function" ? this.options.available() : this.options.available)) { this.update({ phase: "unsupported", reason: "native-build-unavailable", nativeDiagnostics: emptyDiagnostics() }); return Promise.resolve(false); }
    if (this.state.generation === Number.MAX_SAFE_INTEGER) { this.update({ phase: "failed", reason: "generation-overflow", nativeDiagnostics: emptyDiagnostics() }); return Promise.resolve(false); }
    const ticket = this.state.generation + 1;
    this.update({ generation: ticket, phase: "permission", reason: "camera-permission-pending", nativeDiagnostics: emptyDiagnostics(), nativeClockRead: null, frameMetadata: null });
    let cancel!: () => void;
    const canceled = new Promise<false>(resolve => { cancel = () => resolve(false); });
    this.pendingStart = { generation: ticket, cancel };
    // Invoked directly in the button call stack; no effect/automatic permission prompt.
    let request: Promise<{ granted: boolean }>;
    try { request = this.options.requestPermission(); } catch { request = Promise.reject(new Error("permission-unavailable")); }
    const attempt = Promise.resolve(request).then(permission => {
      if (!this.mounted || !this.appActive || this.pendingStart?.generation !== ticket || this.state.generation !== ticket) return false;
      if (permission?.granted !== true) { this.update({ phase: "denied", reason: "camera-permission-not-granted" }); return false; }
      let history: "native-participant" | "unbrokered-history-recorded" | "unavailable";
      try {
        history = this.options.beforeNativeCameraMount?.() ?? "unavailable";
        if (!["native-participant", "unbrokered-history-recorded", "unavailable"].includes(history)) throw new Error("invalid-handoff-history-response");
      } catch {
        if (this.pendingStart?.generation === ticket && this.state.generation === ticket) this.update({ phase: "failed", reason: "camera-history-registration-failed",
          cameraHandoffHistory: Object.freeze({ state: "failed", value: null, reason: "native-history-registration-failed" }) });
        return false;
      }
      if (!this.mounted || !this.appActive || this.pendingStart?.generation !== ticket || this.state.generation !== ticket) return false;
      this.nativeEpoch = null; this.frameNs = null; this.frameReceiptNs = null; this.imuNs = {}; this.processedReceiptNs = null; this.frameMailbox = null;
      this.factoryCameraBinding = null; this.factoryCameraBindingFailed = false; this.factoryObservationOrdinal = null;
      this.auxiliaryNs = {}; this.auxiliaryReceiptNs = {}; this.auxiliaryOrdinal = null; this.lastClockRequestMs = null; this.lastNativeReadNs = null; this.nativeReadScopeFailed = false;
      this.update({ phase: "starting", reason: "native-session-pending", active: true, pixelsEnabled: this.options.processor !== undefined,
        cameraHandoffHistory: history === "unavailable" ? Object.freeze({ state: "unknown", value: null, reason: "native-handoff-capability-unavailable" }) :
          Object.freeze({ state: "reported", value: history, reason: history === "native-participant" ? "native-participant-implementation-not-release-proof" : "native-history-tightened-not-release-proof" }) });
      return true;
    }, () => {
      if (this.pendingStart?.generation === ticket && this.mounted) this.update({ phase: "failed", reason: "camera-permission-unavailable" });
      return false;
    }).finally(() => { if (this.pendingStart?.generation === ticket) this.pendingStart = null; });
    return Promise.race([attempt, canceled]);
  }
  stop(reason = "explicit-stop") {
    if (this.stopping) return;
    this.stopping = true;
    try {
    this.pendingStart?.cancel(); this.pendingStart = null; this.transport = null; this.nativeEpoch = null;
    this.factoryCameraBinding = null; this.factoryCameraBindingFailed = false; this.factoryObservationOrdinal = null;
    this.frameNs = null; this.frameReceiptNs = null; this.imuNs = {}; this.processedReceiptNs = null;
    this.auxiliaryNs = {}; this.auxiliaryReceiptNs = {}; this.auxiliaryOrdinal = null; this.lastClockRequestMs = null; this.lastNativeReadNs = null; this.nativeReadScopeFailed = false;
    // In-flight local JS work cannot be preempted. Its eventual completion cannot touch a later owner.
    this.frameMailbox?.value.stop(reason);
    try { this.options.processor?.reset(); } catch { reason = "processor-reset-failed"; }
    this.update({ active: false, pixelsEnabled: false, phase: "idle", reason, featureState: "unknown", featureCount: 0, nativeDiagnostics: emptyDiagnostics(), nativeClockRead: null, frameMetadata: null,
      cameraHandoffHistory: Object.freeze({ state: "unknown", value: null, reason: "capture-retired-release-unproven" }),
      generation: this.state.generation < Number.MAX_SAFE_INTEGER ? this.state.generation + 1 : Number.MAX_SAFE_INTEGER });
    } finally { this.stopping = false; }
  }
  status(ticket: number, value: unknown) {
    if (!this.owns(ticket)) return;
    if (!object(value) || value.protocol !== PROTOCOL) { this.stop("invalid-native-status"); this.update({ phase: "failed" }); return; }
    const sourceEpoch = id(value.sessionEpoch) ? value.sessionEpoch : null;
    const accepted = sourceEpoch !== null && (this.nativeEpoch === null || sourceEpoch === this.nativeEpoch) &&
      (value.state === "warming" || value.state === "capturing-candidates");
    const report = scopedDiagnostic(ticket, sourceEpoch, null, accepted, statusDiagnostics(value));
    if (sourceEpoch !== null && this.nativeEpoch !== null && sourceEpoch !== this.nativeEpoch) {
      this.stop("unexpected-native-epoch"); this.update({ phase: "failed", nativeDiagnostics: Object.freeze({ ...emptyDiagnostics(), status: report }) }); return;
    }
    if (accepted) {
      this.nativeEpoch = sourceEpoch;
      if (value.state === "capturing-candidates" && value.reason === "camera-bound-calibration-unknown") {
        const field = Object.getOwnPropertyDescriptor(value, "cameraBindingEvidence");
        if (field) {
          try {
            if (!("value" in field)) throw new Error("camera-binding-accessor");
            if (field.value === null) {
              if (this.factoryCameraBinding) this.invalidateFactoryBinding();
            } else {
              if (!ns(value.receiptElapsedRealtimeNs)) throw new Error("camera-binding-receipt-unavailable");
              const held = ownFactoryCameraBinding(field.value, { sessionEpoch: sourceEpoch!, cameraBindingEpoch: `${sourceEpoch}:camera-binding`,
                receiptElapsedRealtimeNs: value.receiptElapsedRealtimeNs });
              if (this.factoryCameraBinding && JSON.stringify(this.factoryCameraBinding) !== JSON.stringify(held)) this.invalidateFactoryBinding();
              else if (!this.factoryCameraBinding && !this.factoryCameraBindingFailed) this.factoryCameraBinding = held;
            }
          } catch { this.invalidateFactoryBinding(); }
        }
      }
      const reportsImu = object(value.sensors) ? Object.prototype.hasOwnProperty.call(value.sensors, "accelerometer") || Object.prototype.hasOwnProperty.call(value.sensors, "gyroscope") : Object.prototype.hasOwnProperty.call(value, "sensors");
      const reportsAuxiliary = object(value.sensors) && (Object.prototype.hasOwnProperty.call(value.sensors, "magnetic-field") || Object.prototype.hasOwnProperty.call(value.sensors, "pressure"));
      this.update({ phase: value.state === "warming" ? "starting" : "capturing", reason: "position-unavailable",
        nativeDiagnostics: Object.freeze({ ...this.state.nativeDiagnostics, status: report,
          sensorReport: reportsImu ? report : this.state.nativeDiagnostics.sensorReport,
          auxiliarySensorReport: reportsAuxiliary ? report : this.state.nativeDiagnostics.auxiliarySensorReport }) });
      void this.readNativeClock(ticket);
    } else {
      this.stop("native-source-unavailable"); this.update({ phase: "failed", reason: "native-source-unavailable",
        nativeDiagnostics: Object.freeze({ ...emptyDiagnostics(), status: report, sensorReport: Object.prototype.hasOwnProperty.call(value, "sensors") ? report : null }) });
    }
  }
  private async ack(ticket: number, handle: CaptureTransport, kind: "frame" | "imu" | "auxiliary", token: string) {
    if (!this.owns(ticket) || this.transport !== handle) return false;
    try {
      if (kind === "auxiliary" && !handle.acknowledgeAuxiliary) throw new Error("auxiliary-ack-unavailable");
      const okay = await (kind === "frame" ? handle.acknowledgeFrame(token) : kind === "imu" ? handle.acknowledgeImu(token) : handle.acknowledgeAuxiliary!(token));
      if (!this.owns(ticket) || this.transport !== handle) return false;
      if (okay !== true) throw new Error("ack-rejected");
      const channel = kind === "frame" ? { frameAckSuccesses: count(this.state.frameAckSuccesses) } :
        kind === "imu" ? { imuAckSuccesses: count(this.state.imuAckSuccesses) } : { auxiliaryAckSuccesses: count(this.state.auxiliaryAckSuccesses) };
      this.update({ transportAcks: count(this.state.transportAcks), ...channel });
      return true;
    } catch { if (this.owns(ticket) && this.transport === handle) { this.stop("transport-ack-failed"); this.update({ phase: "failed", transportAckFailures: count(this.state.transportAckFailures) }); } return false; }
  }
  private offerOwnedCameraFrame(ticket: number, handle: CaptureTransport, packet: NativeCaptureFrame): boolean {
    if (this.options.frameScheduling !== "owned-latest") return false;
    const processor = this.options.processor!, admission = processor.cameraOwnership!;
    try {
      // Reconstruct/check the full current model for EVERY incoming image, even
      // one that will replace an unprocessed pending image. This has no ABI effect.
      const profileKey = admission.admitFrame(packet);
      if (profileKey === null) {
        if (this.frameMailbox) throw new Error("owned-camera-model-became-unavailable");
        return false; // Preserve the existing startup/model-unknown path.
      }
      if (!this.owns(ticket) || this.transport !== handle) throw new Error("owned-camera-stale-admission");
      if (!this.frameMailbox) {
        const owner = Object.freeze({}), epoch = packet.sessionEpoch;
        type SelectedResult = { kind: "cadence-skipped" } | { kind: "processor-fulfilled"; result: FrameProcessing };
        const value = createOwnedCameraMailbox<SelectedResult>({ owner, profileKey, scope: packet,
          isCurrent: () => this.owns(ticket) && this.transport === handle && this.nativeEpoch === epoch,
          acknowledgeFrame: token => this.ack(ticket, handle, "frame", token),
          onOwned: (owned, sequence) => { this.options.onOwnedCameraFrame?.(owned, sequence); },
          processFrame: async selected => {
            const receipt = BigInt(selected.receiptClock.value);
            if (this.processedReceiptNs !== null && receipt - this.processedReceiptNs < MIN_FRAME_PERIOD_NS) return { kind: "cadence-skipped" };
            this.processedReceiptNs = receipt;
            return { kind: "processor-fulfilled", result: await processor.processFrame(selected) };
          },
          onCompleted: (_selected, completion) => {
            if (completion.kind === "cadence-skipped") { this.update({ framesSkipped: count(this.state.framesSkipped) }); return; }
            const result = completion.result;
            if (!["unknown", "seeded", "observed"].includes(result.state) || !integer(result.featureCount, 0, this.featureLimit) || !id(result.reason)) throw new Error("processor-contract");
            this.update({ framesProcessed: count(this.state.framesProcessed), featureState: result.state, featureCount: result.featureCount });
          },
          onRetire: why => { if (!this.stopping && this.owns(ticket)) { this.stop(why); this.update({ phase: "failed" }); } },
          dispose: () => admission.dispose(),
        });
        this.frameMailbox = { value, owner, profileKey };
      }
      const mailbox = this.frameMailbox, prior = mailbox.value.snapshot().replaced;
      mailbox.value.offer(mailbox.owner, profileKey, packet);
      const replaced = mailbox.value.snapshot().replaced - prior;
      if (this.owns(ticket)) this.update({ framesSkipped: count(this.state.framesSkipped, replaced) });
    } catch {
      if (this.owns(ticket)) { this.stop("owned-camera-admission-failed"); this.update({ phase: "failed" }); }
    }
    return true;
  }
  async receiveFrame(ticket: number, raw: unknown): Promise<void> {
    if (!this.owns(ticket)) return;
    const acceptedFrame = frame(raw, this.outputProfile), handle = this.transport;
    if (!acceptedFrame || !handle || acceptedFrame.sessionEpoch !== this.nativeEpoch) { this.stop("invalid-frame-envelope"); this.update({ phase: "failed" }); return; }
    const imuStatus = this.state.nativeDiagnostics.sensorReport?.details.sensors;
    if (this.factoryCameraBinding && acceptedFrame.observationOrdinal != null) {
      if (this.factoryObservationOrdinal !== null && acceptedFrame.observationOrdinal <= this.factoryObservationOrdinal) this.invalidateFactoryBinding();
      else this.factoryObservationOrdinal = acceptedFrame.observationOrdinal;
    }
    // Independent current expectation comes from admitted session/frame ownership and the
    // producer's declared namespace, not the new raw metadata claiming its own identity.
    const owner: AndroidCaptureOwner = { sessionEpoch: this.nativeEpoch!, cameraBindingEpoch: `${this.nativeEpoch}:camera-binding`,
      frameId: acceptedFrame.frameId, frameEpoch: acceptedFrame.frameEpoch,
      opticalFrameId: `${this.nativeEpoch}:logical-camera-output`, opticalEpoch: acceptedFrame.frameEpoch,
      sourceClock: { id: acceptedFrame.sourceClock.id, epoch: acceptedFrame.sourceClock.epoch, value: acceptedFrame.sourceClock.value,
        unit: "ns", semantics: "api-image-timestamp" }, sensorRegistrationEpoch: `${this.nativeEpoch}:sensor-registrations`,
      accelerometerRegistrationId: imuStatus?.accelerometer.value === "requested" ? `${this.nativeEpoch}:registered-accelerometer` : null,
      gyroscopeRegistrationId: imuStatus?.gyroscope.value === "requested" ? `${this.nativeEpoch}:registered-gyroscope` : null,
      factoryCameraBinding: this.factoryCameraBinding, factoryCameraBindingFailed: this.factoryCameraBindingFailed,
      factoryObservationOrdinal: acceptedFrame.observationOrdinal ?? null, factoryCaptureResultFrameNumber: acceptedFrame.captureResultFrameNumber };
    const metadataQualification = qualifyAndroidCaptureFrame(raw, owner);
    if (metadataQualification.factoryRotation?.status === "failed") this.invalidateFactoryBinding();
    void this.readNativeClock(ticket);
    const packet: NativeCaptureFrame = Object.freeze({ ...acceptedFrame, metadataQualification, nativeClockRead: this.state.nativeClockRead });
    const stamp = BigInt(packet.sourceClock.value), receipt = BigInt(packet.receiptClock.value);
    if (this.frameNs !== null && stamp <= this.frameNs) { this.stop("nonincreasing-frame-clock"); this.update({ phase: "failed" }); return; }
    if (this.frameReceiptNs !== null && receipt < this.frameReceiptNs) { this.stop("receipt-clock-rollback"); this.update({ phase: "failed" }); return; }
    this.frameNs = stamp; this.frameReceiptNs = receipt;
    this.update({ framesReceived: count(this.state.framesReceived), frameMetadata: metadataQualification, nativeDiagnostics: Object.freeze({ ...this.state.nativeDiagnostics,
      frame: scopedDiagnostic(ticket, packet.sessionEpoch, packet.token, true, packet.nativeDiagnostics) }) });
    if (this.offerOwnedCameraFrame(ticket, handle, packet)) return;
    if (this.frameBusy) {
      if (this.frameBusy.ticket === ticket) { this.stop("frame-backpressure-violation"); this.update({ phase: "failed" }); }
      else { this.update({ framesSkipped: count(this.state.framesSkipped) }); await this.ack(ticket, handle, "frame", packet.token); }
      return;
    }
    const flight = { ticket }; this.frameBusy = flight;
    try {
      if (!this.options.processor || this.processedReceiptNs !== null && receipt - this.processedReceiptNs < MIN_FRAME_PERIOD_NS) {
        this.update({ framesSkipped: count(this.state.framesSkipped) });
      } else {
        this.processedReceiptNs = receipt;
        const result = await this.options.processor.processFrame(packet);
        if (!this.owns(ticket)) return;
        if (!["unknown", "seeded", "observed"].includes(result.state) || !integer(result.featureCount, 0, this.featureLimit) || !id(result.reason)) throw new Error("processor-contract");
        this.update({ framesProcessed: count(this.state.framesProcessed), featureState: result.state, featureCount: result.featureCount });
      }
      await this.ack(ticket, handle, "frame", packet.token);
    } catch { if (this.owns(ticket)) { this.stop("frame-processing-failed"); this.update({ phase: "failed" }); } }
    finally { if (this.frameBusy === flight) this.frameBusy = null; }
  }
  async receiveImu(ticket: number, raw: unknown): Promise<void> {
    if (!this.owns(ticket)) return;
    const packet = imu(raw), handle = this.transport;
    if (!packet || !handle || packet.sessionEpoch !== this.nativeEpoch) { this.stop("invalid-imu-envelope"); this.update({ phase: "failed" }); return; }
    const next = { ...this.imuNs };
    for (const sample of packet.samples) {
      const stamp = BigInt(sample.timestampNs);
      if (next[sample.kind] !== undefined && stamp <= next[sample.kind]!) { this.stop("nonincreasing-imu-clock"); this.update({ phase: "failed" }); return; }
      next[sample.kind] = stamp;
    }
    this.imuNs = next;
    this.update({ imuBatchesReceived: count(this.state.imuBatchesReceived), imuSamplesReceived: count(this.state.imuSamplesReceived, packet.samples.length),
      nativeDiagnostics: Object.freeze({ ...this.state.nativeDiagnostics, imu: scopedDiagnostic(ticket, packet.sessionEpoch, packet.token, true, packet.nativeDiagnostics) }) });
    if (this.imuBusy) {
      if (this.imuBusy.ticket === ticket) { this.stop("imu-backpressure-violation"); this.update({ phase: "failed" }); }
      else await this.ack(ticket, handle, "imu", packet.token);
      return;
    }
    const flight = { ticket }; this.imuBusy = flight;
    try {
      if (this.options.processor?.processImu) { await this.options.processor.processImu(packet); if (!this.owns(ticket)) return; this.update({ imuBatchesProcessed: count(this.state.imuBatchesProcessed) }); }
      await this.ack(ticket, handle, "imu", packet.token);
    } catch { if (this.owns(ticket)) { this.stop("imu-processing-failed"); this.update({ phase: "failed" }); } }
    finally { if (this.imuBusy === flight) this.imuBusy = null; }
  }
  async receiveAuxiliary(ticket: number, raw: unknown): Promise<void> {
    if (!this.owns(ticket)) return;
    const packet = auxiliary(raw), handle = this.transport;
    if (!packet || !handle || packet.sessionEpoch !== this.nativeEpoch) { this.stop("invalid-auxiliary-envelope"); this.update({ phase: "failed" }); return; }
    const next = { ...this.auxiliaryNs }, receipts = { ...this.auxiliaryReceiptNs };
    let ordinal = this.auxiliaryOrdinal;
    for (const sample of packet.samples) {
      const stamp = BigInt(sample.timestampNs), receipt = BigInt(sample.receiptElapsedRealtimeNs);
      if ((next[sample.kind] !== undefined && stamp <= next[sample.kind]!) ||
        (receipts[sample.kind] !== undefined && receipt < receipts[sample.kind]!) || (ordinal !== null && sample.observationOrdinal <= ordinal)) {
        this.stop("nonincreasing-auxiliary-provenance"); this.update({ phase: "failed" }); return;
      }
      next[sample.kind] = stamp; receipts[sample.kind] = receipt; ordinal = sample.observationOrdinal;
    }
    this.auxiliaryNs = next; this.auxiliaryReceiptNs = receipts; this.auxiliaryOrdinal = ordinal;
    this.update({ auxiliaryBatchesReceived: count(this.state.auxiliaryBatchesReceived), auxiliarySamplesReceived: count(this.state.auxiliarySamplesReceived, packet.samples.length),
      nativeDiagnostics: Object.freeze({ ...this.state.nativeDiagnostics, auxiliary: scopedDiagnostic(ticket, packet.sessionEpoch, packet.token, true, packet) }) });
    if (this.auxiliaryBusy) {
      if (this.auxiliaryBusy.ticket === ticket) { this.stop("auxiliary-backpressure-violation"); this.update({ phase: "failed" }); }
      else await this.ack(ticket, handle, "auxiliary", packet.token);
      return;
    }
    const flight = { ticket }; this.auxiliaryBusy = flight;
    try {
      if (this.options.processor?.processAuxiliary) {
        await this.options.processor.processAuxiliary(packet); if (!this.owns(ticket)) return;
        this.update({ auxiliaryBatchesProcessed: count(this.state.auxiliaryBatchesProcessed) });
      }
      await this.ack(ticket, handle, "auxiliary", packet.token);
    } catch { if (this.owns(ticket)) { this.stop("auxiliary-processing-failed"); this.update({ phase: "failed" }); } }
    finally { if (this.auxiliaryBusy === flight) this.auxiliaryBusy = null; }
  }
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
/** Strict canonical Base64 with an allocation bound before decoding; no image decoder or network. */
export function decodeCaptureGray(value: string, pixels: number): Uint8Array {
  if (!integer(pixels, 1, NATIVE_CAPTURE_OUTPUT_PROFILES["tracking-320x240"].maxPixels) || value.length !== Math.ceil(pixels / 3) * 4) throw new Error("gray-size");
  const out = new Uint8Array(pixels); let offset = 0;
  for (let i = 0; i < value.length; i += 4) {
    const last = i + 4 === value.length, pad = last ? (3 - pixels % 3) % 3 : 0;
    const a = ALPHABET.indexOf(value[i]), b = ALPHABET.indexOf(value[i + 1]);
    const c = value[i + 2] === "=" ? 0 : ALPHABET.indexOf(value[i + 2]), d = value[i + 3] === "=" ? 0 : ALPHABET.indexOf(value[i + 3]);
    if (a < 0 || b < 0 || c < 0 || d < 0 || (pad === 2 ? value[i + 2] !== "=" || value[i + 3] !== "=" || (b & 15) !== 0 : value[i + 2] === "=") ||
      (pad === 1 ? value[i + 3] !== "=" || (c & 3) !== 0 : pad === 0 && value[i + 3] === "=")) throw new Error("gray-base64");
    out[offset++] = a * 4 + (b >> 4);
    if (offset < pixels) out[offset++] = ((b & 15) << 4) + (c >> 2);
    if (offset < pixels) out[offset++] = ((c & 3) << 6) + d;
  }
  return out;
}
export type NativeFeatureObservation = Readonly<{
  observations: FeatureObservationResult;
  rawSourceClock: RawClock; rawReceiptClock: RawClock; rawNativeDiagnostics: NativeFrameDiagnostics;
  rawMetadataQualification: AndroidCaptureQualification | null; nativeClockRead: NativeClockReadDiagnostic | null;
  rawFrameId: string; rawFrameEpoch: string; rawPixelTransform: string;
  sourceDimensions: NativeCaptureFrame["sourceDimensions"]; cropRect: NativeCaptureFrame["cropRect"];
  sourceRowStride: number; sourcePixelStride: number; outputWidth: number; outputHeight: number; outputRowStride: number;
  rotationDegreesToUpright: number; rotationAppliedToPixels: false; nativeFrameId: null; mirroring: "unknown";
  rawImageTimestampNs: string; rawImageClockId: string; rawImageClockEpoch: string;
  rawReceiptTimestampNs: string; receiptOriginNs: string; rawCaptureResult: RawCaptureResult | null; rawCaptureResultFrameNumber: string | null;
  acquisitionClockMapping: null; backendConsumedWatermark: null;
}>;
/** Actual pinned JSfeat + exact-pixel identity adapter; optional local callback, no pose backend. */
export function createIndoorFeatureProcessor(onObservations?: (value: NativeFeatureObservation) => void | Promise<void>): IndoorCaptureProcessor {
  let tracker: VisualFeatureTracker | null = null, adapter: FeatureObservationAdapter | null = null;
  let receiptOrigin: bigint | null = null, sourceEpoch: string | null = null, run = 0;
  return {
    async processFrame(packet) {
      if (sourceEpoch !== packet.sessionEpoch || tracker === null || adapter === null) {
        if (run === Number.MAX_SAFE_INTEGER) throw new Error("stream-overflow");
        tracker = new VisualFeatureTracker(); adapter = new FeatureObservationAdapter({ streamId: `android-frontend:${packet.sessionEpoch}:${++run}` });
        receiptOrigin = BigInt(packet.receiptClock.value); sourceEpoch = packet.sessionEpoch;
      }
      if (packet.pixelsBase64 === null) return { state: "unknown", featureCount: 0, reason: "pixels-unavailable" };
      const relative = BigInt(packet.receiptClock.value) - receiptOrigin!;
      if (relative < 0n || relative > MAX_RELATIVE_NS) throw new Error("receipt-relative-range");
      const result = tracker.accept({ width: packet.outputWidth, height: packet.outputHeight, format: "gray8",
        data: decodeCaptureGray(packet.pixelsBase64, packet.outputWidth * packet.outputHeight), stride: packet.outputRowStride,
        frameId: packet.frameId, epoch: `${packet.sessionEpoch}:${packet.frameEpoch}`,
        // The native parser admits only unrotated pixels. Upright rotation remains raw provenance below.
        imageTransformId: JSON.stringify([packet.sourceDimensions, packet.cropRect, packet.sourceRowStride, packet.sourcePixelStride, packet.outputWidth, packet.outputHeight, packet.pixelTransform]),
        nativeFrameId: null, callbackFrameId: packet.token,
        receiptClock: { id: packet.receiptClock.id, epoch: packet.sessionEpoch, value: Number(relative) / 1e6, unit: "ms",
          rawNanoseconds: packet.receiptClock.value, originNanoseconds: receiptOrigin!.toString(), derivation: "bounded-exact-integer-ns-difference-divided-by-1e6", acquisitionMapping: null },
        captureClock: null });
      const observations = adapter.accept(result);
      await onObservations?.(Object.freeze({ observations, rawSourceClock: packet.sourceClock, rawReceiptClock: packet.receiptClock, rawNativeDiagnostics: packet.nativeDiagnostics,
        rawMetadataQualification: packet.metadataQualification, nativeClockRead: packet.nativeClockRead,
        rawFrameId: packet.frameId, rawFrameEpoch: packet.frameEpoch, rawPixelTransform: packet.pixelTransform,
        sourceDimensions: packet.sourceDimensions, cropRect: packet.cropRect, sourceRowStride: packet.sourceRowStride, sourcePixelStride: packet.sourcePixelStride,
        outputWidth: packet.outputWidth, outputHeight: packet.outputHeight, outputRowStride: packet.outputRowStride,
        rotationDegreesToUpright: packet.rotationDegreesToUpright, rotationAppliedToPixels: false, nativeFrameId: null, mirroring: "unknown",
        rawImageTimestampNs: packet.sourceClock.value, rawImageClockId: packet.sourceClock.id,
        rawImageClockEpoch: packet.sourceClock.epoch, rawReceiptTimestampNs: packet.receiptClock.value, receiptOriginNs: receiptOrigin!.toString(), rawCaptureResult: packet.captureResult, rawCaptureResultFrameNumber: packet.captureResultFrameNumber, acquisitionClockMapping: null, backendConsumedWatermark: null }));
      return { state: observations.state, featureCount: observations.observations.length, reason: observations.reason };
    },
    reset() { tracker?.reset(); adapter?.reset(); tracker = null; adapter = null; receiptOrigin = null; sourceEpoch = null; },
  };
}
