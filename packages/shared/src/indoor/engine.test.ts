import { describe, expect, it } from "vitest";
import { IndoorTrackingEngine } from "./engine";
import { projectIndoorPose, registerIndoorTiePoints, type IndoorTiePoint } from "./registration";
import type { IndoorClock, IndoorEnvelope, IndoorPagePoint, IndoorPose, IndoorTrackingEvent } from "./types";

let sequence = 0;
function envelope(at: number, clock: Partial<IndoorClock> = {}): IndoorEnvelope {
  return { eventId: `event-${sequence++}`, receivedSessionMs: at,
    clock: { id: "native", epoch: "epoch-1", value: at, unit: "ms", semantics: "acquisition",
      mappedSessionMs: at, mappingErrorMs: 0, ...clock } };
}
function pose(at: number, xM: number, yM = 0, changes: Partial<IndoorPose> = {}, clock: Partial<IndoorClock> = {}): IndoorTrackingEvent {
  return { ...envelope(at, clock), kind: "provider-pose", pose: { providerId: "vio", frameId: "local",
    frameEpoch: "frame-epoch-1", horizontalHandedness: "left-handed-up", xM, yM, upM: 0,
    reportedErrorM: 0.2, tracking: "tracking", qualification: "qualified",
    qualificationEvidenceId: "synthetic-fixture-only", nativeBuildId: null, providerVersion: "fixture-v1",
    correlationGroups: ["camera", "imu"], ...changes } };
}
const page = (xPct: number, yPct = 0.5, changes: Partial<IndoorPagePoint> = {}): IndoorPagePoint => ({
  documentId: "document", assetId: "asset-1", pageIndex: 0, xPct, yPct, width: 1000, height: 500, ...changes,
});
function fix(at: number, xPct: number, changes: Partial<IndoorPagePoint> = {}, floor: string | null = "physical-floor") : IndoorTrackingEvent {
  return { ...envelope(at), kind: "confirm-location", physicalFloorId: floor, page: page(xPct, 0.5, changes) };
}
function pressure(at: number, value: number, clock: Partial<IndoorClock> = {}): IndoorTrackingEvent {
  return { ...envelope(at, clock), kind: "pressure", providerId: "barometer", pressurePa: value };
}
function calibrated(changes: Partial<IndoorPose> = {}) {
  const engine = new IndoorTrackingEngine("synthetic-session");
  for (const event of [pose(0, 0, 0, changes), fix(0, 0.1), pose(100, 1, 0, changes), fix(100, 0.2)]) {
    expect(engine.accept(event).accepted).toBe(true);
  }
  return engine;
}

