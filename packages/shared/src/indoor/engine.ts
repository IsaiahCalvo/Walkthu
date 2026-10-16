import { correctIndoorTranslation, indoorFinite, indoorId, projectIndoorPose,
  registerIndoorTiePoints, sameIndoorPage, validIndoorPage, type IndoorTiePoint } from "./registration";
import type { IndoorClock, IndoorDecision, IndoorEnvelope, IndoorFix, IndoorPose,
  IndoorRegistration, IndoorSignal, IndoorTrackingEvent, IndoorTrackingSnapshot } from "./types";

type PoseSample = { pose: IndoorPose; envelope: IndoorEnvelope; key: string; upAtFixM: number | null };
type PressureSample = { value: number; envelope: IndoorEnvelope; providerId: string };
type Settings = {
  allowConditionalProviders: boolean;
  /** WebXR display predictions remain conditional and cannot enter before their target time. */
  allowPredictedProviderPoses: boolean;
  /** Conditional display poses with unavailable source time; receipt age is not acquisition age. */
  allowReceiptTimedProviderPoses: boolean;
  maxPredictionLeadMs: number;
  maxPoseAgeMs: number;
  maxClockErrorMs: number;
  maxPressureAgeMs: number;
  verticalChangeM: number;
  disagreementM: number;
};
const DEFAULTS: Settings = { allowConditionalProviders: false, allowPredictedProviderPoses: false, allowReceiptTimedProviderPoses: false,
  maxPredictionLeadMs: 100, maxPoseAgeMs: 1000,
  maxClockErrorMs: 100, maxPressureAgeMs: 3000, verticalChangeM: 1.5, disagreementM: 5 };
const SIGNALS: readonly IndoorSignal[] = ["acceleration", "gyroscope", "magnetic", "pressure", "steps",
  "location", "wifi", "ble", "ranging", "camera", "vio", "depth"];
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const clockCopy = (clock: IndoorClock): IndoorClock => ({ id: clock.id, epoch: clock.epoch,
  value: clock.value, unit: clock.unit, semantics: clock.semantics,
  mappedSessionMs: clock.mappedSessionMs, mappingErrorMs: clock.mappingErrorMs });
const envelopeCopy = (event: IndoorEnvelope): IndoorEnvelope => ({ eventId: event.eventId,
  receivedSessionMs: event.receivedSessionMs, clock: clockCopy(event.clock) });
const pageCopy = (page: IndoorFix["page"]): IndoorFix["page"] => ({ documentId: page.documentId,
  assetId: page.assetId, pageIndex: page.pageIndex, xPct: page.xPct, yPct: page.yPct,
  width: page.width, height: page.height });
const poseCopy = (pose: IndoorPose): IndoorPose => ({ providerId: pose.providerId, frameId: pose.frameId,
  frameEpoch: pose.frameEpoch, horizontalHandedness: pose.horizontalHandedness,
  xM: pose.xM, yM: pose.yM, upM: pose.upM,
  reportedErrorM: pose.reportedErrorM, tracking: pose.tracking, qualification: pose.qualification,
  qualificationEvidenceId: pose.qualificationEvidenceId, nativeBuildId: pose.nativeBuildId,
  providerVersion: pose.providerVersion, correlationGroups: [...pose.correlationGroups],
  physicalFloorId: pose.physicalFloorId ?? null });

function validClock(clock: IndoorClock): boolean {
  return !!clock && indoorId(clock.id) && indoorId(clock.epoch) &&
    ["s", "ms", "ns", "unix-ms", "sample-index", "unknown"].includes(clock.unit) &&
    ["acquisition", "receipt-only", "nominal-index", "prediction"].includes(clock.semantics) &&
    (clock.value === null || indoorFinite(clock.value) || (typeof clock.value === "string" && /^-?\d+(\.\d+)?$/.test(clock.value))) &&
    (clock.unit !== "ns" || clock.value === null || (typeof clock.value === "number" ? Number.isSafeInteger(clock.value) : /^-?\d+$/.test(clock.value))) &&
    (clock.mappedSessionMs === null || (indoorFinite(clock.mappedSessionMs) && clock.mappedSessionMs >= 0)) &&
    (clock.mappingErrorMs === null || (indoorFinite(clock.mappingErrorMs) && clock.mappingErrorMs >= 0));
}

