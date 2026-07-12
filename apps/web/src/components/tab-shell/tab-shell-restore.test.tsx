// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { STORAGE_KEY } from "./tab-state";
import { TabShell } from "./tab-shell";

const mocks = vi.hoisted(() => ({
  routerPush: vi.fn(),
  routerPrefetch: vi.fn(),
  warmWalkthrough: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({
    push: mocks.routerPush,
    prefetch: mocks.routerPrefetch,
  }),
}));

vi.mock("next/dynamic", () => ({
  default: () =>
    function DynamicViewerStub() {
      return null;
    },
}));

vi.mock("@/components/viewer/walkthrough-viewer", () => ({
  WalkthroughViewer: () => null,
}));

vi.mock("./use-walkthrough-viewer-registry", () => ({
  useWalkthroughViewerRegistry: () => ({
    viewerRegistry: new Map(),
    mountedViewerEntries: [],
    warmWalkthrough: mocks.warmWalkthrough,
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
  markBrowserMetricStart: vi.fn(),
  recordBrowserMetricEnd: vi.fn(),
}));

afterEach(cleanup);

beforeEach(() => {
  mocks.routerPush.mockReset();
  mocks.routerPrefetch.mockReset();
  mocks.warmWalkthrough.mockReset();
  window.history.replaceState(null, "", "/");
  window.localStorage.clear();
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify([
      { kind: "home" },
      { kind: "walkthrough", walkthroughId: "wt-1", name: "Lobby" },
    ]),
  );
});

describe("TabShell restore", () => {
  it("reopens a saved walkthrough without replacing the mounted Home route", async () => {
    render(
      <TabShell user={user}>
        <div>Home content</div>
      </TabShell>,
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "Reopen tabs" }),
    );

    await waitFor(() =>
      expect(mocks.warmWalkthrough).toHaveBeenCalledWith("wt-1"),
    );
    expect(mocks.routerPush).not.toHaveBeenCalledWith(
      "/walkthroughs/wt-1",
      expect.anything(),
    );
    expect(window.location.pathname).toBe("/walkthroughs/wt-1");
  });
});

const user = {
  id: "user-1",
  email: "user@example.com",
  displayName: "User",
  accountPlan: "free" as const,
  billingPlanId: "free" as const,
  preferences: DEFAULT_USER_PREFERENCES,
};