describe("causal indoor tracking pipeline", () => {
  it("counts source-backed ties rather than manual fixes made before source startup", () => {
    const engine = new IndoorTrackingEngine("registration-progress");
    const initial = fix(0, 0.1); engine.accept(initial);
    expect(engine.snapshot().registrationProgress).toBe("source-unavailable");
    engine.accept(pose(10, 0));
    expect(engine.snapshot().registrationProgress).toBe("needs-first-fix");
    expect(engine.snapshot().lastConfirmedFix?.eventId).toBe(initial.eventId);
    engine.accept(fix(10, 0.1));
    expect(engine.snapshot().registrationProgress).toBe("needs-separated-fix");
    engine.accept(fix(20, 0.1));
    expect(engine.snapshot().registrationProgress).toBe("needs-separated-fix");
    expect(engine.snapshot().pageEstimate).toBeNull();
    engine.accept(pose(30, 0.1)); engine.accept(fix(30, 0.2));
    expect(engine.snapshot().registrationProgress).toBe("needs-separated-fix");
    engine.accept(pose(40, 1.1)); engine.accept(fix(40, 0.3));
    expect(engine.snapshot()).toMatchObject({ state: "estimated", registrationProgress: "registered" });
  });

  it("requires a current source capable of page handedness and floor continuity", () => {
    const engine = new IndoorTrackingEngine("before-first-fix"); engine.accept(pose(0, 0));
    expect(engine.snapshot()).toMatchObject({ lastConfirmedFix: null, registrationProgress: "needs-first-fix" });
    for (const changes of [{ horizontalHandedness: "unknown" as const }, { upM: null, physicalFloorId: null }]) {
      const unknown = new IndoorTrackingEngine("unknown-registration-frame"); unknown.accept(pose(0, 0, 0, changes)); unknown.accept(fix(0, 0.1));
      expect(unknown.snapshot().registrationProgress).toBe("source-unavailable");
    }
    const unknownFloor = new IndoorTrackingEngine("unknown-physical-floor");
    unknownFloor.accept(pose(0, 0)); unknownFloor.accept(fix(0, 0.1, {}, null));
    expect(unknownFloor.snapshot().registrationProgress).toBe("needs-first-fix");
    const strict = new IndoorTrackingEngine("unqualified-source"); strict.accept(pose(0, 0, 0, { qualification: "conditional" }));
    expect(strict.snapshot().registrationProgress).toBe("source-unavailable");
  });

  it("does not report a stale, paused or invalid-query source as registered", () => {
    const engine = calibrated();
    expect(engine.snapshot(1101).registrationProgress).toBe("source-unavailable");
    expect(engine.snapshot(99).registrationProgress).toBe("source-unavailable");
    engine.accept({ ...envelope(1200), kind: "tracking-control", action: "pause" });
    engine.accept(pose(1201, 2));
    expect(engine.snapshot().registrationProgress).toBe("source-unavailable");
    engine.accept({ ...envelope(1202), kind: "tracking-control", action: "resume" });
    expect(engine.snapshot().registrationProgress).toBe("source-unavailable");
    engine.accept(pose(1203, 3));
    expect(engine.snapshot().registrationProgress).toBe("needs-first-fix");
  });

  it("requires new source-backed anchors after loss and incompatible frame, asset or floor contexts", () => {
    const lost = calibrated(); lost.accept(pose(200, 2, 0, { tracking: "lost" }));
    expect(lost.snapshot().registrationProgress).toBe("source-unavailable");
    lost.accept(pose(300, 3));
    expect(lost.snapshot().registrationProgress).toBe("needs-first-fix");
    lost.accept(fix(300, 0.3));
    expect(lost.snapshot().registrationProgress).toBe("needs-separated-fix");
    lost.accept(pose(400, 4, 0, { frameEpoch: "new-frame" }));
    expect(lost.snapshot().registrationProgress).toBe("needs-first-fix");
    const revision = calibrated(); revision.accept({ ...envelope(200), kind: "plan-asset-current", documentId: "document", assetId: "new-asset" });
    expect(revision.snapshot().registrationProgress).toBe("needs-first-fix");
    const floor = calibrated(); floor.accept(pose(200, 2, 0, { upM: 3 }));
    expect(floor.snapshot()).toMatchObject({ reason: "physical-floor-reconfirmation-needed", registrationProgress: "needs-first-fix" });
  });

  it("never combines separate providers' single ties into a registration", () => {
    const engine = new IndoorTrackingEngine("separate-provider-ties");
    engine.accept(pose(0, 0, 0, { providerId: "a" })); engine.accept(pose(0, 0, 0, { providerId: "b" })); engine.accept(fix(0, 0.1));
    expect(engine.snapshot().registrationProgress).toBe("needs-separated-fix");
    expect(engine.snapshot().pageEstimate).toBeNull();
    for (const t of [100, 200]) {
      engine.accept(pose(t, t / 100, 0, { providerId: "a" })); engine.accept(pose(t, t / 100, 0, { providerId: "b" }));
      if (t === 100) engine.accept(fix(t, 0.2));
    }
    expect(engine.snapshot().registrationProgress).toBe("registered");
    engine.accept(pose(300, 3, 0, { providerId: "a" })); engine.accept(pose(300, 30, 0, { providerId: "b" }));
    expect(engine.snapshot()).toMatchObject({ reason: "registered-providers-disagree", registrationProgress: "source-unavailable" });
  });

  it("keeps camera-pixel availability separate from VIO and from physical position", () => {
    const engine = new IndoorTrackingEngine("camera-observations-only");
    expect(engine.accept({ ...envelope(0), kind: "signal-status", signal: "camera", status: "available",
      reason: "pixel-correspondences-only" }).accepted).toBe(true);
    const snapshot = engine.snapshot();
    expect(snapshot.signalStatus.camera?.status).toBe("available");
    expect(snapshot.signalStatus.vio).toBeUndefined();
    expect(snapshot.availableProviderIds).toEqual([]);
    expect(snapshot.localPose).toBeNull(); expect(snapshot.pageEstimate).toBeNull();
    expect(snapshot.physicalFloorId).toBeNull();
  });
  it("uses real provider translation with two explicit fixes; one pin cannot determine scale/direction", () => {
    const engine = new IndoorTrackingEngine("session");
    engine.accept(pose(0, 0)); engine.accept(fix(0, 0.1));
    expect(engine.snapshot().pageEstimate).toBeNull();
    engine.accept(pose(100, 1)); engine.accept(fix(100, 0.2)); engine.accept(pose(200, 2, 0.5));
    const result = engine.snapshot();
    expect(result.state).toBe("estimated");
    expect(result.pageEstimate?.xPct).toBeCloseTo(0.3);
    expect(result.pageEstimate?.yPct).toBeCloseTo(0.6);
    expect(result.uncertainty).toBe("provider-reported-not-calibrated");
    expect(result.pageEstimate?.registration.basis).toContain("similarity-assumption");
  });

  it("preserves the immutable prior route when a later current-location fix corrects translation", () => {
    const engine = calibrated(); engine.accept(pose(200, 2));
    const before = engine.snapshot();
    engine.accept(fix(200, 0.5)); engine.accept(pose(300, 3));
    expect(before.pageEstimate?.xPct).toBeCloseTo(0.3);
    expect(engine.snapshot().pageEstimate?.xPct).toBeCloseTo(0.6);
    expect(engine.snapshot().pageEstimate?.registration.a).toBe(before.pageEstimate?.registration.a);
    expect(engine.snapshot().pageEstimate?.registration.correctionEventId).not.toBeNull();
  });

  it("browsed pages, annotations, equipment nodes and phone yaw cannot become physical fixes", () => {
    const engine = calibrated(); const before = engine.snapshot();
    for (const kind of ["browse-page", "annotation", "equipment-node", "phone-yaw"]) {
      expect(engine.accept({ ...envelope(200), kind, page: page(0.8), yawRad: 2 }).reason).toBe("unsupported-event-kind");
    }
    expect(engine.snapshot().pageEstimate).toEqual(before.pageEstimate);
    expect(engine.snapshot().lastConfirmedFix).toEqual(before.lastConfirmedFix);
  });

  it("does not accept conditional/unknown qualification in the default physical-provider tier", () => {
    const engine = calibrated({ qualification: "conditional" });
    expect(engine.snapshot().availableProviderIds).toEqual([]);
    expect(engine.snapshot().pageEstimate).toBeNull();
    const experimental = new IndoorTrackingEngine("conditional", { allowConditionalProviders: true });
    experimental.accept(pose(0, 0, 0, { qualification: "conditional" }));
    experimental.accept(fix(0, 0.1)); experimental.accept(pose(100, 1, 0, { qualification: "conditional" }));
    experimental.accept(fix(100, 0.2));
    expect(experimental.snapshot().localPose?.qualification).toBe("conditional");
    expect(experimental.snapshot().pageEstimate).not.toBeNull();
  });

  it("requires explicit qualification evidence and horizontal handedness before registration", () => {
    const missing = new IndoorTrackingEngine("missing");
    expect(missing.accept(pose(0, 0, 0, { qualificationEvidenceId: null })).reason).toBe("invalid-provider-pose");
    expect(calibrated({ horizontalHandedness: "unknown" }).snapshot().pageEstimate).toBeNull();
  });

  it("preserves actual source clock/frame/build identity and exact nanosecond ordering", () => {
    const engine = new IndoorTrackingEngine("exact");
    const clock = { unit: "ns" as const, value: "9007199254740993000" };
    expect(engine.accept(pose(100, 0, 0, {}, clock)).accepted).toBe(true);
    expect(engine.accept(pose(100, 1, 0, {}, { ...clock, value: "9007199254740993001" })).accepted).toBe(true);
    expect(engine.accept(pose(100, 2, 0, {}, clock)).reason).toBe("nonincreasing-provider-source-time");
    engine.accept(fix(100, 0.1));
    expect(engine.snapshot().localPose?.clock.value).toBe("9007199254740993001");
    expect(engine.snapshot().localPose?.nativeBuildId).toBeNull();
    expect(engine.accept(pose(200, 3, 0, {}, { unit: "ns", value: 9007199254740993000 })).reason).toBe("invalid-clock-envelope");
  });

  it("future, unmapped, predicted and nominal clocks never silently qualify a live position", () => {
    const engine = new IndoorTrackingEngine("clock-test");
    expect(engine.accept(pose(0, 0, 0, {}, { value: 5000, mappedSessionMs: 5000 })).reason).toContain("acquisition-after-receipt");
    for (const semantics of ["receipt-only", "prediction", "nominal-index"] as const) {
      const other = new IndoorTrackingEngine(semantics);
      other.accept(pose(0, 0, 0, {}, { semantics })); other.accept(fix(0, 0.1));
      other.accept(pose(100, 1, 0, {}, { semantics })); other.accept(fix(100, 0.2));
      expect(other.snapshot().pageEstimate).toBeNull();
    }
    expect(engine.accept(pose(1, 0, 0, {}, { mappedSessionMs: null, mappingErrorMs: null })).accepted).toBe(true);
    expect(engine.snapshot().availableProviderIds).toEqual([]);
  });

  it("uses conditional display predictions only after target time with explicit opt-in", () => {
    const engine = new IndoorTrackingEngine("predicted", { allowConditionalProviders: true, allowPredictedProviderPoses: true });
    const prediction = (receipt: number, target: number, x: number, changes: Partial<IndoorPose> = {}) =>
      pose(receipt, x, 0, { qualification: "conditional", reportedErrorM: null, ...changes },
        { value: target, mappedSessionMs: target, semantics: "prediction" });
    expect(engine.accept(prediction(0, 10, 0)).accepted).toBe(true);
    expect(engine.snapshot(0).localPose).toBeNull();
    expect(engine.snapshot(10).availableProviderIds).toEqual(["vio"]);
    engine.accept(fix(10, 0.1));
    expect(engine.snapshot(10).localPose?.clock.semantics).toBe("prediction");
    engine.accept(prediction(100, 110, 1));
    // The newer display prediction cannot replace the most recent past target yet.
    expect(engine.snapshot(100).localPose?.xM).toBe(0);
    engine.accept(fix(110, 0.2));
    engine.accept(prediction(200, 210, 2));
    expect(engine.snapshot(200).pageEstimate?.xPct).toBeCloseTo(0.2);
    expect(engine.snapshot(210).pageEstimate?.xPct).toBeCloseTo(0.3);
    expect(engine.snapshot(210).uncertainty).toBe("unknown");
    expect(engine.snapshot(210).localPose?.qualification).toBe("conditional");
    expect(engine.snapshot(1211).pageEstimate).toBeNull();
    expect(engine.accept(prediction(1300, 1500, 9)).reason).toBe("invalid-conditional-provider-prediction");
    expect(engine.accept(prediction(1300, 1310, 9, { qualification: "qualified" })).accepted).toBe(false);
  });

  it("prediction queues preserve floor loss, reset bindings on lost/frame changes and reject target rollback", () => {
    const engine = new IndoorTrackingEngine("predicted-loss", { allowConditionalProviders: true, allowPredictedProviderPoses: true });
    const prediction = (at: number, x: number, changes: Partial<IndoorPose> = {}, target = at + 10) =>
      pose(at, x, 0, { qualification: "conditional", ...changes }, { value: target, mappedSessionMs: target, semantics: "prediction" });
    engine.accept(prediction(0, 0)); engine.accept(fix(10, 0.1));
    engine.accept(prediction(100, 1)); engine.accept(fix(110, 0.2));
    engine.accept(prediction(200, 2, { upM: 2 }));
    expect(engine.snapshot(200).pageEstimate).not.toBeNull();
    expect(engine.snapshot(210).reason).toBe("physical-floor-reconfirmation-needed");
    engine.accept(fix(210, 0.3));
    engine.accept(prediction(220, 2, { tracking: "lost" }));
    expect(engine.snapshot(220).pageEstimate).toBeNull();
    engine.accept(prediction(230, 3, { frameEpoch: "new" }));
    expect(engine.snapshot(240).pageEstimate).toBeNull();
    expect(engine.accept(prediction(250, 4, { frameEpoch: "new" }, 239)).reason).toBe("nonincreasing-predicted-target-time");
    const rollback = prediction(250, 4, { frameEpoch: "new" }, 239);
    rollback.clock.value = 999;
    expect(engine.accept(rollback).reason).toBe("nonincreasing-predicted-target-time");
  });

  it("variable clock errors cannot block a later mature prediction or erase a vertical excursion", () => {
    const engine = new IndoorTrackingEngine("variable-prediction", { allowConditionalProviders: true, allowPredictedProviderPoses: true });
    const prediction = (at: number, target: number, x: number, upM = 0, mappingErrorMs = 0) =>
      pose(at, x, 0, { qualification: "conditional", upM }, { value: target, mappedSessionMs: target,
        mappingErrorMs, semantics: "prediction" });
    engine.accept(prediction(0, 10, 0)); engine.accept(fix(10, 0.1));
    engine.accept(prediction(100, 110, 1)); engine.accept(fix(110, 0.2));
    engine.accept(prediction(120, 130, 2, 0, 100));
    engine.accept(prediction(125, 140, 3));
    expect(engine.snapshot(140).localPose?.xM).toBe(3);
    expect(engine.snapshot(230).localPose?.xM).toBe(3);
    engine.accept(prediction(240, 260, 4, 2));
    engine.accept(prediction(250, 270, 5, 0));
    expect(engine.snapshot(270).reason).toBe("physical-floor-reconfirmation-needed");
    expect(engine.snapshot(270).pageEstimate).toBeNull();
  });

  it("a later explicit fix supersedes a not-yet-mature prediction targeting an older instant", () => {
    const engine = new IndoorTrackingEngine("late-prediction", { allowConditionalProviders: true, allowPredictedProviderPoses: true });
    const prediction = (at: number, target: number, x: number, upM = 0, mappingErrorMs = 0) =>
      pose(at, x, 0, { qualification: "conditional", upM }, { value: target, mappedSessionMs: target,
        mappingErrorMs, semantics: "prediction" });
    engine.accept(prediction(0, 10, 0)); engine.accept(fix(10, 0.1));
    engine.accept(prediction(100, 110, 1)); engine.accept(fix(110, 0.2));
    engine.accept(prediction(120, 130, 5, 2, 100));
    engine.accept(fix(200, 0.6));
    expect(engine.snapshot(230).pageEstimate?.xPct).toBeCloseTo(0.6);
    expect(engine.snapshot(230).physicalFloorId).toBe("physical-floor");
  });

  it("keeps explicitly enabled receipt-timed conditional display poses distinct from acquisition time", () => {
    const engine = new IndoorTrackingEngine("receipt-pose", { allowConditionalProviders: true, allowReceiptTimedProviderPoses: true });
    const receiptPose = (at: number, x: number, qualification: IndoorPose["qualification"] = "conditional") =>
      pose(at, x, 0, { qualification, reportedErrorM: null }, { semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null });
    engine.accept(receiptPose(0, 0)); engine.accept(fix(0, 0.1));
    engine.accept(receiptPose(100, 1)); engine.accept(fix(100, 0.2));
    engine.accept(receiptPose(200, 2));
    expect(engine.snapshot().pageEstimate?.xPct).toBeCloseTo(0.3);
    expect(engine.snapshot().localPose?.timeBasis).toBe("receipt-only");
    expect(engine.snapshot().localPose?.clock.mappedSessionMs).toBeNull();
    expect(engine.snapshot().uncertainty).toBe("unknown");
    expect(engine.snapshot(1201).pageEstimate).toBeNull();
    const strict = new IndoorTrackingEngine("receipt-strict", { allowConditionalProviders: true });
    strict.accept(receiptPose(0, 0)); strict.accept(fix(0, 0.1));
    expect(strict.snapshot().availableProviderIds).toEqual([]);
    engine.accept(receiptPose(1300, 3, "qualified"));
    expect(engine.snapshot().pageEstimate).toBeNull();
  });

  it("freshness bounds cover the entire acquisition clock-error interval", () => {
    const engine = new IndoorTrackingEngine("clock-error", { maxPoseAgeMs: 100 });
    engine.accept(pose(0, 0, 0, {}, { mappingErrorMs: 30 })); engine.accept(fix(0, 0.1));
    expect(engine.snapshot(20).availableProviderIds).toEqual([]);
    expect(engine.snapshot(30).availableProviderIds).toEqual(["vio"]);
    expect(engine.snapshot(71).availableProviderIds).toEqual([]);
  });

  it("rejects raw native rollback across new frame IDs without an explicit clock epoch", () => {
    const engine = calibrated();
    expect(engine.accept(pose(200, 2, 0, { frameId: "new-frame" }, { value: 50 })).reason).toBe("nonincreasing-provider-source-time");
    expect(engine.accept(pose(200, 2, 0, { frameId: "new-frame" }, { epoch: "new-clock-epoch", value: 0 })).accepted).toBe(true);
    expect(engine.snapshot().pageEstimate).toBeNull();
  });

  it.each(["frameId", "frameEpoch", "nativeBuildId", "providerVersion"] as const)("invalidates registration after %s changes", key => {
    const engine = calibrated(); engine.accept(pose(200, 2, 0, { [key]: "changed" }));
    expect(engine.snapshot().pageEstimate).toBeNull();
  });

  it.each(["lost", "limited"] as const)("invalidates bindings after provider tracking is %s", tracking => {
    const engine = calibrated(); engine.accept(pose(200, 2, 0, { tracking }));
    engine.accept(pose(300, 3)); expect(engine.snapshot().pageEstimate).toBeNull();
  });

  it("a stale provider cannot reuse an old page or translation after an explicit new fix", () => {
    for (const pageIndex of [0, 1]) {
      const engine = calibrated(); engine.accept(fix(1200, 0.8, { pageIndex }));
      engine.accept(pose(1300, 4));
      expect(engine.snapshot().pageEstimate).toBeNull();
      expect(engine.snapshot().lastConfirmedFix?.page.pageIndex).toBe(pageIndex);
    }
  });

  it("never lets a conflicting provider floor override the explicit physical-floor fix", () => {
    const engine = calibrated({ physicalFloorId: "a-different-floor" });
    expect(engine.snapshot().lastConfirmedFix?.physicalFloorId).toBe("physical-floor");
    expect(engine.snapshot().pageEstimate).toBeNull();
  });

  it("vertical motion latches floor unknown without guessing a page or floor number", () => {
    const engine = calibrated(); engine.accept(pose(200, 1, 0, { upM: 2 }));
    expect(engine.snapshot().reason).toBe("physical-floor-reconfirmation-needed");
    expect(engine.snapshot().physicalFloorId).toBeNull();
    engine.accept(pose(300, 1, 0, { upM: 0 }));
    expect(engine.snapshot().pageEstimate).toBeNull();
    engine.accept(fix(300, 0.2)); expect(engine.snapshot().lastConfirmedFix?.physicalFloorId).toBe("physical-floor");
  });

  it("pressure is only relative-height evidence; raw order/clock changes preserve unknowns", () => {
    const engine = calibrated(); engine.accept(pressure(200, 100000)); engine.accept(fix(200, 0.2));
    expect(engine.accept(pressure(300, 99000, { value: 50 })).accepted).toBe(false);
    expect(engine.snapshot().pressureHint?.relativeHeightM).toBe(0);
    engine.accept(pressure(300, 99000)); expect(engine.snapshot().physicalFloorId).toBeNull();
    expect(engine.snapshot().pressureHint?.relativeHeightM).toBeGreaterThan(80);
    engine.accept(pressure(400, 99000, { unit: "s", value: 0.4 }));
    expect(engine.snapshot().pressureHint).toBeNull();
    engine.accept(pressure(500, 99000)); expect(engine.snapshot().pressureHint).toBeNull();
  });

  it("vertical evidence that becomes time-eligible later cannot expose a wrong-floor estimate", () => {
    const engine = calibrated();
    engine.accept(pose(200, 1, 0, { upM: 2 }, { mappingErrorMs: 30 }));
    expect(engine.snapshot(230).reason).toBe("physical-floor-reconfirmation-needed");
    expect(engine.snapshot(230).pageEstimate).toBeNull();
    const baro = calibrated(); baro.accept(pressure(150, 100000)); baro.accept(fix(150, 0.2));
    baro.accept(pressure(200, 99000, { mappingErrorMs: 30 }));
    expect(baro.snapshot(230).pressureHint?.relativeHeightM).toBeGreaterThan(80);
    expect(baro.snapshot(230).pageEstimate).toBeNull();
    expect(baro.snapshot(230).physicalFloorId).toBeNull();
  });

  it("pause/resume and stop are independent tracking controls, never evidence of stationarity", () => {
    const engine = calibrated(); const prior = engine.snapshot();
    engine.accept({ ...envelope(200), kind: "tracking-control", action: "pause" });
    engine.accept(pose(300, 7));
    expect(engine.snapshot().state).toBe("lost");
    engine.accept({ ...envelope(400), kind: "tracking-control", action: "resume" });
    expect(engine.snapshot().pageEstimate).toBeNull();
    expect(engine.snapshot().lastConfirmedFix).toEqual(prior.lastConfirmedFix);
    engine.accept({ ...envelope(500), kind: "tracking-control", action: "stop" });
    expect(engine.accept(pose(600, 9)).reason).toBe("session-stopped");
  });

  it("asset revision changes invalidate registration and reject old-asset fixes", () => {
    const engine = calibrated();
    engine.accept({ ...envelope(200), kind: "plan-asset-current", documentId: "document", assetId: "asset-2" });
    expect(engine.snapshot().pageEstimate).toBeNull();
    expect(engine.accept(fix(300, 0.9)).reason).toBe("fix-asset-revision-mismatch");
  });

  it("outside-page estimates remain outside; page adjacency is not a metric transform", () => {
    const engine = calibrated(); engine.accept(pose(200, 20));
    expect(engine.snapshot().state).toBe("outside-sheet");
    expect(engine.snapshot().pageEstimate?.xPct).toBeGreaterThan(1);
  });

  it("repeated/correlated providers do not reduce reported error; disagreement becomes unknown", () => {
    const engine = new IndoorTrackingEngine("multi");
    for (const t of [0, 100]) {
      engine.accept(pose(t, t / 100)); engine.accept(pose(t, t / 100, 0, { providerId: "radio" }));
      engine.accept(fix(t, 0.1 + t / 1000));
    }
    engine.accept(pose(200, 2)); engine.accept(pose(200, 2, 0, { providerId: "radio" }));
    expect(engine.snapshot().agreeingProviderIds).toHaveLength(1);
    expect(engine.snapshot().pageEstimate?.reportedProviderErrorM).toBe(0.2);
    engine.accept(pose(300, 20, 0, { providerId: "radio" }));
    expect(engine.snapshot().reason).toBe("registered-providers-disagree");
    expect(engine.snapshot().pageEstimate).toBeNull();
  });

  it("huge finite provider uncertainties cannot overflow an outlier gate", () => {
    const engine = new IndoorTrackingEngine("overflow");
    for (const t of [0, 100]) {
      for (const providerId of ["a", "b"]) engine.accept(pose(t, t / 100, 0, { providerId, reportedErrorM: 1e308 }));
      engine.accept(fix(t, 0.1 + t / 1000));
    }
    expect(engine.snapshot().reason).toBe("provider-uncertainty-overflow");
    expect(() => JSON.stringify(engine.snapshot())).not.toThrow();
  });

  it("caller mutation, cyclic extras and malformed packets cannot rewrite accepted state", () => {
    const engine = new IndoorTrackingEngine("mutation");
    const event = pose(0, 0) as IndoorTrackingEvent & { extra?: unknown };
    event.extra = event;
    expect(engine.accept(event).accepted).toBe(true);
    engine.accept(fix(0, 0.1));
    if (event.kind === "provider-pose") event.pose.xM = 999;
    const before = engine.snapshot();
    expect(before.localPose?.xM).toBe(0);
    if (before.localPose) before.localPose.xM = 888;
    expect(engine.snapshot().localPose?.xM).toBe(0);
    for (const bad of [null, [], { kind: "provider-pose" }, { ...envelope(50), kind: "provider-pose", pose: { xM: NaN } }]) {
      expect(() => engine.accept(bad)).not.toThrow();
    }
  });

  it("live prefixes are immutable; duplicate, old receipt and historical queries add no evidence", () => {
    const engine = calibrated(); engine.accept(pose(200, 2)); const before = engine.snapshot();
    const repeated = pose(300, 3); expect(engine.accept(repeated).accepted).toBe(true);
    expect(engine.accept(repeated).reason).toBe("duplicate-event");
    expect(engine.accept(pose(250, 100)).reason).toBe("out-of-order-receipt");
    expect(engine.snapshot(200).pageEstimate).toBeNull();
    expect(before.pageEstimate?.xPct).toBeCloseTo(0.3);
    expect(engine.snapshot().pageEstimate?.xPct).toBeCloseTo(0.4);
  });
});

