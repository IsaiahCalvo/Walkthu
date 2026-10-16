// SPDX-License-Identifier: MIT
import type { IndoorTrackingEvent } from "@walkthrough/shared";

type Vector = readonly [number, number, number];
type Quaternion = readonly [number, number, number, number];
type Transform = Readonly<{ translation: Vector; quaternionXyzw: Quaternion }>;
export type ArcoreRawObservation = Readonly<{
  source: "walkthu-arcore-pose-v1";
  sessionEpoch: string; referenceEpoch: string; sameFrameWorldScope: string;
  sourceTimestampNs: string; sourceClock: "arcore-frame-api-undefined-timebase";
  androidCameraTimestampNs: string; receiptElapsedRealtimeNs: string;
  validTrackedUpdateOrdinal: string; transportSkippedValidPoseUpdates: string;
  poseTimeMeaning: "center-of-exposure-center-image-row"; poseVsFrameTimestampOffsetNs: null;
  frameConvention: "right-handed-camera-X-right-Y-up-minus-Z-forward";
  referenceAxes: "ARCore-world-axes-at-reference-creation"; units: "api-metres";
  worldFromCamera: Transform; worldFromReferenceAnchor: Transform; referenceAnchorFromCamera: Transform;
  declaredClientArtifact: string; nativeBuildIdentity: null;
  estimatorAdmission: false; hardwareQualified: false;
  physicalUp: null; clockMapping: null; geometricAccuracyBoundMetres: null;
  currentSdkUpCandidate: Vector | null;
  sdkPlaneEvidence: Readonly<{ state: string | null; incomplete: boolean | null; visited: number | null;
    referenceAnchorUpCandidate: Vector | null; referenceAnchorNormals: readonly Vector[] | null }>;
  consumerReceiptSessionMs: number;
}>;
export type ArcoreConsumerResult = Readonly<{
  state: "conditional" | "unknown" | "failed";
  reason: string;
  raw: ArcoreRawObservation | null;
  event: IndoorTrackingEvent;
  backendConsumed: null;
  physicalAccuracy: null;
  projectionEvidence: Readonly<{ basis: "conditional-sdk-upward-plane-assumption"; currentFrameUpReported: boolean;
    lastUpSourceTimestampNs: string; lastUpReceiptSessionMs: number; maximumHoldMs: 500 }> | null;
}>;
const object = (v: unknown): Record<string, unknown> | null => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const id = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 256;
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const integerVisited = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= 32;
const ns = (v: unknown): v is string => typeof v === "string" && /^(0|[1-9][0-9]{0,18})$/.test(v) && BigInt(v) <= 9223372036854775807n;
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function vector(v: unknown): Vector | null {
  return Array.isArray(v) && v.length === 3 && v.every(finite) ? Object.freeze([v[0], v[1], v[2]]) : null;
}
function normalized(v: Vector): Vector | null {
  const length = Math.sqrt(dot(v, v));
  return length >= .999 && length <= 1.001 ? Object.freeze(v.map(n => n / length)) as unknown as Vector : null;
}
function transform(v: unknown): Transform | null {
  const obj = object(v), translation = vector(obj?.translation), q = obj?.quaternionXyzw;
  if (!translation || !Array.isArray(q) || q.length !== 4 || !q.every(finite) || Math.abs(Math.hypot(...q) - 1) > .001) return null;
  return Object.freeze({ translation, quaternionXyzw: Object.freeze([...q]) as unknown as Quaternion });
}
function rotate(q: Quaternion, v: Vector): Vector {
  const axis: Vector = [q[0], q[1], q[2]], uv = cross(axis, v), uuv = cross(axis, uv);
  return [v[0] + 2 * (q[3] * uv[0] + uuv[0]), v[1] + 2 * (q[3] * uv[1] + uuv[1]), v[2] + 2 * (q[3] * uv[2] + uuv[2])];
}
function consistent(a: Transform, b: Transform, relative: Transform) {
  const r = rotate(b.quaternionXyzw, relative.translation);
  if (r.some((v, i) => Math.abs(v + b.translation[i] - a.translation[i]) > .0001)) return false;
  const p = b.quaternionXyzw, q = relative.quaternionXyzw;
  const composed: Quaternion = [p[3]*q[0]+p[0]*q[3]+p[1]*q[2]-p[2]*q[1], p[3]*q[1]-p[0]*q[2]+p[1]*q[3]+p[2]*q[0], p[3]*q[2]+p[0]*q[1]-p[1]*q[0]+p[2]*q[3], p[3]*q[3]-p[0]*q[0]-p[1]*q[1]-p[2]*q[2]];
  const target = a.quaternionXyzw;
  return Math.min(Math.hypot(...composed.map((v,i) => v-target[i])), Math.hypot(...composed.map((v,i) => v+target[i]))) <= .0001;
}
function sdkUp(v: unknown): Vector | null {
  const p = object(v);
  if (p?.state !== "conditional-sdk-upward-plane-normal" || p.scope !== "this-frame-updated-trackables-only" || p.incomplete !== false ||
    !Number.isSafeInteger(p.visited) || (p.visited as number) < 1 || (p.visited as number) > 32 || p.agreementGateDegrees !== 1 ||
    p.physicalGravityAccuracy !== null || !Array.isArray(p.planes) || p.planes.length < 1 || p.planes.length > 8) return null;
  const candidateRaw = vector(p.referenceAnchorUpCandidate), candidate = candidateRaw && normalized(candidateRaw);
  if (!candidate) return null;
  for (const item of p.planes) {
    const plane = object(item), normalRaw = vector(plane?.referenceAnchorNormal), normal = normalRaw && normalized(normalRaw);
    if (!plane || plane.type !== "HORIZONTAL_UPWARD_FACING" || plane.trackingState !== "TRACKING" || !normal || dot(candidate, normal) < Math.cos(Math.PI/180)) return null;
  }
  return candidate;
}
function ownEvent(event: IndoorTrackingEvent): IndoorTrackingEvent {
  Object.freeze(event.clock);
  if (event.kind === "provider-pose") { Object.freeze(event.pose.correlationGroups); Object.freeze(event.pose); }
  return Object.freeze(event);
}

