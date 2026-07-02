import { describe, expect, it } from "vitest";
import {
  BACKGROUND_WARM_STAGGER_MS,
  ROUTE_PAYLOAD_GRACE_MS,
  planWarmSchedule,
  walkthroughPathFor,
} from "./walkthrough-viewer-registry-warm";

describe("planWarmSchedule", () => {
  it("skips walkthroughs that already have a mounted viewer", () => {
    const plan = planWarmSchedule({
      walkthroughIds: ["wt-1", "wt-2"],
      mountedWalkthroughIds: new Set(["wt-1"]),
      currentPath: "/",
      routePayloadPendingIds: new Set(),
    });

    expect(plan).toEqual([{ walkthroughId: "wt-2", delayMs: 0 }]);
  });

  it("gives the current-route walkthrough a grace delay instead of an immediate warm", () => {
    const plan = planWarmSchedule({
      walkthroughIds: ["wt-1", "wt-2"],
      mountedWalkthroughIds: new Set(),
      currentPath: walkthroughPathFor("wt-1"),
      routePayloadPendingIds: new Set(),
    });

    expect(plan).toEqual([
      { walkthroughId: "wt-1", delayMs: ROUTE_PAYLOAD_GRACE_MS },
      { walkthroughId: "wt-2", delayMs: 0 },
    ]);
  });

  it("defers a walkthrough with a route payload in flight even before the URL updates", () => {
    const plan = planWarmSchedule({
      walkthroughIds: ["wt-1"],
      mountedWalkthroughIds: new Set(),
      currentPath: "/",
      routePayloadPendingIds: new Set(["wt-1"]),
    });

    expect(plan).toEqual([
      { walkthroughId: "wt-1", delayMs: ROUTE_PAYLOAD_GRACE_MS },
    ]);
  });

  it("staggers restored background tabs instead of warming them simultaneously", () => {
    const plan = planWarmSchedule({
      walkthroughIds: ["wt-1", "wt-2", "wt-3"],
      mountedWalkthroughIds: new Set(),
      currentPath: "/",
      routePayloadPendingIds: new Set(),
    });

    expect(plan).toEqual([
      { walkthroughId: "wt-1", delayMs: 0 },
      { walkthroughId: "wt-2", delayMs: BACKGROUND_WARM_STAGGER_MS },
      { walkthroughId: "wt-3", delayMs: 2 * BACKGROUND_WARM_STAGGER_MS },
    ]);
  });

  it("does not count the route-delivered walkthrough against the background stagger", () => {
    const plan = planWarmSchedule({
      walkthroughIds: ["wt-active", "wt-bg"],
      mountedWalkthroughIds: new Set(),
      currentPath: walkthroughPathFor("wt-active"),
      routePayloadPendingIds: new Set(),
    });

    expect(plan).toEqual([
      { walkthroughId: "wt-active", delayMs: ROUTE_PAYLOAD_GRACE_MS },
      { walkthroughId: "wt-bg", delayMs: 0 },
    ]);
  });

  it("plans each walkthrough only once even if it appears in multiple tabs", () => {
    const plan = planWarmSchedule({
      walkthroughIds: ["wt-1", "wt-1"],
      mountedWalkthroughIds: new Set(),
      currentPath: "/",
      routePayloadPendingIds: new Set(),
    });

    expect(plan).toEqual([{ walkthroughId: "wt-1", delayMs: 0 }]);
  });
});
