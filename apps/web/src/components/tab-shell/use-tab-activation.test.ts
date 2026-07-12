import { describe, expect, it, vi } from "vitest";
import {
  activateHomeRoute,
  activateWalkthroughRoute,
  openWalkthroughFromApp,
} from "./use-tab-activation";

describe("tab activation routing", () => {
  it("uses native history for cached home activation away from /", () => {
    const env = mockActivationEnvironment("/walkthroughs/wt-1");

    activateHomeRoute({
      ...env,
      hasCachedHome: true,
    });

    expect(env.historyPush).toHaveBeenCalledWith("/");
    expect(env.routerPush).not.toHaveBeenCalled();
    expect(env.dispatchActivated).toHaveBeenCalledWith({
      kind: "home",
      cached: true,
      path: "/",
    });
  });

  it("uses router navigation when home is not cached", () => {
    const env = mockActivationEnvironment("/walkthroughs/wt-1");

    activateHomeRoute({
      ...env,
      hasCachedHome: false,
    });

    expect(env.historyPush).not.toHaveBeenCalled();
    expect(env.routerPush).toHaveBeenCalledWith("/");
    expect(env.dispatchActivated).toHaveBeenCalledWith({
      kind: "home",
      cached: false,
      path: "/",
    });
  });

  it("pushes walkthrough history and warms missing viewer payloads", () => {
    const env = mockActivationEnvironment("/");
    const warmWalkthrough = vi.fn();

    activateWalkthroughRoute({
      ...env,
      walkthroughId: "wt-1",
      cached: false,
      warmWalkthrough,
    });

    expect(env.historyPush).toHaveBeenCalledWith("/walkthroughs/wt-1");
    expect(env.dispatchActivated).toHaveBeenCalledWith({
      kind: "walkthrough",
      walkthroughId: "wt-1",
      cached: false,
      path: "/walkthroughs/wt-1",
    });
    expect(warmWalkthrough).toHaveBeenCalledWith("wt-1");
  });

  it("opens app walkthroughs through shallow history instead of a route fetch", () => {
    const env = mockActivationEnvironment("/");
    const openWalkthrough = vi.fn();
    const warmWalkthrough = vi.fn();

    openWalkthroughFromApp({
      ...env,
      walkthroughId: "wt-1",
      name: "Lobby",
      cached: false,
      openWalkthrough,
      warmWalkthrough,
    });

    expect(openWalkthrough).toHaveBeenCalledWith("wt-1", "Lobby");
    expect(env.historyPush).toHaveBeenCalledWith("/walkthroughs/wt-1");
    expect(env.routerPush).not.toHaveBeenCalled();
    expect(warmWalkthrough).toHaveBeenCalledWith("wt-1");
  });

  it("does not rewrite history or warm payloads for already-active cached walkthroughs", () => {
    const env = mockActivationEnvironment("/walkthroughs/wt-1");
    const warmWalkthrough = vi.fn();

    activateWalkthroughRoute({
      ...env,
      walkthroughId: "wt-1",
      cached: true,
      warmWalkthrough,
    });

    expect(env.historyPush).not.toHaveBeenCalled();
    expect(env.dispatchActivated).toHaveBeenCalledWith({
      kind: "walkthrough",
      walkthroughId: "wt-1",
      cached: true,
      path: "/walkthroughs/wt-1",
    });
    expect(warmWalkthrough).not.toHaveBeenCalled();
  });
});

function mockActivationEnvironment(currentPath: string) {
  return {
    currentPath,
    historyPush: vi.fn(),
    routerPush: vi.fn(),
    dispatchActivated: vi.fn(),
    logActivated: vi.fn(),
  };
}
