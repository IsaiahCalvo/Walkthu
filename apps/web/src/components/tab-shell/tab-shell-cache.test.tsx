// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TabShell } from "./tab-shell";

const mocks = vi.hoisted(() => ({
  pathname: "/",
  tabs: [{ kind: "home" }] as Array<
    | { kind: "home" }
    | { kind: "walkthrough"; walkthroughId: string; name: string }
  >,
  activeIndex: 0,
  viewerIds: [] as string[],
  activateHome: vi.fn(),
  activateWalkthrough: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("next/dynamic", () => ({
  default: () =>
    function DynamicViewerStub() {
      return <div data-testid="viewer-stub" />;
    },
}));

vi.mock("./tab-state", () => ({
  useTabState: () => ({
    tabs: mocks.tabs,
    activeIndex: mocks.activeIndex,
    showRestorePrompt: false,
    restoreTabCount: 0,
    openWalkthrough: vi.fn(),
    closeTab: vi.fn(),
    setActive: vi.fn(),
    acceptRestore: vi.fn(),
    declineRestore: vi.fn(),
    applyHydratedTabs: vi.fn(),
  }),
}));

vi.mock("./use-tab-shell-hydration", () => ({
  useTabShellHydration: () => ({ hydratedTabsRef: { current: mocks.tabs } }),
}));

vi.mock("./use-tab-activation", () => ({
  useTabActivation: () => ({
    activateHome: mocks.activateHome,
    activateWalkthrough: mocks.activateWalkthrough,
  }),
}));

vi.mock("./use-walkthrough-viewer-registry", () => ({
  useWalkthroughViewerRegistry: () => ({
    viewerRegistry: new Map(mocks.viewerIds.map((id) => [id, {}])),
    mountedViewerEntries: mocks.viewerIds.map((id) => [id, { id }]),
    warmWalkthrough: vi.fn(),
    closeWalkthroughViewer: vi.fn(),
  }),
}));

vi.mock("./use-tab-shell-preferences", () => ({
  useTabShellPreferences: () => ({
    transcriptionMode: "auto",
    nodeToolbarVisibleCount: 6,
  }),
}));

vi.mock("./use-home-stat-deltas", () => ({ useHomeStatDeltas: () => undefined }));
vi.mock("./use-disable-native-zoom", () => ({ useDisableNativeZoom: () => undefined }));
vi.mock("./tab-strip", () => ({ TabStrip: () => null }));
vi.mock("@/lib/performance/browser-metrics", () => ({
  recordBrowserMetricEnd: vi.fn(),
}));

afterEach(cleanup);

beforeEach(() => {
  mocks.pathname = "/";
  mocks.tabs = [{ kind: "home" }];
  mocks.activeIndex = 0;
  mocks.viewerIds = [];
});

describe("TabShell Home retention", () => {
  it("does not replace cached Home with stale walkthrough route children", () => {
    const { rerender } = render(
      <TabShell user={user}>
        <div data-testid="home-content">Home content</div>
      </TabShell>,
    );

    mocks.pathname = "/walkthroughs/wt-1";
    mocks.tabs = [
      { kind: "home" },
      { kind: "walkthrough", walkthroughId: "wt-1", name: "Lobby" },
    ];
    mocks.activeIndex = 1;
    mocks.viewerIds = ["wt-1"];
    rerender(
      <TabShell user={user}>
        <div data-testid="walkthrough-route-content" />
      </TabShell>,
    );

    mocks.pathname = "/";
    mocks.activeIndex = 0;
    rerender(
      <TabShell user={user}>
        <div data-testid="walkthrough-route-content" />
      </TabShell>,
    );

    expect(screen.getByTestId("home-content")).toBeInTheDocument();
    expect(
      screen.queryByTestId("walkthrough-route-content"),
    ).not.toBeInTheDocument();
  });

  it("keeps Home laid out while a cached viewer is visible", () => {
    mocks.tabs = [
      { kind: "home" },
      { kind: "walkthrough", walkthroughId: "wt-1", name: "Lobby" },
    ];
    mocks.activeIndex = 1;
    mocks.viewerIds = ["wt-1"];

    render(
      <TabShell user={user}>
        <div data-testid="home-content">Home content</div>
      </TabShell>,
    );

    expect(screen.getByTestId("home-content").parentElement).not.toHaveStyle({
      display: "none",
    });
    expect(screen.getByTestId("viewer-stub")).toBeInTheDocument();
  });
});

const user = {
  id: "user-1",
  email: "user@example.com",
  displayName: "User",
  accountPlan: "free" as const,
  billingPlanId: "free" as const,
  preferences: {} as never,
};
