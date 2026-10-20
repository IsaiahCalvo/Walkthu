// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { BASALT_OBSERVED_MODULE_SHA256, type BasaltConditionalCandidate } from "../../../../../packages/shared/src/indoor/basalt-provider-state";
import { mapBasaltSessionEmission } from "./basalt-session-event";

// Authored contract values only; no captured pixels, sensor rows or estimator trajectory.
const candidate = (): BasaltConditionalCandidate => ({
  xM: 1, yM: -2, upM: 3, quaternionWxyz: [1, 0, 0, 0], qualification: "conditional",
  qualificationBasis: "explicit-unmeasured-Basalt-model-and-current-graph-lineage",
  coordinateBasis: "Basalt-world-XY-and-positive-Z-from-configured-gravity-model",
  physicalUp: null, reportedErrorM: null, walkingHeading: null, physicalFloor: null, nativeQualified: false,
  geometricInlierVerification: null, visualObservability: null, sameWorldRecoveryQualified: null,
  sourceClock: "TUMVI-author-common-nanoseconds", clockEpoch: "authored-dataset-clock", frameEpoch: "authored-world",
  worldEpoch: "authored-world", profileId: "provided-dataset-model", profileRestartKey: "provided-calibration-config",
  artifactSha256: BASALT_OBSERVED_MODULE_SHA256, reactorHandle: 1, observerInstanceEpoch: "authored-observer",
  targetNs: "9007199254740993", consumedImuNs: "9007199259740993",
  emissionSteadyNs: "1000000000", receiptSteadyNs: "1000000100", captureId: "authored-frame",
  continuousLandmarks: 8, consecutiveSupportedEmissions: 3,
});
const envelope = { epoch: "presentation-only", eventId: "presentation-only:1", receipt: 12.5, reason: "authored-contract" };

describe("Basalt presentation mapping after caller-owned admission", () => {
  it("keeps dataset source/model and unknown physical authority separate from the JS receipt", () => {
    const c = candidate();
    const result = mapBasaltSessionEmission({ ...envelope, candidate: c, lastRaw: null, sourceInput: null });
    expect(result.event).toMatchObject({ kind: "provider-pose", receivedSessionMs: 12.5,
      clock: { id: "basalt-js-receipt", epoch: "presentation-only", value: 12.5, semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
      pose: { tracking: "tracking", qualification: "conditional", frameEpoch: c.frameEpoch,
        xM: c.xM, yM: c.yM, upM: c.upM, nativeBuildId: null, physicalFloorId: null, reportedErrorM: null } });
    expect(result.diagnostic).toMatchObject({ state: "conditional", sourceInput: null, nativeQualified: false,
      physicalAccuracy: null, projectionEvidence: { physicalUp: "unknown" },
      raw: { sourceClock: c.sourceClock, clockEpoch: c.clockEpoch, profileId: c.profileId, targetNs: c.targetNs,
        consumedImuNs: c.consumedImuNs, nativeQualified: false, physicalUp: null, physicalFloor: null, walkingHeading: null } });
    expect(result.raw?.quaternionWxyz).not.toBe(c.quaternionWxyz);
    expect(Object.isFrozen(result.raw?.quaternionWxyz)).toBe(true);
    expect(Object.isFrozen(result.raw)).toBe(true);
    expect(Object.isFrozen(result.diagnostic)).toBe(true);
  });

  it("retains last diagnostic evidence on loss without emitting its old location as tracking", () => {
    const first = mapBasaltSessionEmission({ ...envelope, candidate: candidate(), lastRaw: null, sourceInput: null });
    const lost = mapBasaltSessionEmission({ ...envelope, eventId: "presentation-only:2", receipt: 20,
      reason: "source-retired", candidate: null, lastRaw: first.raw, sourceInput: null });
    expect(lost.diagnostic.raw).toBe(first.raw);
    expect(lost.diagnostic.state).toBe("lost");
    expect(lost.event).toMatchObject({ kind: "provider-pose", receivedSessionMs: 20, clock: { value: null },
      pose: { tracking: "lost", qualification: "unknown", horizontalHandedness: "unknown", xM: 0, yM: 0,
        upM: null, qualificationEvidenceId: null, providerVersion: null, nativeBuildId: null, physicalFloorId: null } });
  });

  it("reports unknown VIO before the first candidate without constructing a provider pose", () => {
    const result = mapBasaltSessionEmission({ ...envelope, candidate: null, lastRaw: null, sourceInput: null });
    expect(result.event).toMatchObject({ kind: "signal-status", signal: "vio", status: "unknown", reason: envelope.reason,
      clock: { value: null, semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null } });
    expect(result.event).not.toHaveProperty("pose");
    expect(result.diagnostic.raw).toBeNull();
    expect(result.diagnostic.nativeQualified).toBe(false);
  });
});
