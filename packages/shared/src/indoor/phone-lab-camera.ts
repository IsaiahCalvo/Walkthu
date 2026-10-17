import type { IndoorClock } from "./types";

type ObjectValue = Record<string, unknown>;
type CameraSignalStatus = "available" | "unknown" | "denied" | "failed" | "unsupported";
export type PhoneLabCameraStatus = "off" | "requesting" | "denied" | "unsupported" | "failed" | "warming" | "suspended" | "unknown";
export type PhoneLabCameraClock = IndoorClock & {
  id: "expo-js-performance"; value: number | null; unit: "ms"; semantics: "receipt-only";
  mappedSessionMs: null; mappingErrorMs: null; acquisitionQualified: false;
};
type UnknownCameraGeometry = {
  captureTimestamp: null; nativeFrameId: null; acquisitionQualification: "unknown";
  metricPose: null; walkingHeadingRad: null;
};
type CameraOutputGrid =
  | { width: 160; height: 120; textureUvAtOutputPixelCenter: { u: "(x+0.5)/160"; v: "1-(y+0.5)/120"; origin: "output-top-left-pixel-indices" } }
  | { width: 320; height: 240; textureUvAtOutputPixelCenter: { u: "(x+0.5)/320"; v: "1-(y+0.5)/240"; origin: "output-top-left-pixel-indices" } };
export type PhoneLabCameraStatusObservation = UnknownCameraGeometry & {
  kind: "camera-status"; status: PhoneLabCameraStatus; reason: string; sessionKey: string;
  state: "unknown"; receivedSessionMs: number | null; receiptClock: PhoneLabCameraClock;
};
export type PhoneLabCameraPixelObservation = UnknownCameraGeometry & CameraOutputGrid & {
  kind: "camera-pixel-candidate"; state: "unknown" | "seeded" | "tracked"; reason: string;
  quality: { seeded: number; previous: number; forwardAccepted: number; retained: number; retainedRatio: number | null };
  statesSinceSummary: { unknown: number; seeded: number; tracked: number };
  readAttempts: number; callbackSequence: number; receivedSessionMs: number;
  receiptClock: PhoneLabCameraClock; readbackPerformance: { beforeMs: number; afterMs: number };
  frameId: string | null; epoch: string; coordinateUnit: "pixels";
  pixelTransform: "gl-bottom-up-rows-flipped-to-top-down;normalized-uv-resize;source-aspect-unknown";
  previewCropUsedForCalibration: false; rawSourceWidth: null; rawSourceHeight: null;
  physicalSensorOrientation: "unknown"; physicalSensorRotation: null; mirroring: "unknown";
  intrinsics: null; extrinsics: null;
};
export type PhoneLabCameraCandidate = {
  eventId: string; recordingEventIndex: number; receivedSessionMs: number; receiptClock: IndoorClock;
  qualification: "conditional-api-profile"; nativeBuildId: null;
  /** A read ordinal is not a capture identifier. No pixels, tracks or pose enter this boundary. */
  observation: PhoneLabCameraStatusObservation | PhoneLabCameraPixelObservation;
  /** Missing prior summaries can be counted; their content and acquisition timing remain unknown. */
  unobservedReadAttempts: number | null;
};
export type PhoneLabCameraContext = Pick<PhoneLabCameraCandidate, "eventId" | "recordingEventIndex" | "receivedSessionMs" | "receiptClock">;
export type PhoneLabCameraResult = { candidate: PhoneLabCameraCandidate | null; status: CameraSignalStatus; reason: string };
const object = (value: unknown): value is ObjectValue => !!value && typeof value === "object" && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
const count = (value: unknown, max = Number.MAX_SAFE_INTEGER): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= max;
const id = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 512 && value.trim() === value;
const exact = (value: ObjectValue, keys: readonly string[]) => {
  let length = 0;
  for (const key in value) if (Object.hasOwn(value, key) && (++length > keys.length || !keys.includes(key))) return false;
  return length === keys.length;
};
const STATUS = ["off", "requesting", "denied", "unsupported", "failed", "warming", "suspended", "unknown"] as const;
const STATUS_REASONS = ["default-off", "explicit-off", "test-stopped", "app-background", "test-inactive", "native-module-initializing",
  "native-module-unavailable", "native-view-render-failed", "requesting-camera", "permission-granted", "camera-denied", "camera-unavailable",
  "camera-preview-unavailable", "camera-texture-unavailable", "camera-readback-or-frontend-failed", "status-limit", "unknown"];
