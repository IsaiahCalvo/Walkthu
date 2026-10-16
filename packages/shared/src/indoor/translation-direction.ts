/** Original MIT: conditional translation between causal provider positions, never walking/yaw. */
import type { IndoorClock, IndoorPose, IndoorTrackingEvent } from "./types";

export type TranslationDirection = Readonly<{
  state: "conditional" | "unknown";
  reason: string;
  /** atan2(delta provider y, delta provider x); not north, plan, phone yaw or body heading. */
  providerDirectionRad: number | null;
  unitVector: Readonly<{ x: number; y: number }> | null;
  displacementM: number | null;
  /** Interval in the raw endpoint clock, not an acquisition-age or synchronization bound. */
  clockIntervalMs: number | null;
  /** Endpoint clock's declared semantics; acquisition freshness remains unknown. */
  intervalBasis: "acquisition" | "receipt-only" | "prediction" | null;
  /** Provider-reported screening values are not calibrated confidence bounds. */
  reportedErrorSumM: number | null;
  frame: Readonly<{ providerId: string; frameId: string; frameEpoch: string;
    horizontalHandedness: "right-handed-up" | "left-handed-up" }> | null;
  from: Readonly<{ eventId: string; receivedSessionMs: number; clock: Readonly<IndoorClock> }> | null;
  to: Readonly<{ eventId: string; receivedSessionMs: number; clock: Readonly<IndoorClock> }> | null;
  qualification: "conditional-device-translation" | "unknown";
  angularErrorRad: null;
  walkingHeadingRad: null;
  walkingState: "unknown";
  acquisitionFreshness: "unknown";
}>;
export type TranslationDirectionOptions = Readonly<{
  /** Availability thresholds, not measured physical accuracy or pedestrian speed limits. */
  minDisplacementM?: number;
  maxGapMs?: number;
  maxReceiptAgeMs?: number;
}>;
type Sample = { eventId: string; receivedSessionMs: number; clock: IndoorClock; pose: IndoorPose; key: string };
const id = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 256;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const time = (value: unknown): value is number => finite(value) && value >= 0;
const LONG_MAX = BigInt("9223372036854775807");
function nanos(value: unknown): bigint | null {
  if (typeof value === "number") return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : null;
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,18})$/.test(value)) return null;
  const result = BigInt(value);
  return result <= LONG_MAX ? result : null;
}
function validClock(clock: IndoorClock): boolean {
  return !!clock && id(clock.id) && id(clock.epoch) &&
    ["acquisition", "receipt-only", "prediction"].includes(clock.semantics) &&
    ((clock.unit === "ns" && nanos(clock.value) !== null) ||
      ((clock.unit === "ms" || clock.unit === "s") && time(clock.value))) &&
    (clock.mappedSessionMs === null || time(clock.mappedSessionMs)) &&
    (clock.mappingErrorMs === null || (finite(clock.mappingErrorMs) && clock.mappingErrorMs >= 0));
}
function interval(current: IndoorClock, previous: IndoorClock): number {
  // Subtract exact source ns before binary64 conversion; do not round an absolute ns origin.
  if (current.unit === "ns") return Number(nanos(current.value)! - nanos(previous.value)!) / 1_000_000;
  return ((current.value as number) - (previous.value as number)) * (current.unit === "s" ? 1000 : 1);
}
const copyClock = (clock: IndoorClock): IndoorClock => ({ id: clock.id, epoch: clock.epoch, value: clock.value,
  unit: clock.unit, semantics: clock.semantics, mappedSessionMs: clock.mappedSessionMs, mappingErrorMs: clock.mappingErrorMs });
const provenance = (sample: Sample | null) => sample === null ? null : Object.freeze({ eventId: sample.eventId,
  receivedSessionMs: sample.receivedSessionMs, clock: Object.freeze(copyClock(sample.clock)) });
function key(pose: IndoorPose, clock: IndoorClock): string {
  return JSON.stringify([pose.providerId, pose.frameId, pose.frameEpoch, pose.horizontalHandedness,
    pose.physicalFloorId ?? null, pose.qualification, pose.qualificationEvidenceId, pose.nativeBuildId,
    pose.providerVersion, clock.id, clock.epoch, clock.unit, clock.semantics]);
}
function validPose(pose: IndoorPose): boolean {
  return !!pose && [pose.providerId, pose.frameId, pose.frameEpoch].every(id) &&
    finite(pose.xM) && finite(pose.yM) && (pose.upM === null || finite(pose.upM)) &&
    (pose.reportedErrorM === null || (finite(pose.reportedErrorM) && pose.reportedErrorM >= 0)) &&
    ["right-handed-up", "left-handed-up"].includes(pose.horizontalHandedness) &&
    pose.tracking === "tracking" && ["qualified", "conditional"].includes(pose.qualification) &&
    (pose.qualificationEvidenceId === null || id(pose.qualificationEvidenceId)) &&
    (pose.qualification !== "qualified" || id(pose.qualificationEvidenceId)) &&
    (pose.nativeBuildId === null || id(pose.nativeBuildId)) &&
    (pose.providerVersion === null || id(pose.providerVersion)) &&
    (pose.physicalFloorId == null || id(pose.physicalFloorId));
}

/**
 * Caller forwards actual provider events/control/fixes, never page-estimate or annotation coordinates.
 * This leaf does not replace engine admission. No source is promoted to physical or walking accuracy.
 * One anchor/watermark is retained; no future data, endpoint fitting, orientation or step classifier.
 */