describe("source-frame to canonical page registration", () => {
  const tie = (xM: number, yM: number, xPct: number, yPct: number, providerYSign: 1 | -1): IndoorTiePoint => ({
    fixEventId: `fix-${xM}-${yM}`, physicalFloorId: "floor", page: page(xPct, yPct), providerKey: "provider",
    xM, yM, providerYSign,
  });
  it.each([1, -1] as const)("preserves handedness %s after a turn on a nonsquare page", sign => {
    const registration = registerIndoorTiePoints(tie(0, 0, 0.1, 0.5, sign), tie(1, 0, 0.2, 0.5, sign))!;
    expect(projectIndoorPose(registration, 1, 1)?.yPct).toBeCloseTo(0.5 + sign * 0.2);
    expect(projectIndoorPose(registration, 1, 1)?.xPct).toBeCloseTo(0.2);
  });
  it("rejects degenerate, overflowing or mismatched-floor/frame/revision anchors", () => {
    const first = tie(0, 0, 0.1, 0.5, 1);
    for (const second of [tie(0.1, 0, 0.2, 0.5, 1), { ...tie(1, 0, 0.2, 0.5, 1), physicalFloorId: "other" },
      { ...tie(1, 0, 0.2, 0.5, 1), providerKey: "other" }, tie(1, 0, 0.2, 0.5, -1),
      { ...tie(1, 0, 0.2, 0.5, 1), page: page(0.2, 0.5, { assetId: "new" }) }]) {
      expect(registerIndoorTiePoints(first, second)).toBeNull();
    }
    expect(registerIndoorTiePoints({ ...first, xM: -Number.MAX_VALUE }, { ...tie(1, 0, 0.2, 0.5, 1), xM: Number.MAX_VALUE })).toBeNull();
    expect(registerIndoorTiePoints(
      { ...first, page: page(0, 0, { width: 1.7e308, height: 1.7e308 }) },
      { ...tie(0.5, 0, 0.5, 0.5, 1), page: page(0.5, 0.5, { width: 1.7e308, height: 1.7e308 }) },
    )).toBeNull();
  });
});