function validEnvelope(event: IndoorEnvelope): boolean {
  return !!event && indoorId(event.eventId) && indoorFinite(event.receivedSessionMs) &&
    event.receivedSessionMs >= 0 && validClock(event.clock);
}

function poseKey(pose: IndoorPose, clock: IndoorClock) {
  return JSON.stringify([pose.providerId, pose.frameId, pose.frameEpoch, pose.horizontalHandedness,
    pose.qualification, pose.qualificationEvidenceId, pose.nativeBuildId, pose.providerVersion, clock.id, clock.epoch, clock.unit, clock.semantics]);
}

function validPose(pose: IndoorPose): boolean {
  return !!pose && [pose.providerId, pose.frameId, pose.frameEpoch].every(indoorId) &&
    [pose.xM, pose.yM].every(indoorFinite) && (pose.upM === null || indoorFinite(pose.upM)) &&
    ["right-handed-up", "left-handed-up", "unknown"].includes(pose.horizontalHandedness) &&
    (pose.reportedErrorM === null || (indoorFinite(pose.reportedErrorM) && pose.reportedErrorM >= 0)) &&
    ["tracking", "limited", "lost"].includes(pose.tracking) &&
    ["qualified", "conditional", "unknown"].includes(pose.qualification) &&
    (pose.qualificationEvidenceId === null || indoorId(pose.qualificationEvidenceId)) &&
    (pose.qualification !== "qualified" || indoorId(pose.qualificationEvidenceId)) &&
    (pose.nativeBuildId === null || indoorId(pose.nativeBuildId)) &&
    (pose.providerVersion === null || indoorId(pose.providerVersion)) &&
    Array.isArray(pose.correlationGroups) && pose.correlationGroups.every(indoorId) &&
    (pose.physicalFloorId == null || indoorId(pose.physicalFloorId));
}

/** Live causal provider pipeline. Raw IMU/yaw, plan browsing and equipment are not position fixes. */
export class IndoorTrackingEngine {
  private readonly settings: Settings;
  private readonly poses = new Map<string, PoseSample>();
  private readonly predictions = new Map<string, PoseSample[]>();
  private readonly registrations = new Map<string, IndoorRegistration>();
  private readonly ties = new Map<string, IndoorTiePoint>();
  private readonly currentAssets = new Map<string, string>();
  private readonly sourceWatermarks = new Map<string, number | bigint>();
  private readonly seenIds = new Set<string>();
  private readonly recentIds: string[] = [];
  private readonly signals: IndoorTrackingSnapshot["signalStatus"] = {};
  private fix: IndoorFix | null = null;
  private pressure: PressureSample | null = null;
  private pressureBaseline: PressureSample | null = null;
  private lastReceiptMs = 0;
  private mode: IndoorTrackingSnapshot["mode"] = "tracking";
  private floorLost = false;
  private reason = "no-location-fix";
  private accepted = 0;
  private rejected = 0;

  constructor(readonly sessionId: string, settings: Partial<Settings> = {}) {
    if (!indoorId(sessionId)) throw new TypeError("A tracking session ID is required");
    this.settings = { ...DEFAULTS, ...settings };
    if (typeof this.settings.allowConditionalProviders !== "boolean" ||
        typeof this.settings.allowPredictedProviderPoses !== "boolean" ||
        typeof this.settings.allowReceiptTimedProviderPoses !== "boolean" ||
        Object.entries(this.settings).some(([key, value]) =>
          !["allowConditionalProviders", "allowPredictedProviderPoses", "allowReceiptTimedProviderPoses"].includes(key) &&
          (!indoorFinite(value) || value <= 0))) throw new TypeError("Invalid tracking settings");
  }

  private mapped(envelope: IndoorEnvelope, nowMs: number, maxAgeMs: number): boolean {
    const clock = envelope.clock;
    return clock.semantics === "acquisition" && clock.value !== null && clock.mappedSessionMs !== null &&
      clock.mappingErrorMs !== null && clock.mappingErrorMs <= this.settings.maxClockErrorMs &&
      clock.mappedSessionMs <= envelope.receivedSessionMs + clock.mappingErrorMs &&
      clock.mappedSessionMs + clock.mappingErrorMs <= nowMs &&
      nowMs - clock.mappedSessionMs + clock.mappingErrorMs <= maxAgeMs &&
      envelope.receivedSessionMs <= nowMs;
  }

