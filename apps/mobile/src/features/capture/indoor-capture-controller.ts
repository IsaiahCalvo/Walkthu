import { VisualFeatureTracker } from "../../../../../experiments/visual-features/tracker.js";
import { FeatureObservationAdapter, type FeatureObservationResult } from "../../../../../experiments/visual-features/feature-observations.js";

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
}>;
export type NativeStatusDiagnostics = Readonly<{
  state: NativeDiagnostic<string>; reason: NativeDiagnostic<string>; receiptElapsedRealtimeNs: NativeDiagnostic<string>;
  requestedPeriodUs: NativeDiagnostic<number>; observedCadence: NativeDiagnostic<null>;
  sensors: Readonly<{ accelerometer: NativeDiagnostic<NativeSensorAvailability>; gyroscope: NativeDiagnostic<NativeSensorAvailability> }>;
}>;
export type ScopedNativeDiagnostic<T> = Readonly<{
  generation: number; sessionEpoch: string | null; sourceToken: string | null;
  envelopeAccepted: boolean; details: T;
}>;
export type NativeCaptureDiagnostics = Readonly<{
  status: ScopedNativeDiagnostic<NativeStatusDiagnostics> | null;
  /** Last explicit sensor report in this native epoch; not inferred from later status omissions. */
  sensorReport: ScopedNativeDiagnostic<NativeStatusDiagnostics> | null;
  frame: ScopedNativeDiagnostic<NativeFrameDiagnostics> | null;
  imu: ScopedNativeDiagnostic<NativeImuDiagnostics> | null;
}>;
const emptyDiagnostics = (): NativeCaptureDiagnostics => Object.freeze({ status: null, sensorReport: null, frame: null, imu: null });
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
    droppedSamples: diagnostic(value.droppedSamples, ns), droppedBatchesForUnacknowledgedImu: diagnostic(value.droppedBatchesForUnacknowledgedImu, ns) });
}
function statusDiagnostics(value: JsonMap): NativeStatusDiagnostics {
  const sensors = value.sensors;
  const invalidSensors = sensors !== undefined && sensors !== null && !object(sensors);
  const failedSensor: NativeDiagnostic<NativeSensorAvailability> = Object.freeze({ state: "failed", value: null, reason: "invalid-native-sensors-map" });
  return Object.freeze({ state: diagnostic(value.state, id), reason: diagnostic(value.reason, id), receiptElapsedRealtimeNs: diagnostic(value.receiptElapsedRealtimeNs, ns),
    requestedPeriodUs: period(value.requestedPeriodUs), observedCadence: unqualifiedCadence(value.observedCadence), sensors: Object.freeze({
      accelerometer: invalidSensors ? failedSensor : sensor(object(sensors) ? sensors.accelerometer : undefined),
      gyroscope: invalidSensors ? failedSensor : sensor(object(sensors) ? sensors.gyroscope : undefined) }) });
}
const scopedDiagnostic = <T>(generation: number, sessionEpoch: string | null, sourceToken: string | null, envelopeAccepted: boolean, details: T): ScopedNativeDiagnostic<T> =>
  Object.freeze({ generation, sessionEpoch, sourceToken, envelopeAccepted, details });

type RawClock = Readonly<{ id: string; epoch: string; value: string; unit: "ns"; semantics: string; timestampSource: "unknown" | "api-reported-realtime" | null }>;
type RawCaptureResult = Readonly<{ sensorTimestampNs: string | null; exposureDurationNs: string | null; rollingShutterSkewNs: string | null;
  androidLensIntrinsicCalibration: readonly number[] | null; androidLensDistortion: readonly number[] | null; cropRegion: readonly number[] | null;
  interpretation: "raw-android-camera2-fields-not-transformed-video-calibration" }>;
