// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import {
  consumePendingWalkthroughOpen,
  dispatchQueuedWalkthroughOpen,
} from "@/lib/walkthrough-open-queue";
import {
  activateHomeRoute,
  activateWalkthroughRoute,
  openWalkthroughFromApp,
  useTabActivation,
} from "./use-tab-activation";
import type { UseTabStateReturn } from "./tab-state";

afterEach(() => {
  consumePendingWalkthroughOpen();
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("tab activation routing", () => {
  it("uses history for cached home activation away from /", () => {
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

  it("opens app walkthroughs through shallow history and one warm path", () => {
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

describe("walkthrough.close routing", () => {
  it("cleans up an active walkthrough and routes to Home", () => {
    window.history.replaceState(null, "", "/walkthroughs/walk-1");
    const env = renderActivationHook({
      tabs: [
        { kind: "home" },
        { kind: "walkthrough", walkthroughId: "walk-1", name: "Lobby" },
      ],
      activeIndex: 1,
      viewerIds: ["walk-1"],
    });

    act(() => {
      dispatchWalkthroughEvent("walkthrough.close", {
        walkthroughId: "walk-1",
      });
    });

    expect(env.closeWalkthroughViewer).toHaveBeenCalledWith("walk-1");
    expect(env.closeTab).toHaveBeenCalledWith(1);
    expect(window.location.pathname).toBe("/");
    expect(
      env.closeWalkthroughViewer.mock.invocationCallOrder[0],
    ).toBeLessThan(env.closeTab.mock.invocationCallOrder[0]!);
  });

  it("routes to the preceding walkthrough after closing the active tab", () => {
    window.history.replaceState(null, "", "/walkthroughs/walk-2");
    const env = renderActivationHook({
      tabs: [
        { kind: "home" },
        { kind: "walkthrough", walkthroughId: "walk-1", name: "Lobby" },
        { kind: "walkthrough", walkthroughId: "walk-2", name: "Roof" },
      ],
      activeIndex: 2,
      viewerIds: ["walk-1", "walk-2"],
    });

    act(() => {
      dispatchWalkthroughEvent("walkthrough.close", {
        walkthroughId: "walk-2",
      });
    });

    expect(env.closeWalkthroughViewer).toHaveBeenCalledWith("walk-2");
    expect(env.closeTab).toHaveBeenCalledWith(2);
    expect(window.location.pathname).toBe("/walkthroughs/walk-1");
  });

  it("does not change routes when the close event targets an inactive tab", () => {
    window.history.replaceState(null, "", "/walkthroughs/walk-2");
    const env = renderActivationHook({
      tabs: [
        { kind: "home" },
        { kind: "walkthrough", walkthroughId: "walk-1", name: "Lobby" },
        { kind: "walkthrough", walkthroughId: "walk-2", name: "Roof" },
      ],
      activeIndex: 2,
      viewerIds: ["walk-1", "walk-2"],
    });

    act(() => {
      dispatchWalkthroughEvent("walkthrough.close", {
        walkthroughId: "walk-1",
      });
    });

    expect(env.closeWalkthroughViewer).toHaveBeenCalledWith("walk-1");
    expect(env.closeTab).toHaveBeenCalledWith(1);
    expect(window.location.pathname).toBe("/walkthroughs/walk-2");
    expect(env.routerPush).not.toHaveBeenCalled();
  });
});

describe("walkthrough.open hydration queue", () => {
  it("replays a Home click dispatched before the tab-shell listener mounts", () => {
    dispatchQueuedWalkthroughOpen({
      walkthroughId: "walk-early",
      name: "Early lobby",
    });

    const env = renderActivationHook({
      tabs: [{ kind: "home" }],
      activeIndex: 0,
      viewerIds: [],
    });

    expect(env.openWalkthrough).toHaveBeenCalledWith(
      "walk-early",
      "Early lobby",
    );
    expect(env.warmWalkthrough).toHaveBeenCalledWith("walk-early");
    expect(window.location.pathname).toBe("/walkthroughs/walk-early");
  });

  it("updates open tab label on walkthrough.renamed without opening or switching tabs (#379)", () => {
    const env = renderActivationHook({
      tabs: [{ kind: "home" }],
      activeIndex: 0,
      viewerIds: [],
    });

    act(() => {
      dispatchWalkthroughEvent("walkthrough.renamed", {
        walkthroughId: "wt-home-rename",
        name: "Pass28 Walk QA-edit",
      });
    });

    expect(env.openWalkthrough).not.toHaveBeenCalled();
    expect(env.nameTabs).toHaveBeenCalledWith(
      new Map([["wt-home-rename", "Pass28 Walk QA-edit"]]),
    );
    expect(window.location.pathname).toBe("/");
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

function renderActivationHook({
  tabs,
  activeIndex,
  viewerIds,
}: {
  tabs: UseTabStateReturn["tabs"];
  activeIndex: number;
  viewerIds: string[];
}) {
  const closeTab = vi.fn();
  const closeWalkthroughViewer = vi.fn();
  const openWalkthrough = vi.fn();
  const nameTabs = vi.fn();
  const warmWalkthrough = vi.fn();
  const routerPush = vi.fn();
  const setActive = vi.fn();
  const tab = {
    tabs,
    activeIndex,
    closeTab,
    openWalkthrough,
    nameTabs,
    setActive,
    reorderTabs: vi.fn(),
    applyHydratedTabs: vi.fn(),
  } satisfies UseTabStateReturn;

  const { result } = renderHook(() =>
    useTabActivation({
      tab,
      router: { push: routerPush },
      hasCachedHome: true,
      viewerRegistry: new Map(viewerIds.map((id) => [id, {}])),
      warmWalkthrough,
      closeWalkthroughViewer,
    }),
  );

  return {
    activateHome: result.current.activateHome,
    closeTab,
    closeWalkthroughViewer,
    openWalkthrough,
    nameTabs,
    routerPush,
    setActive,
    warmWalkthrough,
  };
}

describe("SPA navigation and Home tab sync (#371)", () => {
  it("switches to the Home tab immediately when SPA navigation routes to /?section=settings from an active walk", async () => {
    const { navigateTo } = await import("@/lib/web-runtime/navigation");
    const { addWalkthroughEventListener } = await import("@/lib/walkthrough-events");
    window.history.replaceState(null, "", "/walkthroughs/walk-1");

    const activated: unknown[] = [];
    const removeListener = addWalkthroughEventListener("walkthrough.tab.activated", (event) => {
      activated.push(event.detail);
    });

    const env = renderActivationHook({
      tabs: [
        { kind: "home" },
        { kind: "walkthrough", walkthroughId: "walk-1", name: "Pass28 Walk QA-edit" },
      ],
      activeIndex: 1,
      viewerIds: ["walk-1"],
    });

    act(() => {
      navigateTo("/?section=settings");
    });

    removeListener();
    expect(window.location.pathname).toBe("/");
    expect(window.location.search).toBe("?section=settings");
    expect(env.setActive).toHaveBeenCalledWith(0);
    expect(activated).toEqual([{ kind: "home", cached: true, path: "/" }]);
  });

  it("notifies SpaRouterProvider on cached Home activation without double-dispatching tab activation", async () => {
    const { SPA_NAV_EVENT } = await import("@/lib/web-runtime/navigation");
    const { addWalkthroughEventListener } = await import("@/lib/walkthrough-events");
    window.history.replaceState(null, "", "/walkthroughs/walk-1");

    const navEvents: unknown[] = [];
    const onNav = (event: Event) => navEvents.push((event as CustomEvent).detail);
    window.addEventListener(SPA_NAV_EVENT, onNav);

    const activated: unknown[] = [];
    const removeListener = addWalkthroughEventListener("walkthrough.tab.activated", (event) => {
      activated.push(event.detail);
    });

    const env = renderActivationHook({
      tabs: [
        { kind: "home" },
        { kind: "walkthrough", walkthroughId: "walk-1", name: "Pass28 Walk QA-edit" },
      ],
      activeIndex: 1,
      viewerIds: ["walk-1"],
    });

    act(() => {
      env.activateHome();
    });

    window.removeEventListener(SPA_NAV_EVENT, onNav);
    removeListener();
    expect(window.location.pathname).toBe("/");
    expect(window.location.search).toBe("");
    expect(navEvents).toEqual([{ source: "tab-shell" }]);
    expect(activated).toEqual([{ kind: "home", cached: true, path: "/" }]);
  });
});

describe("tabForPath", () => {
  it("maps Home and walkthrough addresses to their tabs", async () => {
    const { tabForPath } = await import("./use-tab-activation");
    expect(tabForPath("/")).toEqual({ kind: "home" });
    expect(tabForPath("/walkthroughs/abc-123")).toEqual({
      kind: "walkthrough",
      walkthroughId: "abc-123",
    });
    expect(tabForPath("/walkthroughs/abc-123/")).toEqual({
      kind: "walkthrough",
      walkthroughId: "abc-123",
    });
    expect(tabForPath("/auth")).toBeNull();
  });
});
