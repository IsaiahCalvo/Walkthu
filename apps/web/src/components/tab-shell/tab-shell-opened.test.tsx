// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { TabShell } from "./tab-shell";

const state = vi.hoisted(() => ({
  activeIndex: 0,
  viewerRegistry: new Map<string, unknown>(),
}));
const markWalkthroughOpened = vi.hoisted(() => vi.fn(() => Promise.resolve()));

vi.mock("@/lib/walkthrough-opened", () => ({ markWalkthroughOpened }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("./tab-state", () => ({
  useTabState: () => ({
    tabs: [
      { kind: "home" as const },
      { kind: "walkthrough" as const, walkthroughId: "walk-1", name: "Lobby" },
      { kind: "walkthrough" as const, walkthroughId: "walk-2", name: "Roof" },
    ],
    activeIndex: state.activeIndex,
    openWalkthrough: vi.fn(),
    nameTabs: vi.fn(),
    closeTab: vi.fn(),
    setActive: vi.fn(),
    applyHydratedTabs: vi.fn(),
  }),
}));
vi.mock("./use-tab-shell-hydration", () => ({ useTabShellHydration: () => undefined }));
vi.mock("./use-tab-activation", () => ({
  useTabActivation: () => ({ activateHome: vi.fn(), activateWalkthrough: vi.fn() }),
}));
vi.mock("./use-walkthrough-viewer-registry", () => ({
  useWalkthroughViewerRegistry: () => ({
    viewerRegistry: state.viewerRegistry as Map<string, WalkthroughDetails>,
    viewerLoadErrors: new Map(),
    goneWalkthroughs: new Map(),
    warmingWalkthroughIds: new Set(),
    mountedViewerEntries: [],
    warmWalkthrough: vi.fn(),
    retryWalkthrough: vi.fn(),
    closeWalkthroughViewer: vi.fn(),
  }),
}));
vi.mock("./use-tab-shell-preferences", () => ({
  useTabShellPreferences: () => ({ transcriptionMode: "auto", nodeToolbarVisibleCount: 6 }),
}));
vi.mock("./use-home-stat-deltas", () => ({ useHomeStatDeltas: () => undefined }));
vi.mock("./use-disable-native-zoom", () => ({ useDisableNativeZoom: () => undefined }));

const user = { id: "user-1", email: "a@example.com" } as Parameters<typeof TabShell>[0]["user"];
const shell = () => (
  <TabShell user={user}>
    <div>Home</div>
  </TabShell>
);

beforeEach(() => {
  state.activeIndex = 0;
  state.viewerRegistry = new Map();
  markWalkthroughOpened.mockClear();
});
afterEach(cleanup);

describe("Last opened (KAL-998)", () => {
  it("marks a walkthrough opened from Home once it is on screen, not while it loads", () => {
    const { rerender } = render(shell());
    state.activeIndex = 1;
    rerender(shell());
    expect(markWalkthroughOpened).not.toHaveBeenCalled();

    state.viewerRegistry = new Map([["walk-1", {}]]);
    rerender(shell());
    rerender(shell());
    expect(markWalkthroughOpened).toHaveBeenCalledTimes(1);
    expect(markWalkthroughOpened).toHaveBeenCalledWith("user-1", "walk-1");
  });

  it("counts opening it again from Home, but not going between open tabs", () => {
    state.viewerRegistry = new Map([["walk-1", {}], ["walk-2", {}]]);
    const { rerender } = render(shell());
    for (const index of [1, 2, 1, 2]) {
      state.activeIndex = index;
      rerender(shell());
    }
    expect(markWalkthroughOpened.mock.calls).toEqual([["user-1", "walk-1"], ["user-1", "walk-2"]]);

    for (const index of [0, 1]) {
      state.activeIndex = index;
      rerender(shell());
    }
    expect(markWalkthroughOpened).toHaveBeenCalledTimes(3);
  });
});