  private promotePredictions(nowMs: number) {
    for (const [providerId, pending] of this.predictions) {
      const mature = pending.filter(sample => sample.envelope.clock.mappedSessionMs! +
        sample.envelope.clock.mappingErrorMs! <= nowMs);
      const future = pending.filter(sample => !mature.includes(sample));
      for (const sample of mature) {
        const prior = this.poses.get(providerId);
        const baseline = prior?.key === sample.key ? prior.upAtFixM : null;
        sample.upAtFixM = baseline;
        // Check every mature transition, including an excursion followed by return.
        // Evidence targeting before an explicit current fix cannot invalidate that later fix.
        if (this.mode === "tracking" && this.fix && sample.envelope.clock.mappedSessionMs! > this.fix.atSessionMs &&
            ((sample.pose.physicalFloorId && sample.pose.physicalFloorId !== this.fix.physicalFloorId) ||
              (baseline !== null && sample.pose.upM !== null &&
                Math.abs(sample.pose.upM - baseline) >= this.settings.verticalChangeM))) this.floorLost = true;
        if (!prior || prior.key !== sample.key || sample.envelope.clock.mappedSessionMs! >
            prior.envelope.clock.mappedSessionMs!) this.poses.set(providerId, sample);
      }
      if (future.length) this.predictions.set(providerId, future);
      else this.predictions.delete(providerId);
    }
  }

  private eligible(sample: PoseSample, nowMs: number): boolean {
    const clock = sample.envelope.clock;
    const predicted = this.settings.allowPredictedProviderPoses && this.settings.allowConditionalProviders &&
      sample.pose.qualification === "conditional" && clock.semantics === "prediction" &&
      clock.value !== null && clock.mappedSessionMs !== null && clock.mappingErrorMs !== null &&
      clock.mappingErrorMs <= this.settings.maxClockErrorMs &&
      clock.mappedSessionMs + clock.mappingErrorMs <= nowMs &&
      nowMs - clock.mappedSessionMs + clock.mappingErrorMs <= this.settings.maxPoseAgeMs &&
      sample.envelope.receivedSessionMs <= nowMs;
    const receiptTimed = this.settings.allowReceiptTimedProviderPoses && this.settings.allowConditionalProviders &&
      sample.pose.qualification === "conditional" && clock.semantics === "receipt-only" &&
      clock.value !== null && clock.mappedSessionMs === null && clock.mappingErrorMs === null &&
      sample.envelope.receivedSessionMs <= nowMs &&
      nowMs - sample.envelope.receivedSessionMs <= this.settings.maxPoseAgeMs;
    return sample.pose.tracking === "tracking" &&
      (sample.pose.qualification === "qualified" ||
        (this.settings.allowConditionalProviders && sample.pose.qualification === "conditional")) &&
      (this.mapped(sample.envelope, nowMs, this.settings.maxPoseAgeMs) || predicted || receiptTimed);
  }

  private pressureHeight(nowMs: number): IndoorTrackingSnapshot["pressureHint"] {
    const a = this.pressureBaseline;
    const b = this.pressure;
    if (!a || !b || !this.fix || a.providerId !== b.providerId ||
        a.envelope.clock.id !== b.envelope.clock.id || a.envelope.clock.epoch !== b.envelope.clock.epoch ||
        a.envelope.clock.unit !== b.envelope.clock.unit ||
        !this.mapped(b.envelope, nowMs, this.settings.maxPressureAgeMs)) return null;
    const relativeHeightM = 44330 * (1 - (b.value / a.value) ** 0.1903);
    return indoorFinite(relativeHeightM) ? { relativeHeightM, referenceFixId: this.fix.eventId,
      model: "standard-atmosphere-relative-height-not-floor-truth" } : null;
  }

  private receipt(event: Partial<IndoorTrackingEvent>, accepted: boolean, reason: string): IndoorDecision {
    if (accepted) this.accepted++; else this.rejected++;
    return { accepted, reason, eventId: indoorId(event.eventId) ? event.eventId : null,
      receivedSessionMs: indoorFinite(event.receivedSessionMs) ? event.receivedSessionMs : null,
      clock: event.clock && validClock(event.clock) ? clockCopy(event.clock) : null };
  }

