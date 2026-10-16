// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { IndoorTrackingEngine, type IndoorTrackingEvent } from "@walkthrough/shared";
import { ArcorePoseConsumer } from "./arcore-pose-consumer";

const transform = (translation: number[]) => ({ translation, quaternionXyzw: [0,0,0,1] });
function packet(stamp = "1000000000", ordinal = "1", x = 0) {
  return { schema: "walkthu-arcore-pose-v1", ackToken: `source:${ordinal}`,
    sessionEpoch: "native-session", referenceEpoch: "reference-one", sameFrameWorldScope: `native-session:update:${ordinal}`,
    sourceTimestampNs: stamp, sourceClock: "arcore-frame-api-undefined-timebase", androidCameraTimestampNs: "9223372036854775700",
    receiptElapsedRealtimeNs: "9223372036854775701", validTrackedUpdateOrdinal: ordinal, transportSkippedValidPoseUpdates: "0",
    trackingState: "TRACKING", anchorTrackingState: "TRACKING", estimatorAdmission: false, hardwareQualified: false,
    physicalUp: null, clockMapping: null, clockErrorNs: null, geometricAccuracyBoundMetres: null, nativeBuildIdentity: null,
    units: "api-metres", frameConvention: "right-handed-camera-X-right-Y-up-minus-Z-forward", declaredClientArtifact: "com.google.ar:core:1.57.0",
    referenceAxes: "ARCore-world-axes-at-reference-creation", poseTimeMeaning: "center-of-exposure-center-image-row", poseVsFrameTimestampOffsetNs: null,
    worldFromCamera: transform([x,0,0]), worldFromReferenceAnchor: transform([0,0,0]), referenceAnchorFromCamera: transform([x,0,0]),
    maximumReferenceDistanceMetres: 8, referenceWithin8mGuidance: true,
    sdkPlaneUpEvidence: { state: "conditional-sdk-upward-plane-normal", scope: "this-frame-updated-trackables-only", incomplete: false,
      visited: 1, agreementGateDegrees: 1, physicalGravityAccuracy: null, referenceAnchorUpCandidate: [0,1,0],
      planes: [{ type: "HORIZONTAL_UPWARD_FACING", trackingState: "TRACKING", referenceAnchorNormal: [0,1,0] }] } };
}
function consumer(policy = true) { const c = new ArcorePoseConsumer("authored-consumer", policy); c.begin("native-session"); return c; }
const fix = (at: number, xPct = .1): IndoorTrackingEvent => ({ eventId: `explicit-fix:${at}`, receivedSessionMs: at,
  clock: { id: "authored-ui-receipt", epoch: "authored-ui", value: at, unit: "ms", semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
  kind: "confirm-location", physicalFloorId: "explicit-physical-level", page: { documentId: "real-authored-plan", assetId: "real-authored-asset", pageIndex: 0, width: 600, height: 800, xPct, yPct: .3 } });

describe("current-frame ARCore conditional consumer", () => {
  it("preserves exact raw clocks/transforms and original unknown qualification independently of projection", () => {
    const result = consumer().accept(packet(), 20);
    expect(result.state).toBe("conditional");
    expect(result.raw).toMatchObject({ estimatorAdmission: false, hardwareQualified: false, physicalUp: null, clockMapping: null,
      androidCameraTimestampNs: "9223372036854775700", receiptElapsedRealtimeNs: "9223372036854775701" });
    expect(result.event.clock).toEqual({ id: "arcore-js-receipt", epoch: "authored-consumer", value: 20, unit: "ms", semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null });
    expect(result.event.kind === "provider-pose" && result.event.pose).toMatchObject({ qualification: "conditional", upM: 0, reportedErrorM: null, nativeBuildId: null });
    expect(result.event.kind === "provider-pose" && result.event.pose).not.toHaveProperty("physicalFloorId");
    expect(result.backendConsumed).toBeNull(); expect(result.physicalAccuracy).toBeNull();
  });
  it("has no conditional admission without explicit policy or a live source session", () => {
    expect(consumer(false).accept(packet(), 20).reason).toBe("conditional-sdk-plane-policy-disabled");
    expect(new ArcorePoseConsumer("unstarted", true).accept(packet(),20).reason).toBe("native-session-not-active");
  });
  it("never uses raw world Y as an implicit physical-up fallback", () => {
    const p = packet(); p.sdkPlaneUpEvidence.state = "unknown";
    expect(consumer().accept(p, 20).state).toBe("unknown");
  });
  it("clears an actual engine pose on current evidence loss despite repeated source target, then requires a fresh basis", () => {
    const c = consumer(), engine = new IndoorTrackingEngine("authored-engine", { allowConditionalProviders: true, allowReceiptTimedProviderPoses: true });
    const a = c.accept(packet(),20); expect(engine.accept(a.event).accepted).toBe(true);
    expect(engine.accept(fix(20.5)).accepted).toBe(true); expect(engine.snapshot(20.5).localPose).not.toBeNull();
    const loss = c.accept(packet(),21); expect(loss.reason).toBe("source-clock-or-ordinal-nonincreasing");
    expect(loss.event.clock.value).toBeNull(); expect(engine.accept(loss.event).accepted).toBe(true); expect(engine.snapshot(21).localPose).toBeNull();
    const b = c.accept(packet("1010000000","2",.1),22);
    expect(b.event.kind === "provider-pose" && a.event.kind === "provider-pose" && b.event.pose.frameId).not.toBe(a.event.kind === "provider-pose" && a.event.pose.frameId);
  });
  it("retires a stable basis on missing, incomplete, malformed or disagreeing plane evidence", () => {
    for (const modify of [(p: ReturnType<typeof packet>) => { p.sdkPlaneUpEvidence.incomplete = true; },
      (p: ReturnType<typeof packet>) => { p.sdkPlaneUpEvidence.planes[0].referenceAnchorNormal = [1,0,0]; },
      (p: ReturnType<typeof packet>) => { p.sdkPlaneUpEvidence.referenceAnchorUpCandidate = [0,2,0]; },
      (p: ReturnType<typeof packet>) => { p.sdkPlaneUpEvidence.planes = []; }]) {
      const c = consumer(); c.accept(packet(),20); const p = packet("1010000000","2"); modify(p);
      const r = c.accept(p,21); expect(r.state).toBe("unknown"); expect(r.event.kind === "provider-pose" && r.event.pose.tracking).toBe("lost");
    }
  });
  it("uses a right-handed conditional basis for an explicit non-world-Y normal", () => {
    const p = packet(); p.sdkPlaneUpEvidence.referenceAnchorUpCandidate = [0,0,1]; p.sdkPlaneUpEvidence.planes[0].referenceAnchorNormal = [0,0,1];
    p.worldFromCamera = transform([1,2,3]); p.referenceAnchorFromCamera = transform([1,2,3]);
    const r = consumer().accept(p,20);
    expect(r.event.kind === "provider-pose" && r.event.pose).toMatchObject({ xM: 1, yM: 2, upM: 3 });
  });
  it("requires exact increasing source ns/ordinal, and retains no false pose on rollback or gaps", () => {
    for (const p of [packet("999999999","2"), packet("1010000000","1"), packet("1300000000","2")]) {
      const c = consumer(); c.accept(packet(),20); const r = c.accept(p,21);
      expect(r.state).toBe("unknown"); expect(r.event.kind === "provider-pose" && r.event.pose.tracking).toBe("lost");
    }
  });
  it("rejects lossy numeric/overflow source clocks and zero source startup", () => {
    for (const value of [1, "1.5", "9223372036854775808", "-1", "01"]) {
      expect(consumer().accept({ ...packet(), sourceTimestampNs: value },20).state).toBe("unknown");
    }
    expect(consumer().accept(packet("0"),20).reason).toBe("source-not-yet-timed");
  });
  it("does not join old/reference transforms or exceed the engineering distance bound", () => {
    const mismatch = packet(); mismatch.worldFromCamera.translation[0] = .1;
    expect(consumer().accept(mismatch,20).reason).toBe("invalid-same-frame-transform");
    expect(consumer().accept(packet("1000000000","1",8.01),20).reason).toBe("reference-engineering-range-exceeded");
  });
  it("reference changes produce a distinct logical conditional frame, never an assertion of native world reset", () => {
    const c = consumer(), a = c.accept(packet(),20), p = packet("1010000000","2"); p.referenceEpoch = "new-reference";
    const b = c.accept(p,21); expect(a.event.kind === "provider-pose" && a.event.pose.frameId).not.toBe(b.event.kind === "provider-pose" && b.event.pose.frameId);
  });
  it("snapshots do not alias input arrays or later accepts", () => {
    const c = consumer(), p = packet(), a = c.accept(p,20); p.worldFromCamera.translation[0] = 99; p.sdkPlaneUpEvidence.referenceAnchorUpCandidate[0] = 99;
    c.accept(packet("1010000000","2",1),21);
    expect(a.raw?.worldFromCamera.translation).toEqual([0,0,0]); expect(a.raw?.currentSdkUpCandidate).toEqual([0,1,0]);
    expect(Object.isFrozen(a.raw?.worldFromCamera.translation)).toBe(true);
  });
  it("requires a new begin after stop and does not reinterpret physical fixes or browsing", () => {
    const c = consumer(); c.accept(packet(),20); expect(c.stop(21).event.kind).toBe("provider-pose");
    expect(c.accept(packet("1010000000","2"),22).reason).toBe("native-session-not-active");
    c.begin("new-native-session"); expect(c.accept(packet("1010000000","2"),23).state).toBe("unknown");
  });
  it("registers two real explicit page fixes in the actual engine and projects later conditional movement", () => {
    const c = consumer(), engine = new IndoorTrackingEngine("actual-shared-engine", { allowConditionalProviders: true, allowReceiptTimedProviderPoses: true });
    expect(engine.accept(c.accept(packet(),10).event).accepted).toBe(true); expect(engine.accept(fix(10.1)).accepted).toBe(true);
    expect(engine.accept(c.accept(packet("1100000000","2",1),20).event).accepted).toBe(true); expect(engine.accept(fix(20.1,.2)).accepted).toBe(true);
    const result = c.accept(packet("1200000000","3",1.5),30); expect(engine.accept(result.event).accepted).toBe(true);
    expect(engine.snapshot(30).pageEstimate?.xPct).toBeCloseTo(.25); expect(engine.snapshot(30).registrationProgress).toBe("registered");
    expect(engine.snapshot(30).floorStatus).toBe("conditional-continuity"); expect(result.raw?.physicalUp).toBeNull();
    expect(engine.accept(c.invalidate(31,"authored-evidence-loss").event).accepted).toBe(true); expect(engine.snapshot(31).pageEstimate).toBeNull();
  });
  it("withdraws the actual page estimate after conditional vertical excursion without claiming a new floor", () => {
    const c = consumer(), engine = new IndoorTrackingEngine("actual-shared-engine", { allowConditionalProviders: true, allowReceiptTimedProviderPoses: true });
    engine.accept(c.accept(packet(),10).event); engine.accept(fix(10.1)); engine.accept(c.accept(packet("1100000000","2",1),20).event); engine.accept(fix(20.1,.2));
    const p = packet("1200000000","3",1.5); p.worldFromCamera.translation[1] = 2; p.referenceAnchorFromCamera.translation[1] = 2;
    const result = c.accept(p,30); engine.accept(result.event);
    expect(engine.snapshot(30).pageEstimate).toBeNull(); expect(engine.snapshot(30).reason).toBe("physical-floor-reconfirmation-needed");
    expect(result.raw?.physicalUp).toBeNull(); expect(result.event.kind === "provider-pose" && result.event.pose).not.toHaveProperty("physicalFloorId");
  });
  it("bridges an explicitly empty updated-plane set only within a 500ms source AND receipt engineering hold", () => {
    const c = consumer(); c.accept(packet(),0);
    const empty = (stamp: string, ordinal: string) => ({ ...packet(stamp,ordinal), sdkPlaneUpEvidence: { state:"unknown", scope:"this-frame-updated-trackables-only", incomplete:false,
      visited:0, agreementGateDegrees:1, physicalGravityAccuracy:null, referenceAnchorUpCandidate:null, planes:[] } });
    const held = c.accept(empty("1200000000","2"),200); expect(held.state).toBe("conditional");
    expect(held.raw?.currentSdkUpCandidate).toBeNull(); expect(held.projectionEvidence).toMatchObject({ currentFrameUpReported:false,lastUpSourceTimestampNs:"1000000000",maximumHoldMs:500 });
    expect(c.accept(empty("1400000000","3"),400).state).toBe("conditional");
    expect(c.accept(empty("1600000000","4"),600).state).toBe("unknown");
    expect(c.accept(empty("1700000000","5"),700).state).toBe("unknown");
    expect(c.accept(packet("1800000000","6"),800).state).toBe("conditional");
  });
});
