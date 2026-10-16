import { describe, expect, it } from "vitest";
import { registeredMovementVector } from "./movement-estimate";
import { movementEstimateFixture } from "./movement-estimate-fixture";

describe("conditional movement under actual page registration", () => {
  it.each([["right-handed-up", .6, -.8], ["left-handed-up", -.6, .8]] as const)("uses the %s similarity derivative, not phone yaw", (hand, x, y) => {
    const f = movementEstimateFixture(hand);
    expect(f.snapshot().pageEstimate?.registration.a).toBeCloseTo(40);
    expect(f.snapshot().pageEstimate?.registration.b).toBeCloseTo(30);
    expect(registeredMovementVector(f.snapshot(), f.direction())?.x).toBeCloseTo(x);
    expect(registeredMovementVector(f.snapshot(), f.direction())?.y).toBeCloseTo(y);
    expect(f.direction()).toMatchObject({ walkingState: "unknown", walkingHeadingRad: null, angularErrorRad: null });
  });
  it("requires a fresh exact selected event/provider/frame and registered in-sheet estimate", () => {
    const f = movementEstimateFixture(), s = f.snapshot(), d = f.direction();
    for (const frame of [{ ...d.frame!, providerId: "other" }, { ...d.frame!, frameEpoch: "other" }, { ...d.frame!, frameId: "other" }])
      expect(registeredMovementVector(s, { ...d, frame })).toBeNull();
    expect(registeredMovementVector(s, { ...d, to: { ...d.to!, eventId: "other" } })).toBeNull();
    expect(registeredMovementVector({ ...s, atSessionMs: 1301 }, d)).toBeNull();
    expect(registeredMovementVector({ ...s, atSessionMs: 299 }, d)).toBeNull();
    expect(registeredMovementVector({ ...s, pageEstimate: null }, d)).toBeNull();
    expect(registeredMovementVector({ ...s, state: "outside-sheet" }, d)).toBeNull();
    expect(registeredMovementVector({ ...s, mode: "paused" }, d)).toBeNull();
  });
  it("hides on fix, loss, pause or a frame change rather than keeping a last arrow", () => {
    for (const action of ["fix", "loss", "pause", "epoch"] as const) {
      const f = movementEstimateFixture();
      if (action === "fix") f.fix(350, 300, 200);
      if (action === "loss") f.pose(350, 2, 1, { tracking: "lost" });
      if (action === "epoch") f.pose(350, 2, 1, { frameEpoch: "new" });
      if (action === "pause") f.send({ ...f.envelope(350), kind: "tracking-control", action: "pause" });
      expect(registeredMovementVector(f.snapshot(350), f.direction())).toBeNull();
    }
  });
  it("rejects inconsistent handedness/geometry and degenerate/nonfinite registrations", () => {
    const f = movementEstimateFixture(), s = f.snapshot(), page = s.pageEstimate!;
    for (const registration of [{ ...page.registration, providerYSign: 1 as const }, { ...page.registration, a: 0, b: 0 },
      { ...page.registration, b: Infinity }, { ...page.registration, assetId: "stale" }, { ...page.registration, width: 0 }])
      expect(registeredMovementVector({ ...s, pageEstimate: { ...page, registration } }, f.direction())).toBeNull();
  });
});