  private sourceOrder(envelope: IndoorEnvelope, stream: string): boolean {
    const clock = envelope.clock;
    if (clock.value === null) return true;
    const key = JSON.stringify([stream, clock.id, clock.epoch, clock.unit]);
    let value: number | bigint;
    try { value = clock.unit === "ns" ? BigInt(clock.value) : Number(clock.value); }
    catch { return false; }
    if (typeof value === "number" && !indoorFinite(value)) return false;
    const previous = this.sourceWatermarks.get(key);
    if (previous !== undefined && value <= previous) return false;
    this.sourceWatermarks.set(key, value);
    return true;
  }

  /** Retain the caller's raw event separately; rejection receipts do not erase it. */
  accept(input: unknown): IndoorDecision {
    if (!input || typeof input !== "object") return this.receipt({}, false, "invalid-event");
    const event = input as IndoorTrackingEvent;
    if (!validEnvelope(event)) return this.receipt(event, false, "invalid-clock-envelope");
    if (event.clock.semantics !== "prediction" && event.clock.mappedSessionMs !== null && event.clock.mappingErrorMs !== null &&
        event.clock.mappedSessionMs > event.receivedSessionMs + event.clock.mappingErrorMs) {
      return this.receipt(event, false, "acquisition-after-receipt-outside-clock-error");
    }
    if (this.seenIds.has(event.eventId)) return this.receipt(event, false, "duplicate-event");
    if (event.receivedSessionMs < this.lastReceiptMs) return this.receipt(event, false, "out-of-order-receipt");
    if (this.mode === "stopped") return this.receipt(event, false, "session-stopped");
    let failure: string | null = null;
    switch (event.kind) {
      case "confirm-location": {
        if (!validIndoorPage(event.page) || (event.physicalFloorId !== null && !indoorId(event.physicalFloorId))) {
          failure = "invalid-current-location-fix"; break;
        }
        const knownAsset = this.currentAssets.get(event.page.documentId);
        if (knownAsset && knownAsset !== event.page.assetId) { failure = "fix-asset-revision-mismatch"; break; }
        this.promotePredictions(event.receivedSessionMs);
        // A later present-location confirmation supersedes still-uncertain old display targets.
        for (const [providerId, pending] of this.predictions) {
          const later = pending.filter(sample => sample.envelope.clock.mappedSessionMs! > event.receivedSessionMs);
          if (later.length) this.predictions.set(providerId, later); else this.predictions.delete(providerId);
        }
        this.currentAssets.set(event.page.documentId, event.page.assetId);
        this.fix = { eventId: event.eventId, atSessionMs: event.receivedSessionMs,
          physicalFloorId: event.physicalFloorId, page: pageCopy(event.page), clock: clockCopy(event.clock) };
        this.floorLost = false;
        this.pressureBaseline = this.pressure && this.mapped(this.pressure.envelope,
          event.receivedSessionMs, this.settings.maxPressureAgeMs) ? copy(this.pressure) : null;
        for (const sample of this.poses.values()) {
          if (!this.eligible(sample, event.receivedSessionMs) || sample.pose.horizontalHandedness === "unknown" ||
              (sample.pose.physicalFloorId && sample.pose.physicalFloorId !== event.physicalFloorId)) {
            this.registrations.delete(sample.key); this.ties.delete(sample.key); sample.upAtFixM = null;
            continue;
          }
          const point: IndoorTiePoint = { fixEventId: event.eventId, physicalFloorId: event.physicalFloorId,
            page: pageCopy(event.page), providerKey: sample.key, xM: sample.pose.xM, yM: sample.pose.yM,
            providerYSign: sample.pose.horizontalHandedness === "right-handed-up" ? -1 : 1 };
          const prior = this.registrations.get(sample.key);
          const corrected = prior ? correctIndoorTranslation(prior, point) : null;
          const first = this.ties.get(sample.key);
          const registration = corrected ?? (first ? registerIndoorTiePoints(first, point) : null);
          if (registration) this.registrations.set(sample.key, registration);
          else this.registrations.delete(sample.key);
          this.ties.set(sample.key, point);
          sample.upAtFixM = sample.pose.upM;
        }
        this.reason = "explicit-current-location-confirmed";
        break;
      }
      case "provider-pose": {
        if (!validPose(event.pose)) { failure = "invalid-provider-pose"; break; }
        const prediction = event.clock.semantics === "prediction";
        if (prediction && this.settings.allowPredictedProviderPoses &&
            (event.pose.qualification !== "conditional" || event.clock.mappedSessionMs === null ||
              event.clock.mappingErrorMs === null || event.clock.mappingErrorMs > this.settings.maxClockErrorMs ||
              event.clock.mappedSessionMs - event.receivedSessionMs > this.settings.maxPredictionLeadMs)) {
          failure = "invalid-conditional-provider-prediction"; break;
        }
        this.promotePredictions(event.receivedSessionMs);
        const key = poseKey(event.pose, event.clock);
        const pendingTail = this.predictions.get(event.pose.providerId)?.at(-1);
        const current = this.poses.get(event.pose.providerId);
        const latestPrediction = !pendingTail || (current && current.envelope.clock.mappedSessionMs! >
          pendingTail.envelope.clock.mappedSessionMs!) ? current : pendingTail;
        if (prediction && this.settings.allowPredictedProviderPoses && latestPrediction?.key === key &&
            latestPrediction.envelope.clock.mappedSessionMs !== null && event.clock.mappedSessionMs! <=
              latestPrediction.envelope.clock.mappedSessionMs) {
          failure = "nonincreasing-predicted-target-time"; break;
        }
        if (!this.sourceOrder(event, `pose:${event.pose.providerId}`)) {
          failure = "nonincreasing-provider-source-time"; break;
        }
        const prior = this.poses.get(event.pose.providerId);
        const pending = this.predictions.get(event.pose.providerId);
        if ((prior && prior.key !== key) || (pending?.length && pending[0].key !== key) ||
            event.pose.tracking !== "tracking" || !prediction) this.predictions.delete(event.pose.providerId);
        if (prior && (prior.key !== key || event.pose.tracking !== "tracking")) {
          this.registrations.delete(prior.key); this.ties.delete(prior.key);
          this.poses.delete(event.pose.providerId);
        }
        const sample: PoseSample = { pose: poseCopy(event.pose), envelope: envelopeCopy(event), key,
          upAtFixM: prior?.key === key ? prior.upAtFixM : null };
        if (prediction && this.settings.allowPredictedProviderPoses && event.pose.tracking === "tracking") {
          const queue = this.predictions.get(event.pose.providerId) ?? [];
          queue.push(sample);
          // A bounded future queue cannot retain unlimited source observations.
          if (queue.length > 64) queue.shift();
          this.predictions.set(event.pose.providerId, queue);
          this.promotePredictions(event.receivedSessionMs);
        } else this.poses.set(event.pose.providerId, sample);
        if (this.eligible(sample, event.receivedSessionMs) && sample.upAtFixM !== null &&
            sample.pose.upM !== null && Math.abs(sample.pose.upM - sample.upAtFixM) >= this.settings.verticalChangeM) {
          this.floorLost = true;
        }
        if (this.eligible(sample, event.receivedSessionMs) && this.fix?.physicalFloorId &&
            sample.pose.physicalFloorId && sample.pose.physicalFloorId !== this.fix.physicalFloorId) this.floorLost = true;
        this.reason = event.pose.tracking === "tracking" ? "provider-pose-received" : "provider-tracking-lost";
        break;
      }
      case "pressure": {
        if (!indoorId(event.providerId) || !indoorFinite(event.pressurePa) || event.pressurePa <= 0) {
          failure = "invalid-pressure"; break;
        }
        if (!this.sourceOrder(event, `pressure:${event.providerId}`)) {
          failure = "nonincreasing-pressure-source-time"; break;
        }
        if (this.pressure && (this.pressure.providerId !== event.providerId ||
            this.pressure.envelope.clock.id !== event.clock.id || this.pressure.envelope.clock.epoch !== event.clock.epoch ||
            this.pressure.envelope.clock.unit !== event.clock.unit)) this.pressureBaseline = null;
        this.pressure = { value: event.pressurePa, envelope: envelopeCopy(event), providerId: event.providerId };
        const height = this.pressureHeight(event.receivedSessionMs);
        if (height && Math.abs(height.relativeHeightM) >= this.settings.verticalChangeM) this.floorLost = true;
        break;
      }
      case "signal-status": {
        if (!SIGNALS.includes(event.signal) || !["available", "unknown", "denied", "failed", "unsupported"].includes(event.status) ||
            !indoorId(event.reason)) { failure = "invalid-signal-status"; break; }
        this.signals[event.signal] = { status: event.status, reason: event.reason };
        break;
      }
      case "tracking-control": {
        if (!["pause", "resume", "stop"].includes(event.action)) { failure = "invalid-control"; break; }
        this.mode = event.action === "pause" ? "paused" : event.action === "stop" ? "stopped" : "tracking";
        // Pause is a capture gap, never evidence that the person remained stationary.
        this.poses.clear(); this.predictions.clear(); this.ties.clear(); this.registrations.clear();
        this.pressureBaseline = null; this.floorLost = true;
        this.reason = event.action === "resume" ? "current-location-reconfirmation-needed" : `tracking-${this.mode}`;
        break;
      }
      case "plan-asset-current": {
        if (!indoorId(event.documentId) || !indoorId(event.assetId)) { failure = "invalid-asset-revision"; break; }
        this.currentAssets.set(event.documentId, event.assetId);
        for (const [key, registration] of this.registrations) {
          if (registration.documentId === event.documentId && registration.assetId !== event.assetId) this.registrations.delete(key);
        }
        for (const [key, tie] of this.ties) {
          if (tie.page.documentId === event.documentId && tie.page.assetId !== event.assetId) this.ties.delete(key);
        }
        break;
      }
      default: failure = "unsupported-event-kind";
    }
    if (failure) return this.receipt(event, false, failure);
    this.lastReceiptMs = event.receivedSessionMs;
    this.seenIds.add(event.eventId); this.recentIds.push(event.eventId);
    if (this.recentIds.length > 4096) this.seenIds.delete(this.recentIds.shift()!);
    return this.receipt(event, true, "accepted");
  }