/** Stateful, one-current-frame adapter. Conditional planar coordinates are an opt-in SDK-plane assumption,
 * not a physical gravity measurement, acquisition clock, calibrated error, or OSS estimator result.
 */
export class ArcorePoseConsumer {
  private serial = 0;
  private sourceEpoch: string | null = null;
  private referenceEpoch: string | null = null;
  private lastStamp: bigint | null = null;
  private lastOrdinal: bigint | null = null;
  private lastReceipt = -Infinity;
  private basis: { x: Vector; y: Vector; up: Vector; epoch: number; upSourceNs: bigint; upReceiptMs: number } | null = null;
  private basisEpoch = 0;
  private lastFrame: string | null = null;
  private activeSession: string | null = null;
  constructor(private readonly consumerEpoch: string, private readonly allowConditionalSdkPlane: boolean) {
    if (!id(consumerEpoch)) throw new TypeError("A consumer epoch is required");
  }
  begin(sessionEpoch: string) {
    if (!id(sessionEpoch)) throw new TypeError("A native session epoch is required");
    this.activeSession = sessionEpoch; this.sourceEpoch = null; this.referenceEpoch = null;
    this.lastStamp = null; this.lastOrdinal = null; this.basis = null;
  }
  private envelope(receipt: number, live: boolean) {
    if (this.serial === Number.MAX_SAFE_INTEGER) throw new RangeError("Consumer event ordinal exhausted");
    return { eventId: `${this.consumerEpoch}:${++this.serial}`, receivedSessionMs: receipt,
      clock: { id: "arcore-js-receipt", epoch: this.consumerEpoch, value: live ? receipt : null,
        unit: "ms" as const, semantics: "receipt-only" as const, mappedSessionMs: null, mappingErrorMs: null } };
  }
  invalidate(receipt: number, reason: string, state: "unknown" | "failed" = "unknown", raw: ArcoreRawObservation | null = null): ArcoreConsumerResult {
    if (!finite(receipt) || receipt < 0) throw new TypeError("A finite host session receipt is required");
    this.basis = null;
    // A receipt-only null-order lifecycle event invalidates stale poses even if source time rolls back.
    const event: IndoorTrackingEvent = this.lastFrame ? { ...this.envelope(receipt, false), kind: "provider-pose", pose: {
      providerId: "android-arcore-conditional", frameId: this.lastFrame, frameEpoch: this.consumerEpoch,
      horizontalHandedness: "unknown", xM: 0, yM: 0, upM: null, reportedErrorM: null,
      tracking: "lost", qualification: "unknown", qualificationEvidenceId: null, nativeBuildId: null,
      providerVersion: null, correlationGroups: ["ARCore-internal-camera-IMU-fusion"] } } :
      { ...this.envelope(receipt, false), kind: "signal-status", signal: "vio", status: state, reason };
    return Object.freeze({ state, reason, raw, event: ownEvent(event), backendConsumed: null, physicalAccuracy: null, projectionEvidence: null });
  }
  stop(receipt: number, reason = "consumer-stopped") { this.activeSession = null; return this.invalidate(receipt, reason); }
  accept(input: unknown, receipt: number): ArcoreConsumerResult {
    if (!finite(receipt) || receipt < 0) throw new TypeError("A finite host session receipt is required");
    const p = object(input);
    if (!this.activeSession) return this.invalidate(receipt, "native-session-not-active");
    if (!p || p.schema !== "walkthu-arcore-pose-v1" || p.sessionEpoch !== this.activeSession || !id(p.referenceEpoch) || !id(p.sameFrameWorldScope) ||
      !ns(p.sourceTimestampNs) || !ns(p.androidCameraTimestampNs) || !ns(p.receiptElapsedRealtimeNs) || !ns(p.validTrackedUpdateOrdinal) || !ns(p.transportSkippedValidPoseUpdates) ||
      p.sourceClock !== "arcore-frame-api-undefined-timebase" || p.trackingState !== "TRACKING" || p.anchorTrackingState !== "TRACKING" ||
      p.estimatorAdmission !== false || p.hardwareQualified !== false || p.physicalUp !== null || p.clockMapping !== null ||
      p.clockErrorNs !== null || p.geometricAccuracyBoundMetres !== null || p.nativeBuildIdentity !== null ||
      p.units !== "api-metres" || p.frameConvention !== "right-handed-camera-X-right-Y-up-minus-Z-forward" ||
      p.referenceAxes !== "ARCore-world-axes-at-reference-creation" || p.poseTimeMeaning !== "center-of-exposure-center-image-row" ||
      p.poseVsFrameTimestampOffsetNs !== null || !id(p.declaredClientArtifact))
      return this.invalidate(receipt, "malformed-or-unqualified-native-pose");
    if (p.sameFrameWorldScope !== `${p.sessionEpoch}:update:${p.validTrackedUpdateOrdinal}`)
      return this.invalidate(receipt, "inconsistent-same-frame-world-scope");
    const camera = transform(p.worldFromCamera), anchor = transform(p.worldFromReferenceAnchor), relative = transform(p.referenceAnchorFromCamera);
    if (!camera || !anchor || !relative || !consistent(camera, anchor, relative)) return this.invalidate(receipt, "invalid-same-frame-transform", "failed");
    if (!finite(p.maximumReferenceDistanceMetres) || p.maximumReferenceDistanceMetres <= 0 || p.maximumReferenceDistanceMetres > 8 ||
      Math.hypot(...relative.translation) > p.maximumReferenceDistanceMetres || p.referenceWithin8mGuidance !== true)
      return this.invalidate(receipt, "reference-engineering-range-exceeded");
    const up = sdkUp(p.sdkPlaneUpEvidence);
    const planes = object(p.sdkPlaneUpEvidence);
    const rawNormals = Array.isArray(planes?.planes) && planes.planes.length <= 8 ? planes.planes.map(value => vector(object(value)?.referenceAnchorNormal)) : null;
    const sdkPlaneEvidence = Object.freeze({ state: id(planes?.state) ? planes.state : null,
      incomplete: typeof planes?.incomplete === "boolean" ? planes.incomplete : null,
      visited: Number.isSafeInteger(planes?.visited) && (planes!.visited as number) >= 0 && (planes!.visited as number) <= 32 ? planes!.visited as number : null,
      referenceAnchorUpCandidate: vector(planes?.referenceAnchorUpCandidate),
      referenceAnchorNormals: rawNormals?.every((v): v is Vector => v !== null) ? Object.freeze(rawNormals) : null });
    const raw: ArcoreRawObservation = Object.freeze({ source: "walkthu-arcore-pose-v1", sessionEpoch: p.sessionEpoch,
      referenceEpoch: p.referenceEpoch, sameFrameWorldScope: p.sameFrameWorldScope, sourceTimestampNs: p.sourceTimestampNs,
      sourceClock: p.sourceClock, androidCameraTimestampNs: p.androidCameraTimestampNs, receiptElapsedRealtimeNs: p.receiptElapsedRealtimeNs,
      validTrackedUpdateOrdinal: p.validTrackedUpdateOrdinal, transportSkippedValidPoseUpdates: p.transportSkippedValidPoseUpdates,
      poseTimeMeaning: p.poseTimeMeaning, poseVsFrameTimestampOffsetNs: null,
      frameConvention: p.frameConvention, referenceAxes: p.referenceAxes, units: p.units,
      worldFromCamera: camera, worldFromReferenceAnchor: anchor, referenceAnchorFromCamera: relative,
      declaredClientArtifact: p.declaredClientArtifact, nativeBuildIdentity: null, estimatorAdmission: false, hardwareQualified: false,
      physicalUp: null, clockMapping: null, geometricAccuracyBoundMetres: null, currentSdkUpCandidate: up, sdkPlaneEvidence, consumerReceiptSessionMs: receipt });
    const stamp = BigInt(raw.sourceTimestampNs), ordinal = BigInt(raw.validTrackedUpdateOrdinal);
    if (stamp === 0n || ordinal === 0n) return this.invalidate(receipt, "source-not-yet-timed", "unknown", raw);
    if (this.sourceEpoch === raw.sessionEpoch && ((this.lastStamp !== null && stamp <= this.lastStamp) || (this.lastOrdinal !== null && ordinal <= this.lastOrdinal)))
      return this.invalidate(receipt, "source-clock-or-ordinal-nonincreasing", "unknown", raw);
    if (receipt < this.lastReceipt) return this.invalidate(receipt, "host-receipt-clock-rollback-host-must-retire", "failed", raw);
    const sourceGap = this.sourceEpoch === raw.sessionEpoch && this.lastStamp !== null && stamp - this.lastStamp > 250000000n;
    this.sourceEpoch = raw.sessionEpoch; this.lastStamp = stamp; this.lastOrdinal = ordinal; this.lastReceipt = receipt;
    if (this.referenceEpoch !== raw.referenceEpoch) { this.basis = null; this.referenceEpoch = raw.referenceEpoch; }
    if (sourceGap) return this.invalidate(receipt, "source-gap-over-250ms-engineering-limit", "unknown", raw);
    if (!this.allowConditionalSdkPlane) return this.invalidate(receipt, "conditional-sdk-plane-policy-disabled", "unknown", raw);
    // getUpdatedTrackables omits unchanged planes. A short, explicitly bounded engineering hold
    // may bridge only an otherwise valid empty updated-plane set in the SAME reference.
    // It is not current physical gravity evidence, and malformed/incomplete sets never extend it.
    const noUpdatedUp = planes?.state === "unknown" && planes.scope === "this-frame-updated-trackables-only" && planes.incomplete === false &&
      integerVisited(planes.visited) && planes.agreementGateDegrees === 1 && planes.physicalGravityAccuracy === null &&
      planes.referenceAnchorUpCandidate === null && Array.isArray(planes.planes) && planes.planes.length === 0;
    if (!up && (!noUpdatedUp || !this.basis || stamp - this.basis.upSourceNs > 500000000n || receipt - this.basis.upReceiptMs > 500))
      return this.invalidate(receipt, "sdk-plane-up-missing-or-engineering-hold-expired", "unknown", raw);
    if (this.basis && up && dot(this.basis.up, up) < Math.cos(Math.PI/180)) return this.invalidate(receipt, "sdk-up-basis-changed", "unknown", raw);
    if (!this.basis) {
      if (this.basisEpoch === Number.MAX_SAFE_INTEGER) return this.invalidate(receipt, "basis-epoch-exhausted", "failed", raw);
      const currentUp = up!;
      const axis: Vector = Math.abs(currentUp[0]) < .9 ? [1,0,0] : [0,0,1];
      const projected = axis.map((v,i) => v-currentUp[i]*dot(axis,currentUp)) as unknown as Vector;
      const length = Math.sqrt(dot(projected,projected));
      const x = projected.map(v => v/length) as unknown as Vector;
      this.basis = { x, y: cross(currentUp,x), up: currentUp, epoch: ++this.basisEpoch, upSourceNs: stamp, upReceiptMs: receipt };
    }
    if (up) { this.basis.upSourceNs = stamp; this.basis.upReceiptMs = receipt; }
    const frameId = `${raw.sessionEpoch}:${raw.referenceEpoch}:sdk-plane-basis:${this.basis.epoch}`;
    if (frameId.length > 256) return this.invalidate(receipt, "consumer-frame-identity-too-long", "failed", raw);
    this.lastFrame = frameId;
    const event: IndoorTrackingEvent = { ...this.envelope(receipt, true), kind: "provider-pose", pose: {
      providerId: "android-arcore-conditional", frameId, frameEpoch: this.consumerEpoch, horizontalHandedness: "right-handed-up",
      xM: dot(relative.translation,this.basis.x), yM: dot(relative.translation,this.basis.y),
      // Like X/Y this is a conditional SDK-plane coordinate, not a physical height measurement.
      upM: dot(relative.translation,this.basis.up),
      reportedErrorM: null, tracking: "tracking", qualification: "conditional",
      qualificationEvidenceId: "opt-in-current-sdk-upward-plane-assumption-not-physical-gravity", nativeBuildId: null,
      providerVersion: raw.declaredClientArtifact, correlationGroups: ["ARCore-internal-camera-IMU-fusion"] } };
    return Object.freeze({ state: "conditional", reason: "sdk-plane-projection-receipt-timed-physical-error-unknown", raw,
      event: ownEvent(event), backendConsumed: null, physicalAccuracy: null,
      projectionEvidence: Object.freeze({ basis: "conditional-sdk-upward-plane-assumption", currentFrameUpReported: up !== null,
        lastUpSourceTimestampNs: this.basis.upSourceNs.toString(), lastUpReceiptSessionMs: this.basis.upReceiptMs, maximumHoldMs: 500 }) });
  }
}
