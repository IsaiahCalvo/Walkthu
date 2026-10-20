// SPDX-License-Identifier: MIT
import type { IndoorTrackingEvent } from "@walkthrough/shared";
import type { BasaltConditionalCandidate } from "../../../../../packages/shared/src/indoor/basalt-provider-state";
import type { NativeWorkerSourceEvidence } from "../../../../../experiments/native-worker-vio/processor.mjs";

export type BasaltSessionDiagnostic = Readonly<{
  state: "waiting" | "conditional" | "lost"; reason: string;
  raw: (BasaltConditionalCandidate & Readonly<{ source: "walkthu-basalt-viewer-source-v1"; sessionEpoch: string }>) | null;
  projectionEvidence: Readonly<{ basis: "conditional-configured-basalt-gravity-model"; physicalUp: "unknown" }>;
  sourceInput: NativeWorkerSourceEvidence | null;
  nativeQualified: false; physicalAccuracy: null;
}>;
function rawCandidate(c: BasaltConditionalCandidate): NonNullable<BasaltSessionDiagnostic["raw"]> {
  return Object.freeze({ source: "walkthu-basalt-viewer-source-v1", sessionEpoch: c.clockEpoch,
    xM: c.xM, yM: c.yM, upM: c.upM, quaternionWxyz: Object.freeze([...c.quaternionWxyz]),
    qualification: c.qualification, qualificationBasis: c.qualificationBasis, coordinateBasis: c.coordinateBasis,
    physicalUp: c.physicalUp, reportedErrorM: c.reportedErrorM, walkingHeading: c.walkingHeading, physicalFloor: c.physicalFloor,
    nativeQualified: c.nativeQualified, geometricInlierVerification: c.geometricInlierVerification, visualObservability: c.visualObservability,
    sameWorldRecoveryQualified: c.sameWorldRecoveryQualified, sourceClock: c.sourceClock, clockEpoch: c.clockEpoch,
    frameEpoch: c.frameEpoch, worldEpoch: c.worldEpoch, profileId: c.profileId, profileRestartKey: c.profileRestartKey,
    artifactSha256: c.artifactSha256, reactorHandle: c.reactorHandle, observerInstanceEpoch: c.observerInstanceEpoch,
    targetNs: c.targetNs, consumedImuNs: c.consumedImuNs, emissionSteadyNs: c.emissionSteadyNs, receiptSteadyNs: c.receiptSteadyNs,
    captureId: c.captureId, continuousLandmarks: c.continuousLandmarks, consecutiveSupportedEmissions: c.consecutiveSupportedEmissions });
}
/** Presentation only. The caller owns provider admission, current-input provenance and receipt ordering.
 * Dataset callers keep their original candidate clock/profile and pass no native source evidence. */
export function mapBasaltSessionEmission({ candidate, lastRaw, sourceInput, epoch, eventId, receipt, reason }: {
  candidate: BasaltConditionalCandidate | null;
  lastRaw: BasaltSessionDiagnostic["raw"];
  sourceInput: NativeWorkerSourceEvidence | null;
  epoch: string; eventId: string; receipt: number; reason: string;
}): Readonly<{ event: IndoorTrackingEvent; diagnostic: BasaltSessionDiagnostic; raw: BasaltSessionDiagnostic["raw"] }> {
  const clock = { id: "basalt-js-receipt", epoch, value: candidate ? receipt : null,
    unit: "ms" as const, semantics: "receipt-only" as const, mappedSessionMs: null, mappingErrorMs: null };
  const envelope = { eventId, receivedSessionMs: receipt, clock };
  const raw = candidate ? rawCandidate(candidate) : lastRaw;
  const diagnostic: BasaltSessionDiagnostic = Object.freeze({ state: candidate ? "conditional" : "lost", reason, raw,
    projectionEvidence: Object.freeze({ basis: "conditional-configured-basalt-gravity-model", physicalUp: "unknown" }),
    sourceInput, nativeQualified: false, physicalAccuracy: null });
  const event: IndoorTrackingEvent = raw ? { ...envelope, kind: "provider-pose", pose: {
    providerId: "basalt-observer-conditional", frameId: "Basalt-configured-world-XY-Z", frameEpoch: raw.frameEpoch,
    horizontalHandedness: candidate ? "right-handed-up" : "unknown", xM: candidate?.xM ?? 0, yM: candidate?.yM ?? 0,
    upM: candidate?.upM ?? null, reportedErrorM: null, tracking: candidate ? "tracking" : "lost",
    qualification: candidate ? "conditional" : "unknown", qualificationEvidenceId: candidate ? "explicit-unmeasured-Basalt-camera-and-gravity-model" : null,
    nativeBuildId: null, providerVersion: candidate ? "Basalt-observed-reactor:" + candidate.artifactSha256 : null,
    correlationGroups: ["Basalt-camera-IMU-shared-estimator"], physicalFloorId: null,
  } } : { ...envelope, kind: "signal-status", signal: "vio", status: "unknown", reason };
  return { event, diagnostic, raw };
}