  snapshot(nowMs = this.lastReceiptMs): IndoorTrackingSnapshot {
    if (indoorFinite(nowMs) && nowMs >= this.lastReceiptMs) this.promotePredictions(nowMs);
    const available = [...this.poses.values()].filter(sample => this.eligible(sample, nowMs));
    const pressureHint = this.pressureHeight(nowMs);
    // A sample can become time-eligible after receipt as its clock-error interval matures.
    // Re-evaluate vertical evidence then; a read must not expose a wrong-floor point meanwhile.
    if (indoorFinite(nowMs) && nowMs >= this.lastReceiptMs && this.mode === "tracking" && this.fix &&
        (available.some(sample =>
          (sample.pose.physicalFloorId && sample.pose.physicalFloorId !== this.fix!.physicalFloorId) ||
          (sample.upAtFixM !== null && sample.pose.upM !== null &&
            Math.abs(sample.pose.upM - sample.upAtFixM) >= this.settings.verticalChangeM)) ||
          (pressureHint && Math.abs(pressureHint.relativeHeightM) >= this.settings.verticalChangeM))) this.floorLost = true;
    available.sort((a, b) => Number(b.pose.qualification === "qualified") - Number(a.pose.qualification === "qualified") ||
      (a.pose.reportedErrorM ?? Infinity) - (b.pose.reportedErrorM ?? Infinity) ||
      a.pose.providerId.localeCompare(b.pose.providerId));
    const base: IndoorTrackingSnapshot = {
      sessionId: this.sessionId, atSessionMs: indoorFinite(nowMs) ? nowMs : this.lastReceiptMs,
      mode: this.mode, state: this.fix ? "awaiting-provider" : "no-fix", reason: this.reason,
      registrationProgress: "source-unavailable",
      lastConfirmedFix: this.fix ? copy(this.fix) : null, physicalFloorId: null, floorStatus: "unknown",
      localPose: null, pageEstimate: null, pressureHint, uncertainty: "unknown",
      signalStatus: copy(this.signals), availableProviderIds: available.map(sample => sample.pose.providerId),
      agreeingProviderIds: [], acceptedEvents: this.accepted, rejectedEvents: this.rejected,
    };
    if (!indoorFinite(nowMs) || nowMs < this.lastReceiptMs) return { ...base, state: "lost", reason: "invalid-live-query-time" };
    if (this.mode !== "tracking") return { ...base, state: "lost", reason: `tracking-${this.mode}` };
    const registerable = available.filter(sample => sample.pose.horizontalHandedness !== "unknown" &&
      (sample.pose.physicalFloorId || sample.pose.upM !== null));
    const firstFixProgress = registerable.length ? "needs-first-fix" : "source-unavailable";
    if (!this.fix) return { ...base, registrationProgress: firstFixProgress };
    if (this.floorLost) return { ...base, state: "lost", reason: "physical-floor-reconfirmation-needed",
      registrationProgress: firstFixProgress };
    if (nowMs - this.fix.atSessionMs <= this.settings.maxPoseAgeMs) {
      base.physicalFloorId = this.fix.physicalFloorId; base.floorStatus = "confirmed-at-fix";
    }
    const local = available[0];
    if (!local) return { ...base, reason: "no-fresh-qualified-provider-pose" };
    base.localPose = { ...copy(local.pose), eventId: local.envelope.eventId,
      atSessionMs: local.envelope.clock.mappedSessionMs ?? local.envelope.receivedSessionMs,
      timeBasis: local.envelope.clock.semantics as "acquisition" | "prediction" | "receipt-only", clock: copy(local.envelope.clock) };
    const candidates = available.flatMap(sample => {
      const registration = this.registrations.get(sample.key);
      if (!registration || this.currentAssets.get(registration.documentId) !== registration.assetId) return [];
      const point = projectIndoorPose(registration, sample.pose.xM, sample.pose.yM);
      const hasFloorContinuity = sample.pose.physicalFloorId ? sample.pose.physicalFloorId === registration.physicalFloorId :
        (sample.pose.upM !== null && sample.upAtFixM !== null);
      return point && hasFloorContinuity && registration.physicalFloorId === this.fix!.physicalFloorId ?
        [{ sample, registration, point }] : [];
    });
    const selected = candidates[0];
    if (!selected) {
      const fix = this.fix;
      const currentTie = registerable.some(sample => {
        const tie = this.ties.get(sample.key);
        return tie && tie.fixEventId === fix.eventId && tie.providerKey === sample.key &&
          sameIndoorPage(tie.page, fix.page) && indoorId(tie.physicalFloorId) &&
          tie.physicalFloorId === fix.physicalFloorId && this.currentAssets.get(tie.page.documentId) === tie.page.assetId &&
          (sample.pose.physicalFloorId ? sample.pose.physicalFloorId === tie.physicalFloorId :
            sample.pose.upM !== null && sample.upAtFixM !== null);
      });
      return { ...base, state: "awaiting-registration", reason: "two-current-location-fixes-and-floor-continuity-required",
        registrationProgress: currentTie ? "needs-separated-fix" : firstFixProgress };
    }
    base.localPose = { ...copy(selected.sample.pose), eventId: selected.sample.envelope.eventId,
      atSessionMs: selected.sample.envelope.clock.mappedSessionMs ?? selected.sample.envelope.receivedSessionMs,
      timeBasis: selected.sample.envelope.clock.semantics as "acquisition" | "prediction" | "receipt-only", clock: copy(selected.sample.envelope.clock) };
    for (const other of candidates.slice(1)) {
      if (other.registration.documentId !== selected.registration.documentId ||
          other.registration.assetId !== selected.registration.assetId ||
          other.registration.pageIndex !== selected.registration.pageIndex) continue;
      const dx = (other.point.xPct - selected.point.xPct) * selected.registration.width;
      const dy = (other.point.yPct - selected.point.yPct) * selected.registration.height;
      const disagreement = Math.hypot(dx, dy) / Math.hypot(selected.registration.a, selected.registration.b);
      const errorSum = (selected.sample.pose.reportedErrorM ?? 0) + (other.sample.pose.reportedErrorM ?? 0);
      if (!indoorFinite(errorSum)) return { ...base, state: "lost", reason: "provider-uncertainty-overflow" };
      const gate = Math.max(this.settings.disagreementM, errorSum);
      if (!indoorFinite(disagreement) || disagreement > gate) return { ...base, state: "lost", reason: "registered-providers-disagree" };
      base.agreeingProviderIds = [...base.agreeingProviderIds, other.sample.pose.providerId];
    }
    base.physicalFloorId = selected.registration.physicalFloorId; base.floorStatus = "conditional-continuity";
    base.uncertainty = selected.sample.pose.reportedErrorM === null ? "unknown" : "provider-reported-not-calibrated";
    const { inside, ...point } = selected.point;
    return { ...base, state: inside ? "estimated" : "outside-sheet", reason: "conditional-two-fix-plan-registration",
      registrationProgress: "registered",
      pageEstimate: { ...point, registration: copy(selected.registration),
        reportedProviderErrorM: selected.sample.pose.reportedErrorM } };
  }
}