const nativeToken = (value: string, epoch: string, stream: "frame-transport" | "imu") => {
  const prefix = `${epoch}:${stream}:callback-`;
  return value.startsWith(prefix) && /^[1-9][0-9]{0,18}$/.test(value.slice(prefix.length)) && BigInt(value.slice(prefix.length)) <= MAX_NS;
};
export type NativeCaptureFrame = Readonly<{
  token: string; sessionEpoch: string; frameId: string; frameEpoch: string;
  sourceClock: RawClock; receiptClock: RawClock;
  outputWidth: number; outputHeight: number; outputRowStride: number;
  rotationDegreesToUpright: number; pixelsBase64: string | null;
  sourceDimensions: readonly [number, number]; cropRect: readonly [number, number, number, number];
  sourceRowStride: number; sourcePixelStride: number; pixelTransform: string;
  captureResult: RawCaptureResult | null; captureResultFrameNumber: string | null;
  nativeDiagnostics: NativeFrameDiagnostics;
}>;
export type NativeImuSample = Readonly<{
  kind: "accelerometer" | "gyroscope"; timestampNs: string; receiptElapsedRealtimeNs: string;
  values: readonly [number, number, number]; unit: "m/s2" | "rad/s";
  gravityIncluded: true | null; accuracyRaw: number; coordinateFrame: "android-sensor-device";
}>;
export type NativeImuBatch = Readonly<{ token: string; sessionEpoch: string; samples: readonly NativeImuSample[]; nativeDiagnostics: NativeImuDiagnostics }>;
export type FrameProcessing = Readonly<{ state: "unknown" | "seeded" | "observed"; featureCount: number; reason: string }>;
/** Local software processing only. No return value authorizes an estimator/world pose. */
export type IndoorCaptureProcessor = {
  processFrame(frame: NativeCaptureFrame): FrameProcessing | Promise<FrameProcessing>;
  processImu?(batch: NativeImuBatch): void | Promise<void>;
  reset(): void;
};
export type CaptureTransport = { acknowledgeFrame(token: string): Promise<boolean>; acknowledgeImu(token: string): Promise<boolean> };
export type IndoorCaptureSnapshot = Readonly<{
  phase: "idle" | "permission" | "starting" | "capturing" | "unsupported" | "denied" | "failed";
  reason: string; generation: number; active: boolean; pixelsEnabled: boolean;
  framesReceived: number; framesProcessed: number; framesSkipped: number;
  imuBatchesReceived: number; imuSamplesReceived: number; imuBatchesProcessed: number;
  transportAcks: number; transportAckFailures: number;
  featureState: FrameProcessing["state"]; featureCount: number; nativeDiagnostics: NativeCaptureDiagnostics;
  backendConsumedWatermark: null; cameraCalibration: null; cameraImuExtrinsics: null;
  metricPose: null; walkingHeadingRad: null;
}>;
function clock(value: unknown, epoch: string): RawClock | null {
  if (!object(value) || !id(value.id) || value.epoch !== epoch || !ns(value.value) || value.unit !== "ns" || !id(value.semantics)) return null;
  if (value.timestampSource !== undefined && value.timestampSource !== "unknown" && value.timestampSource !== "api-reported-realtime") return null;
  return Object.freeze({ id: value.id, epoch, value: value.value, unit: "ns", semantics: value.semantics, timestampSource: value.timestampSource as RawClock["timestampSource"] ?? null });
}
function frame(value: unknown): NativeCaptureFrame | null {
  if (!object(value) || value.protocol !== PROTOCOL || value.kind !== "camera-frame-candidate" || !id(value.token) || !id(value.sessionEpoch) || !id(value.frameId) || !ns(value.frameEpoch) || !nativeToken(value.token, value.sessionEpoch, "frame-transport")) return null;
  const sourceClock = clock(value.sourceClock, value.sessionEpoch), receiptClock = clock(value.receiptClock, value.sessionEpoch);
  const width = value.outputWidth, height = value.outputHeight;
  if (!sourceClock || !receiptClock || sourceClock.id !== "android-camera-imageinfo" || receiptClock.id !== "android-elapsed-realtime" || sourceClock.semantics !== "api-image-timestamp" || receiptClock.semantics !== "receipt-only" ||
    !integer(width, 1, 160) || !integer(height, 1, 120) || value.outputRowStride !== width || value.format !== "gray8" ||
    value.rotationAppliedToPixels !== false || ![0, 90, 180, 270].includes(value.rotationDegreesToUpright as number) ||
    !Array.isArray(value.sourceDimensions) || value.sourceDimensions.length !== 2 || !value.sourceDimensions.every(x => integer(x, 1, 8192)) ||
    !Array.isArray(value.cropRect) || value.cropRect.length !== 4 || !value.cropRect.every(x => integer(x, 0, 8192)) ||
    !integer(value.sourceRowStride, 1, 1048576) || !integer(value.sourcePixelStride, 1, 16)) return null;
  const [left, top, right, bottom] = value.cropRect as number[], [sourceWidth, sourceHeight] = value.sourceDimensions as number[];
  if (left >= right || top >= bottom || right > sourceWidth || bottom > sourceHeight) return null;
  if (value.pixelsBase64 !== null && (typeof value.pixelsBase64 !== "string" || value.pixelsBase64.length !== 4 * Math.ceil(width * height / 3))) return null;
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
    sourceClock, receiptClock, outputWidth: width, outputHeight: height, outputRowStride: width,
    rotationDegreesToUpright: value.rotationDegreesToUpright as number, pixelsBase64: value.pixelsBase64,
    sourceDimensions: Object.freeze([sourceWidth, sourceHeight]) as readonly [number, number],
    cropRect: Object.freeze([left, top, right, bottom]) as readonly [number, number, number, number], sourceRowStride: value.sourceRowStride, sourcePixelStride: value.sourcePixelStride,
    pixelTransform: value.pixelTransform, captureResult, captureResultFrameNumber: value.captureResultFrameNumber as string | null, nativeDiagnostics: frameDiagnostics(value) });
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
      accuracyRaw: raw.accuracyRaw, coordinateFrame: "android-sensor-device" }));
  }
  return Object.freeze({ token: value.token, sessionEpoch: value.sessionEpoch, samples: Object.freeze(samples), nativeDiagnostics: imuDiagnostics(value) });
}