export class IndoorTranslationDirection {
  private anchor: Sample | null = null;
  private last: Sample | null = null;
  private blockedKey: string | null = null;
  private paused = false;
  private readonly minDistance: number;
  private readonly maxGap: number;
  private readonly maxAge: number;
  constructor(options: TranslationDirectionOptions = {}) {
    this.minDistance = options.minDisplacementM ?? 0.25;
    this.maxGap = options.maxGapMs ?? 1000;
    this.maxAge = options.maxReceiptAgeMs ?? 1000;
    if (![this.minDistance, this.maxGap, this.maxAge].every(finite) || this.minDistance <= 0 ||
        this.minDistance > 100 || this.maxGap <= 0 || this.maxGap > 10_000 || this.maxAge < 0 || this.maxAge > 10_000) {
      throw new RangeError("invalid-translation-direction-options");
    }
  }
  private clear() { this.anchor = null; this.last = null; }
  private output(reason: string, current: Sample | null = null, from: Sample | null = null,
    direction: { x: number; y: number; distance: number; elapsed: number; error: number | null } | null = null): TranslationDirection {
    const frame = current && validPose(current.pose) ? Object.freeze({ providerId: current.pose.providerId,
      frameId: current.pose.frameId, frameEpoch: current.pose.frameEpoch,
      horizontalHandedness: current.pose.horizontalHandedness as "right-handed-up" | "left-handed-up" }) : null;
    return Object.freeze({ state: direction === null ? "unknown" : "conditional", reason,
      providerDirectionRad: direction === null ? null : Math.atan2(direction.y, direction.x),
      unitVector: direction === null ? null : Object.freeze({ x: direction.x / direction.distance, y: direction.y / direction.distance }),
      displacementM: direction?.distance ?? null, clockIntervalMs: direction?.elapsed ?? null,
      intervalBasis: direction === null ? null : current!.clock.semantics as "acquisition" | "receipt-only" | "prediction",
      reportedErrorSumM: direction?.error ?? null, frame, from: provenance(from), to: provenance(current),
      qualification: direction === null ? "unknown" : "conditional-device-translation",
      angularErrorRad: null, walkingHeadingRad: null, walkingState: "unknown", acquisitionFreshness: "unknown" });
  }
  observe(event: IndoorTrackingEvent, nowSessionMs: number): TranslationDirection {
    if (!event || !time(nowSessionMs) || !time(event.receivedSessionMs) || event.receivedSessionMs > nowSessionMs) {
      this.clear(); return this.output("invalid-receipt-or-query-time");
    }
    if (event.kind === "tracking-control") {
      this.clear(); this.paused = event.action !== "resume";
      return this.output(event.action === "resume" ? "resume-needs-new-positions" : "tracking-not-active");
    }
    if (event.kind === "confirm-location") { this.clear(); return this.output("physical-fix-resets-translation"); }
    if (event.kind === "signal-status" && ["vio", "camera", "depth"].includes(event.signal) && event.status !== "available") {
      this.clear(); return this.output("position-source-unavailable");
    }
    if (event.kind !== "provider-pose") return this.output("not-a-provider-position");
    if (this.paused) return this.output("tracking-not-active");
    if (!id(event.eventId) || !validClock(event.clock) || !validPose(event.pose)) {
      this.clear(); return this.output("invalid-or-unavailable-provider-position");
    }
    if (nowSessionMs - event.receivedSessionMs > this.maxAge) { this.clear(); return this.output("receipt-too-old-acquisition-unknown"); }
    const current: Sample = { eventId: event.eventId, receivedSessionMs: event.receivedSessionMs, clock: copyClock(event.clock),
      pose: { providerId: event.pose.providerId, frameId: event.pose.frameId, frameEpoch: event.pose.frameEpoch,
        horizontalHandedness: event.pose.horizontalHandedness, xM: event.pose.xM, yM: event.pose.yM,
        upM: event.pose.upM, reportedErrorM: event.pose.reportedErrorM, tracking: event.pose.tracking,
        qualification: event.pose.qualification, qualificationEvidenceId: event.pose.qualificationEvidenceId,
        nativeBuildId: event.pose.nativeBuildId, providerVersion: event.pose.providerVersion,
        physicalFloorId: event.pose.physicalFloorId ?? null, correlationGroups: [] }, key: key(event.pose, event.clock) };
    if (current.key === this.blockedKey) return this.output("source-clock-epoch-blocked", current);
    if (this.last && this.last.key === current.key) {
      if (interval(current.clock, this.last.clock) <= 0 || current.receivedSessionMs < this.last.receivedSessionMs || current.eventId === this.last.eventId) {
        this.blockedKey = current.key; this.clear(); return this.output("source-order-invalid", current);
      }
    }
    const previous = this.anchor;
    if (!previous || previous.key !== current.key) {
      this.anchor = current; this.last = current;
      return this.output("needs-two-current-frame-positions", current);
    }
    const elapsed = interval(current.clock, previous.clock);
    this.last = current;
    if (!finite(elapsed) || elapsed <= 0 || elapsed > this.maxGap || current.receivedSessionMs - previous.receivedSessionMs > this.maxGap) {
      this.anchor = current; return this.output("position-gap-reseeded", current);
    }
    const x = current.pose.xM - previous.pose.xM, y = current.pose.yM - previous.pose.yM;
    const distance = Math.hypot(x, y);
    if (!finite(distance)) { this.clear(); return this.output("nonfinite-displacement", current); }
    const error = current.pose.reportedErrorM === null || previous.pose.reportedErrorM === null ? null :
      current.pose.reportedErrorM + previous.pose.reportedErrorM;
    if (error !== null && !finite(error)) { this.clear(); return this.output("nonfinite-provider-error-sum", current); }
    if (distance < this.minDistance || (error !== null && distance <= error)) {
      return this.output("insufficient-translation-for-screening", current, previous);
    }
    this.anchor = current;
    return this.output("conditional-provider-frame-translation", current, previous, { x, y, distance, elapsed, error });
  }
}