const PIXEL_REASONS = ["invalid-frame", "invalid-source-identity", "invalid-image-dimensions-or-format", "invalid-clock-contract",
  "invalid-native-frame-id", "invalid-callback-identity", "invalid-pixel-buffer", "nonincreasing-source-clock", "unknown-source-clock-value",
  "receipt-gap", "duplicate-source-reported-native-frame", "repeated-pixels-capture-freshness-unknown", "insufficient-seed-features",
  "source-context-seeded", "features-reseeded", "insufficient-consistent-tracks", "pixel-correspondences-only"];
const UNKNOWN_KEYS = ["captureTimestamp", "nativeFrameId", "acquisitionQualification", "metricPose", "walkingHeadingRad"];
const STATUS_KEYS = ["kind", "status", "reason", "sessionKey", "state", "receivedSessionMs", "receiptClock", ...UNKNOWN_KEYS];
const PIXEL_KEYS = ["kind", "state", "reason", "quality", "statesSinceSummary", "readAttempts", "callbackSequence", "receivedSessionMs", "receiptClock",
  "readbackPerformance", "frameId", "epoch", "width", "height", "coordinateUnit", "pixelTransform", "textureUvAtOutputPixelCenter",
  "previewCropUsedForCalibration", "rawSourceWidth", "rawSourceHeight", "physicalSensorOrientation", "physicalSensorRotation", "mirroring",
  "intrinsics", "extrinsics", ...UNKNOWN_KEYS];
const unknownGeometry = (data: ObjectValue) => data.captureTimestamp === null && data.nativeFrameId === null &&
  data.acquisitionQualification === "unknown" && data.metricPose === null && data.walkingHeadingRad === null;
function clock(value: unknown, epoch: string, nullable: boolean): value is PhoneLabCameraClock {
  return object(value) && exact(value, ["id", "epoch", "value", "unit", "semantics", "mappedSessionMs", "mappingErrorMs", "acquisitionQualified"]) &&
    value.id === "expo-js-performance" && value.epoch === epoch && value.unit === "ms" && value.semantics === "receipt-only" &&
    (finite(value.value) || (nullable && value.value === null)) && value.mappedSessionMs === null && value.mappingErrorMs === null && value.acquisitionQualified === false;
}
function captureIdentity(epoch: unknown): { session: string; ordinal: number } | null {
  if (!id(epoch)) return null;
  const match = /^(.*):camera-observation-([1-9][0-9]*)$/.exec(epoch);
  if (!match || !id(match[1]) || !count(Number(match[2])) || String(Number(match[2])) !== match[2]) return null;
  return { session: match[1], ordinal: Number(match[2]) };
}

/** Fixed native GL/JSfeat summary profile, not a general camera/pose decoder. State has constant size. */
export class PhoneLabCameraAdapter {
  private session: string | null = null;
  private statusReceipt: number | null = null;
  private captureOrdinal = -1;
  private captureReceipt = -1;
  private readAttempts = 0;
  private captureRetired = false;
  private captureGrid: string | null = null;
  private sourceSessionReceipt: number | null = null;