/** One packet per stream in flight; no event queue, journal, upload or retained pixel snapshots. */
export class IndoorCaptureController {
  private mounted = false;
  private appActive = true;
  private nativeEpoch: string | null = null;
  private transport: CaptureTransport | null = null;
  private pendingStart: { generation: number; cancel(): void } | null = null;
  private frameBusy: { ticket: number } | null = null;
  private imuBusy: { ticket: number } | null = null;
  private frameNs: bigint | null = null;
  private frameReceiptNs: bigint | null = null;
  private processedReceiptNs: bigint | null = null;
  private imuNs: Partial<Record<NativeImuSample["kind"], bigint>> = {};
  private state: IndoorCaptureSnapshot = { phase: "idle", reason: "not-started", generation: 0, active: false, pixelsEnabled: false,
    framesReceived: 0, framesProcessed: 0, framesSkipped: 0, imuBatchesReceived: 0, imuSamplesReceived: 0, imuBatchesProcessed: 0,
    transportAcks: 0, transportAckFailures: 0, featureState: "unknown", featureCount: 0, nativeDiagnostics: emptyDiagnostics(),
    backendConsumedWatermark: null, cameraCalibration: null, cameraImuExtrinsics: null, metricPose: null, walkingHeadingRad: null };
  constructor(private readonly options: { available: boolean | (() => boolean); requestPermission(): Promise<{ granted: boolean }>; processor?: IndoorCaptureProcessor;
    onChange?(snapshot: IndoorCaptureSnapshot): void }) {}
  snapshot(): IndoorCaptureSnapshot { return { ...this.state }; }
  private update(patch: Partial<IndoorCaptureSnapshot>) { this.state = { ...this.state, ...patch }; if (this.mounted) this.options.onChange?.(this.snapshot()); }
  private owns(ticket: number) { return this.mounted && this.appActive && this.state.active && this.state.generation === ticket; }
  setMounted(value: boolean) { this.mounted = value; if (!value) this.stop("unmounted"); }
  setAppActive(value: boolean) { this.appActive = value; if (!value) this.stop("app-backgrounded"); }
  setTransport(ticket: number, value: CaptureTransport | null) { if (ticket === this.state.generation) this.transport = value; }
  start(): Promise<boolean> {
    if (!this.mounted || !this.appActive || this.pendingStart || this.state.active) return Promise.resolve(false);
    if (!(typeof this.options.available === "function" ? this.options.available() : this.options.available)) { this.update({ phase: "unsupported", reason: "native-build-unavailable", nativeDiagnostics: emptyDiagnostics() }); return Promise.resolve(false); }
    if (this.state.generation === Number.MAX_SAFE_INTEGER) { this.update({ phase: "failed", reason: "generation-overflow", nativeDiagnostics: emptyDiagnostics() }); return Promise.resolve(false); }
    const ticket = this.state.generation + 1;
    this.update({ generation: ticket, phase: "permission", reason: "camera-permission-pending", nativeDiagnostics: emptyDiagnostics() });
    let cancel!: () => void;
    const canceled = new Promise<false>(resolve => { cancel = () => resolve(false); });
    this.pendingStart = { generation: ticket, cancel };
    // Invoked directly in the button call stack; no effect/automatic permission prompt.
    let request: Promise<{ granted: boolean }>;
    try { request = this.options.requestPermission(); } catch { request = Promise.reject(new Error("permission-unavailable")); }
    const attempt = Promise.resolve(request).then(permission => {
      if (!this.mounted || !this.appActive || this.pendingStart?.generation !== ticket || this.state.generation !== ticket) return false;
      if (permission?.granted !== true) { this.update({ phase: "denied", reason: "camera-permission-not-granted" }); return false; }
      this.nativeEpoch = null; this.frameNs = null; this.frameReceiptNs = null; this.imuNs = {}; this.processedReceiptNs = null;
      this.update({ phase: "starting", reason: "native-session-pending", active: true, pixelsEnabled: this.options.processor !== undefined });
      return true;
    }, () => {
      if (this.pendingStart?.generation === ticket && this.mounted) this.update({ phase: "failed", reason: "camera-permission-unavailable" });
      return false;
    }).finally(() => { if (this.pendingStart?.generation === ticket) this.pendingStart = null; });
    return Promise.race([attempt, canceled]);
  }
  stop(reason = "explicit-stop") {
    this.pendingStart?.cancel(); this.pendingStart = null; this.transport = null; this.nativeEpoch = null;
    this.frameNs = null; this.frameReceiptNs = null; this.imuNs = {}; this.processedReceiptNs = null;
    // In-flight local JS work cannot be preempted. Its eventual completion cannot touch a later owner.
    try { this.options.processor?.reset(); } catch { reason = "processor-reset-failed"; }
    this.update({ active: false, pixelsEnabled: false, phase: "idle", reason, featureState: "unknown", featureCount: 0, nativeDiagnostics: emptyDiagnostics(),
      generation: this.state.generation < Number.MAX_SAFE_INTEGER ? this.state.generation + 1 : Number.MAX_SAFE_INTEGER });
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
      this.update({ phase: value.state === "warming" ? "starting" : "capturing", reason: "position-unavailable",
        nativeDiagnostics: Object.freeze({ ...this.state.nativeDiagnostics, status: report,
          sensorReport: Object.prototype.hasOwnProperty.call(value, "sensors") ? report : this.state.nativeDiagnostics.sensorReport }) });
    } else {
      this.stop("native-source-unavailable"); this.update({ phase: "failed", reason: "native-source-unavailable",
        nativeDiagnostics: Object.freeze({ ...emptyDiagnostics(), status: report, sensorReport: Object.prototype.hasOwnProperty.call(value, "sensors") ? report : null }) });
    }
  }
  private async ack(ticket: number, handle: CaptureTransport, kind: "frame" | "imu", token: string) {
    if (!this.owns(ticket) || this.transport !== handle) return;
    try {
      const okay = await (kind === "frame" ? handle.acknowledgeFrame(token) : handle.acknowledgeImu(token));
      if (!this.owns(ticket) || this.transport !== handle) return;
      if (!okay) throw new Error("ack-rejected");
      this.update({ transportAcks: count(this.state.transportAcks) });
    } catch { if (this.owns(ticket) && this.transport === handle) { this.stop("transport-ack-failed"); this.update({ phase: "failed", transportAckFailures: count(this.state.transportAckFailures) }); } }
  }
  async receiveFrame(ticket: number, raw: unknown): Promise<void> {
    if (!this.owns(ticket)) return;
    const packet = frame(raw), handle = this.transport;
    if (!packet || !handle || packet.sessionEpoch !== this.nativeEpoch) { this.stop("invalid-frame-envelope"); this.update({ phase: "failed" }); return; }
    const stamp = BigInt(packet.sourceClock.value), receipt = BigInt(packet.receiptClock.value);
    if (this.frameNs !== null && stamp <= this.frameNs) { this.stop("nonincreasing-frame-clock"); this.update({ phase: "failed" }); return; }
    if (this.frameReceiptNs !== null && receipt < this.frameReceiptNs) { this.stop("receipt-clock-rollback"); this.update({ phase: "failed" }); return; }
    this.frameNs = stamp; this.frameReceiptNs = receipt;
    this.update({ framesReceived: count(this.state.framesReceived), nativeDiagnostics: Object.freeze({ ...this.state.nativeDiagnostics,
      frame: scopedDiagnostic(ticket, packet.sessionEpoch, packet.token, true, packet.nativeDiagnostics) }) });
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
        if (!["unknown", "seeded", "observed"].includes(result.state) || !integer(result.featureCount, 0, 80) || !id(result.reason)) throw new Error("processor-contract");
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
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
/** Strict canonical Base64 with an allocation bound before decoding; no image decoder or network. */
export function decodeCaptureGray(value: string, pixels: number): Uint8Array {
  if (!integer(pixels, 1, 19200) || value.length !== Math.ceil(pixels / 3) * 4) throw new Error("gray-size");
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
        imageTransformId: JSON.stringify([packet.sourceDimensions, packet.cropRect, packet.sourceRowStride, packet.sourcePixelStride, packet.outputWidth, packet.outputHeight, packet.rotationDegreesToUpright, packet.pixelTransform]),
        nativeFrameId: null, callbackFrameId: packet.token,
        receiptClock: { id: packet.receiptClock.id, epoch: packet.sessionEpoch, value: Number(relative) / 1e6, unit: "ms",
          rawNanoseconds: packet.receiptClock.value, originNanoseconds: receiptOrigin!.toString(), derivation: "bounded-exact-integer-ns-difference-divided-by-1e6", acquisitionMapping: null },
        captureClock: null });
      const observations = adapter.accept(result);
      await onObservations?.(Object.freeze({ observations, rawSourceClock: packet.sourceClock, rawReceiptClock: packet.receiptClock, rawNativeDiagnostics: packet.nativeDiagnostics,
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
