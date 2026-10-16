import { describe, expect, it } from "vitest";
import { IndoorTranslationDirection } from "./translation-direction";
import type { IndoorClock, IndoorPose, IndoorTrackingEvent } from "./types";
const clock = (value: number | string = 0, patch: Partial<IndoorClock> = {}): IndoorClock => ({
  id: "provider-monotonic", epoch: "source-1", unit: "ms", semantics: "acquisition", value,
  mappedSessionMs: null, mappingErrorMs: null, ...patch,
});
const pose = (xM = 0, yM = 0, patch: Partial<IndoorPose> = {}): IndoorPose => ({
  providerId: "p", frameId: "local-metric", frameEpoch: "frame-1", horizontalHandedness: "right-handed-up",
  xM, yM, upM: 0, tracking: "tracking", reportedErrorM: null, qualification: "conditional",
  qualificationEvidenceId: null, nativeBuildId: null, providerVersion: "v1", correlationGroups: [], ...patch,
});
const event = (t = 0, x = 0, y = 0, patch: Partial<IndoorPose> = {}, c: Partial<IndoorClock> = {}): IndoorTrackingEvent => ({
  kind: "provider-pose", eventId: "pose-" + t, receivedSessionMs: t, clock: clock(t, c), pose: pose(x, y, patch),
});
const observe = (helper: IndoorTranslationDirection, e: IndoorTrackingEvent, now = e.receivedSessionMs) => helper.observe(e, now);
const seeded = () => { const h = new IndoorTranslationDirection(); observe(h, event()); return h; };
const control = (action: "pause" | "resume" | "stop", t = 10): IndoorTrackingEvent => ({
  kind: "tracking-control", action, eventId: "control-" + t, receivedSessionMs: t, clock: clock(t),
});
function unknown(result: ReturnType<IndoorTranslationDirection["observe"]>) {
  expect(result.state).toBe("unknown"); expect(result.providerDirectionRad).toBeNull(); expect(result.walkingHeadingRad).toBeNull();
  expect(result.clockIntervalMs).toBeNull(); expect(result.intervalBasis).toBeNull();
}
describe("conditional provider translation direction", () => {
  it("requires two current physical positions", () => { unknown(observe(new IndoorTranslationDirection(), event())); });
  it("derives positive x without assuming compass or walking", () => {
    const r = observe(seeded(), event(100, 1)); expect(r.state).toBe("conditional"); expect(r.providerDirectionRad).toBe(0);
    expect(r.unitVector).toEqual({ x: 1, y: 0 }); expect(r.intervalBasis).toBe("acquisition"); expect(r.qualification).toBe("conditional-device-translation");
    expect(r.walkingHeadingRad).toBeNull(); expect(r.walkingState).toBe("unknown"); expect(r.angularErrorRad).toBeNull();
  });
  it.each([[0, 1, Math.PI / 2], [-1, 0, Math.PI], [0, -1, -Math.PI / 2], [3, 4, Math.atan2(4, 3)]])(
    "preserves provider axes for (%s,%s)", (x, y, angle) => {
      const r = observe(seeded(), event(100, x, y)); expect(r.providerDirectionRad).toBeCloseTo(angle); expect(r.displacementM).toBeCloseTo(Math.hypot(x, y));
    });
  it("keeps unknown provider errors conditional", () => {
    const r = observe(seeded(), event(100, 1)); expect(r.state).toBe("conditional"); expect(r.reportedErrorSumM).toBeNull();
    expect(r.acquisitionFreshness).toBe("unknown"); expect(r.angularErrorRad).toBeNull();
  });
  it("does not promote a source-qualified provider into walking accuracy", () => {
    const h = new IndoorTranslationDirection(); observe(h, event(0, 0, 0, { qualification: "qualified", qualificationEvidenceId: "q" }));
    const r = observe(h, event(100, 1, 0, { qualification: "qualified", qualificationEvidenceId: "q" }));
    expect(r.state).toBe("conditional"); expect(r.walkingHeadingRad).toBeNull();
  });
  it("screens stationary and yaw-only source poses", () => {
    const h = seeded(); for (let i = 1; i <= 10; i++) {
      const e = event(i * 50) as Extract<IndoorTrackingEvent, { kind: "provider-pose" }>;
      Object.assign(e.pose, { yawRad: i, phoneHeadingRad: i }); unknown(observe(h, e));
    }
  });
  it("ignores independent phone orientation during straight translation", () => {
    const h = seeded(); for (let i = 1; i <= 4; i++) {
      const e = event(i * 100, i) as Extract<IndoorTrackingEvent, { kind: "provider-pose" }>;
      Object.assign(e.pose, { yawRad: i * Math.PI / 2 }); expect(observe(h, e).providerDirectionRad).toBe(0);
    }
  });
  it("vertical/elevator changes alone never become horizontal travel direction", () => {
    const h = seeded(); unknown(observe(h, event(100, 0, 0, { upM: 3 })));
    unknown(observe(h, event(200, 0, 0, { upM: 12 })));
  });
  it("discloses left-handed provider axes without silently reflecting into plan coordinates", () => {
    const h = new IndoorTranslationDirection(); observe(h, event(0, 0, 0, { horizontalHandedness: "left-handed-up" }));
    const r = observe(h, event(100, 0, 1, { horizontalHandedness: "left-handed-up" }));
    expect(r.providerDirectionRad).toBeCloseTo(Math.PI / 2); expect(r.frame?.horizontalHandedness).toBe("left-handed-up");
  });
  it("uses cumulative small translation within the finite window", () => {
    const h = seeded(); unknown(observe(h, event(100, .1))); const r = observe(h, event(200, .3));
    expect(r.state).toBe("conditional"); expect(r.clockIntervalMs).toBe(200); expect(r.from?.eventId).toBe("pose-0");
  });
  it("respects the exact minimum distance boundary", () => { expect(observe(seeded(), event(100, .25)).state).toBe("conditional"); });
  it("screens reported source error without calling it an angular bound", () => {
    const h = new IndoorTranslationDirection(); observe(h, event(0, 0, 0, { reportedErrorM: .5 }));
    unknown(observe(h, event(100, 1, 0, { reportedErrorM: .5 })));
    const r = observe(h, event(200, 2, 0, { reportedErrorM: .5 })); expect(r.state).toBe("conditional");
    expect(r.reportedErrorSumM).toBe(1); expect(r.angularErrorRad).toBeNull();
  });
  it("does not bridge pause/resume or infer walking from elapsed time", () => {
    const h = seeded(); observe(h, control("pause")); unknown(observe(h, event(100, 5)));
    observe(h, control("resume", 110)); unknown(observe(h, event(200, 6))); expect(observe(h, event(300, 7)).state).toBe("conditional");
  });
  it("stop requires an explicit resume and new pair", () => {
    const h = seeded(); observe(h, control("stop")); unknown(observe(h, event(100, 1)));
    observe(h, control("resume", 110)); unknown(observe(h, event(200, 2)));
  });
  it("drops a pair beyond the source gap without extrapolation", () => {
    const h = seeded(); expect(observe(h, event(1001, 10)).reason).toBe("position-gap-reseeded");
    expect(observe(h, event(1100, 11)).from?.eventId).toBe("pose-1001");
  });
  it("also screens a receipt gap despite a short source interval", () => {
    const h = seeded(); const e = event(1001, 1); e.clock.value = 100;
    expect(observe(h, e).reason).toBe("position-gap-reseeded");
  });
  it("source rollback blocks that epoch until an explicit source/frame context changes", () => {
    const h = new IndoorTranslationDirection(); observe(h, event(100)); unknown(observe(h, event(101, 1, 0, {}, { value: 99 })));
    expect(observe(h, event(102, 2)).reason).toBe("source-clock-epoch-blocked");
    unknown(observe(h, event(200, 3, 0, {}, { epoch: "source-2" })));
    expect(observe(h, event(300, 4, 0, {}, { epoch: "source-2" })).state).toBe("conditional");
  });
  it("duplicate timestamps cannot become direction or stationary claims", () => {
    const h = seeded(); const e = event(100, 1, 0, {}, { value: 0 }); unknown(observe(h, e));
    expect(observe(h, event(200, 2)).reason).toBe("source-clock-epoch-blocked");
  });
  it("duplicate callback identity fails closed", () => {
    const h = seeded(); const e = event(100, 1); e.eventId = "pose-0"; expect(observe(h, e).reason).toBe("source-order-invalid");
  });
  it("subtracts exact nanosecond strings before converting interval", () => {
    const h = new IndoorTranslationDirection(); observe(h, event(0, 0, 0, {}, { unit: "ns", value: "9007199254740993000" }));
    const r = observe(h, event(10, 1, 0, {}, { unit: "ns", value: "9007199254740993001" }));
    expect(r.state).toBe("conditional"); expect(r.clockIntervalMs).toBe(.000001); expect(r.from?.clock.value).toBe("9007199254740993000");
  });
  it("rejects lossy numeric ns and unavailable/sample clocks", () => {
    for (const c of [{ unit: "ns", value: Number.MAX_SAFE_INTEGER + 1 }, { value: null }, { unit: "sample-index", value: 1 }, { unit: "unix-ms", value: 10 }] as Partial<IndoorClock>[]) {
      unknown(observe(seeded(), event(100, 1, 0, {}, c)));
    }
  });
  it("uses seconds without treating them as milliseconds", () => {
    const h = new IndoorTranslationDirection(); observe(h, event(0, 0, 0, {}, { unit: "s", value: 123 }));
    expect(observe(h, event(200, 1, 0, {}, { unit: "s", value: 123.2 })).clockIntervalMs).toBeCloseTo(200);
  });
  it("preserves receipt-only/prediction semantics without claiming acquisition freshness", () => {
    for (const semantics of ["receipt-only", "prediction"] as const) {
      const h = new IndoorTranslationDirection(); observe(h, event(0, 0, 0, {}, { semantics }));
      const r = observe(h, event(100, 1, 0, {}, { semantics })); expect(r.state).toBe("conditional");
      expect(r.to?.clock.semantics).toBe(semantics); expect(r.from?.clock.semantics).toBe(semantics);
      expect(r.clockIntervalMs).toBe(100); expect(r.intervalBasis).toBe(semantics); expect(r.acquisitionFreshness).toBe("unknown");
    }
  });
  it("resets on explicit physical fix without ever using page coordinates", () => {
    const h = seeded(); observe(h, { kind: "confirm-location", eventId: "fix", receivedSessionMs: 10, clock: clock(10), physicalFloorId: "upper",
      page: { documentId: "d", assetId: "a", pageIndex: 99, xPct: .9, yPct: .1, width: 500, height: 500 } });
    unknown(observe(h, event(100, 10))); expect(observe(h, event(200, 11)).from?.eventId).toBe("pose-100");
  });
  it("browsing/asset selection never moves or reanchors a physical source", () => {
    const h = seeded(); unknown(observe(h, { kind: "plan-asset-current", eventId: "browse", receivedSessionMs: 10, clock: clock(10), documentId: "other", assetId: "other-revision" }));
    const r = observe(h, event(100, 1)); expect(r.state).toBe("conditional"); expect(r.from?.eventId).toBe("pose-0");
  });
  it("pressure and annotation-shaped data never become physical translation", () => {
    const h = seeded(); unknown(observe(h, { kind: "pressure", eventId: "pressure", receivedSessionMs: 10, clock: clock(10), pressurePa: 98000, providerId: "p" }));
    const annotation = { kind: "annotation", receivedSessionMs: 20, eventId: "note", clock: clock(20), xM: 999, yM: 999 } as unknown as IndoorTrackingEvent;
    unknown(observe(h, annotation)); expect(observe(h, event(100, 1)).from?.eventId).toBe("pose-0");
  });
  it("does not bridge loss/limited tracking", () => {
    for (const tracking of ["lost", "limited"] as const) {
      const h = seeded(); unknown(observe(h, event(50, 9, 0, { tracking }))); unknown(observe(h, event(100, 10)));
      expect(observe(h, event(200, 11)).from?.eventId).toBe("pose-100");
    }
  });
  it("unavailable VIO signal invalidates the prior pair", () => {
    const h = seeded(); observe(h, { kind: "signal-status", eventId: "lost", receivedSessionMs: 10, clock: clock(10), signal: "vio", status: "failed", reason: "lost" });
    unknown(observe(h, event(100, 2)));
  });
  it("never joins incompatible provider/frame/floor/version/clock contexts", () => {
    for (const patch of [{ providerId: "other" }, { frameId: "other" }, { frameEpoch: "other" }, { physicalFloorId: "upper" }, { providerVersion: "other" }, { nativeBuildId: "other" }] as Partial<IndoorPose>[]) {
      unknown(observe(seeded(), event(100, 100, 0, patch)));
    }
    for (const c of [{ id: "other" }, { epoch: "other" }, { semantics: "receipt-only" }] as Partial<IndoorClock>[]) unknown(observe(seeded(), event(100, 100, 0, {}, c)));
  });
  it("rejects unknown axis/qualification, negative errors and nonfinite positions", () => {
    for (const patch of [{ horizontalHandedness: "unknown" }, { qualification: "unknown" }, { qualification: "qualified" }, { reportedErrorM: -1 }, { reportedErrorM: NaN }, { xM: Infinity }] as Partial<IndoorPose>[]) unknown(observe(seeded(), event(100, 1, 0, patch)));
  });
  it("screens stale/future receipt and invalid query time", () => {
    unknown(observe(seeded(), event(100, 1), 1101)); unknown(observe(seeded(), event(100, 1), 99)); unknown(observe(seeded(), event(100, 1), NaN));
  });
  it("cannot hide received-clock rollback behind a progressing source clock", () => {
    const h = new IndoorTranslationDirection(); observe(h, event(100)); const e = event(99, 1, 0, {}, { value: 101 });
    expect(observe(h, e, 101).reason).toBe("source-order-invalid");
  });
  it("rejects overflow instead of emitting a plausible angle", () => {
    const h = new IndoorTranslationDirection(); observe(h, event(0, -Number.MAX_VALUE)); unknown(observe(h, event(100, Number.MAX_VALUE)));
  });
  it("copies raw endpoint provenance and cannot be changed through caller/result mutation", () => {
    const h = new IndoorTranslationDirection(); const first = event(); observe(h, first); first.clock.value = 999; if (first.kind === "provider-pose") first.pose.xM = 999;
    const r = observe(h, event(100, 1)); expect(r.from?.clock.value).toBe(0); expect(r.displacementM).toBe(1);
    expect(Object.isFrozen(r)).toBe(true); expect(Object.isFrozen(r.from?.clock)).toBe(true); expect(Object.isFrozen(r.unitVector)).toBe(true);
    expect(observe(h, event(200, 2)).from?.eventId).toBe("pose-100");
  });
  it("is causal when replaying a prefix and ignores future objects until consumed", () => {
    const h = seeded(); const future = event(1000, -100); const r = observe(h, event(100, 1));
    if (future.kind === "provider-pose") future.pose.xM = 999; expect(r.providerDirectionRad).toBe(0); expect(r.to?.eventId).toBe("pose-100");
  });
  it("validates finite bounded availability settings", () => {
    for (const options of [{ minDisplacementM: 0 }, { maxGapMs: -1 }, { maxReceiptAgeMs: Infinity }, { maxGapMs: 10001 }]) expect(() => new IndoorTranslationDirection(options)).toThrow(RangeError);
  });
});