  accept(type: "camera-status" | "camera-observation", input: unknown, context: PhoneLabCameraContext): PhoneLabCameraResult {
    const fail = (reason: string, status: CameraSignalStatus = "failed"): PhoneLabCameraResult => ({ candidate: null, status, reason });
    if (!id(context.eventId) || !count(context.recordingEventIndex) || !finite(context.receivedSessionMs) || !object(context.receiptClock) ||
        !exact(context.receiptClock, ["id", "epoch", "value", "unit", "semantics", "mappedSessionMs", "mappingErrorMs"]) ||
        !id(context.receiptClock.id) || !id(context.receiptClock.epoch) || context.receiptClock.value !== context.receivedSessionMs ||
        context.receiptClock.unit !== "ms" || context.receiptClock.semantics !== "receipt-only" || context.receiptClock.mappedSessionMs !== null ||
        context.receiptClock.mappingErrorMs !== null) return fail("invalid-camera-envelope-context");
    if (!object(input) || !unknownGeometry(input)) return fail("invalid-camera-unknown-contract");
    const data = input;
    if (finite(data.receivedSessionMs) && this.sourceSessionReceipt !== null && data.receivedSessionMs < this.sourceSessionReceipt) {
      return fail("camera-source-session-clock-rollback", "unknown");
    }
    let observation: PhoneLabCameraCandidate["observation"];
    let unobservedReadAttempts: number | null = null;
    let status: CameraSignalStatus = "unknown";
    if (type === "camera-status") {
      if (!exact(data, STATUS_KEYS) || data.kind !== "camera-status" || data.state !== "unknown" || !id(data.sessionKey) ||
          !STATUS.includes(data.status as PhoneLabCameraStatus) || typeof data.reason !== "string" || !STATUS_REASONS.includes(data.reason) ||
          !(data.receivedSessionMs === null || finite(data.receivedSessionMs)) || !clock(data.receiptClock, `${data.sessionKey}:camera-status`, true)) {
        return fail("invalid-camera-status-profile");
      }
      if (this.session !== null && this.session !== data.sessionKey) return fail("camera-session-conflict", "unknown");
      const receipt = data.receiptClock.value;
      if (receipt !== null && this.statusReceipt !== null && receipt < this.statusReceipt) return fail("camera-status-clock-rollback", "unknown");
      observation = { kind: "camera-status", status: data.status as PhoneLabCameraStatus, reason: data.reason,
        sessionKey: data.sessionKey, state: "unknown", receivedSessionMs: data.receivedSessionMs as number | null,
        receiptClock: { ...data.receiptClock }, captureTimestamp: null, nativeFrameId: null, acquisitionQualification: "unknown", metricPose: null, walkingHeadingRad: null };
      this.session = data.sessionKey;
      if (receipt !== null) this.statusReceipt = receipt;
      if (!["warming", "requesting"].includes(observation.status) && this.captureOrdinal >= 0) this.captureRetired = true;
      if (["denied", "unsupported", "failed"].includes(observation.status)) status = observation.status as CameraSignalStatus;
    } else {
      const identity = captureIdentity(data.epoch);
      const q = data.quality, states = data.statesSinceSummary, readback = data.readbackPerformance, uv = data.textureUvAtOutputPixelCenter;
      if (!exact(data, PIXEL_KEYS) || data.kind !== "camera-pixel-candidate" || !identity || typeof data.state !== "string" || !["unknown", "seeded", "tracked"].includes(data.state) ||
          typeof data.reason !== "string" || !PIXEL_REASONS.includes(data.reason) || !finite(data.receivedSessionMs) ||
          !clock(data.receiptClock, String(data.epoch), false) || !count(data.readAttempts) || data.readAttempts < 1 ||
          !count(data.callbackSequence, Number.MAX_SAFE_INTEGER - 1) || data.callbackSequence + 1 !== data.readAttempts ||
          !object(q) || !exact(q, ["seeded", "previous", "forwardAccepted", "retained", "retainedRatio"]) ||
          !count(q.seeded, 80) || !count(q.previous, 80) || !count(q.forwardAccepted, q.previous) || !count(q.retained, q.forwardAccepted) ||
          (q.previous === 0 ? q.retainedRatio !== null : (!finite(q.retainedRatio) || Math.abs(q.retainedRatio - q.retained / q.previous) > 1e-12)) ||
          !object(states) || !exact(states, ["unknown", "seeded", "tracked"]) || !count(states.unknown, data.readAttempts) ||
          !count(states.seeded, data.readAttempts) || !count(states.tracked, data.readAttempts) ||
          !object(readback) || !exact(readback, ["beforeMs", "afterMs"]) || !finite(readback.beforeMs) || !finite(readback.afterMs) ||
          readback.beforeMs > readback.afterMs || readback.afterMs !== data.receiptClock.value ||
          !(data.frameId === null || data.frameId === `${data.epoch}:gl-output-pixel-frame`) || (data.state !== "unknown" && data.frameId === null) ||
          !(data.width === 160 && data.height === 120 || data.width === 320 && data.height === 240) || data.coordinateUnit !== "pixels" ||
          data.pixelTransform !== "gl-bottom-up-rows-flipped-to-top-down;normalized-uv-resize;source-aspect-unknown" ||
          !object(uv) || !exact(uv, ["u", "v", "origin"]) || uv.u !== `(x+0.5)/${data.width}` || uv.v !== `1-(y+0.5)/${data.height}` || uv.origin !== "output-top-left-pixel-indices" ||
          data.previewCropUsedForCalibration !== false || data.rawSourceWidth !== null || data.rawSourceHeight !== null ||
          data.physicalSensorOrientation !== "unknown" || data.physicalSensorRotation !== null || data.mirroring !== "unknown" || data.intrinsics !== null || data.extrinsics !== null) {
        return fail("invalid-camera-pixel-profile");
      }
      if (this.session !== null && this.session !== identity.session) return fail("camera-session-conflict", "unknown");
      if (identity.ordinal < this.captureOrdinal || (identity.ordinal === this.captureOrdinal && this.captureRetired)) return fail("retired-camera-frame-epoch", "unknown");
      const sameEpoch = identity.ordinal === this.captureOrdinal;
      const grid = `${data.width}x${data.height}`;
      if (sameEpoch && grid !== this.captureGrid) return fail("camera-output-grid-changed-within-epoch", "unknown");
      if (sameEpoch && (data.receiptClock.value! <= this.captureReceipt || readback.beforeMs < this.captureReceipt || data.readAttempts <= this.readAttempts)) {
        return fail("camera-callback-or-clock-rollback", "unknown");
      }
      const interval = states.unknown + states.seeded + states.tracked;
      const delta = data.readAttempts - (sameEpoch ? this.readAttempts : 0);
      if (!count(interval) || interval < 1 || interval > delta || states[data.state as keyof typeof states] === 0) return fail("invalid-camera-summary-counts");
      if ((data.state === "seeded" && (q.seeded < 8 || q.previous !== 0 || !["source-context-seeded", "features-reseeded"].includes(data.reason))) ||
          (data.state === "tracked" && (q.seeded !== 0 || q.previous < 8 || q.retained < 8 || (q.retainedRatio as number) < 0.5 || data.reason !== "pixel-correspondences-only"))) {
        return fail("inconsistent-camera-pixel-state");
      }
      // All leaves have been checked; copy each bounded object so later raw recording mutation cannot alter the candidate.
      observation = { ...data, quality: { ...q }, statesSinceSummary: { ...states }, receiptClock: { ...data.receiptClock },
        readbackPerformance: { ...readback }, textureUvAtOutputPixelCenter: { ...uv } } as PhoneLabCameraPixelObservation;
      unobservedReadAttempts = delta - interval;
      this.session = identity.session; this.captureOrdinal = identity.ordinal; this.captureReceipt = data.receiptClock.value!;
      this.readAttempts = data.readAttempts; this.captureRetired = false;
      this.captureGrid = grid;
      status = data.state === "unknown" ? "unknown" : "available";
    }
    if (finite(data.receivedSessionMs)) this.sourceSessionReceipt = data.receivedSessionMs;
    return { candidate: { eventId: context.eventId, recordingEventIndex: context.recordingEventIndex, receivedSessionMs: context.receivedSessionMs,
      receiptClock: { ...context.receiptClock }, qualification: "conditional-api-profile", nativeBuildId: null,
      observation, unobservedReadAttempts }, status, reason: observation.kind === "camera-status" ? `phone-camera-${observation.reason}` :
      status === "available" ? "phone-camera-pixel-evidence-only-acquisition-unknown" : `phone-camera-${observation.reason}` };
  }
}
