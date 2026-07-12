// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { TabShell } from "./tab-shell";

const closeTabMock = vi.hoisted(() => vi.fn());
const tabs = [
  { kind: "home" as const },
  {
    kind: "walkthrough" as const,
    walkthroughId: "walk-1",
    name: "Lobby",
  },
];

vi.mock("next/navigation", () => ({
  usePathname: () => "/walkthroughs/walk-1",
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("./tab-state", () => ({
  useTabState: () => ({
    tabs,
    activeIndex: 1,
    showRestorePrompt: false,
    restoreTabCount: 0,
    openWalkthrough: vi.fn(),
    closeTab: closeTabMock,
    setActive: vi.fn(),
    acceptRestore: vi.fn(),
    declineRestore: vi.fn(),
    applyHydratedTabs: vi.fn(),
  }),
}));

vi.mock("./use-tab-shell-hydration", () => ({
  useTabShellHydration: () => ({ hydratedTabsRef: { current: tabs } }),
}));

vi.mock("./use-tab-activation", () => ({
  useTabActivation: () => ({
    activateHome: vi.fn(),
    activateWalkthrough: vi.fn(),
  }),
}));

vi.mock("./use-tab-shell-preferences", () => ({
  useTabShellPreferences: () => ({
    transcriptionMode: "auto",
    nodeToolbarVisibleCount: 6,
  }),
}));

vi.mock("./use-home-stat-deltas", () => ({ useHomeStatDeltas: () => undefined }));
vi.mock("./use-disable-native-zoom", () => ({
  useDisableNativeZoom: () => undefined,
}));
vi.mock("@/components/viewer/walkthrough-viewer", () => ({
  WalkthroughViewer: () => <div data-testid="viewer" />,
}));

beforeEach(() => {
  vi.useFakeTimers();
  closeTabMock.mockReset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  window.__walkthroughPayloadRegistry = new Map([
    ["walk-1", walkthroughDetails()],
  ]);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.__walkthroughPayloadRegistry = undefined;
});

describe("TabShell close integration", () => {
  it("removes the viewer and cancels its queued full retry from the tab X", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <TabShell user={user}>
        <div data-testid="route-content">Home</div>
      </TabShell>,
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId("viewer")).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Some walkthrough content didn’t load")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Close tab" }));

    expect(closeTabMock).toHaveBeenCalledWith(1);
    expect(screen.queryByTestId("viewer")).toBeNull();
    expect(window.__walkthroughPayloadRegistry?.has("walk-1")).toBe(false);
    expect(screen.queryByText("Some walkthrough content didn’t load")).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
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

function walkthroughDetails(): WalkthroughDetails {
  return {
    id: "walk-1",
    name: "Lobby",
    address: null,
    status: "ready",
    updated_at: "2026-07-12T00:00:00.000Z",
    owner_id: "user-1",
    detailLevel: "initial",
    nodeContentAudit: {},
    nodeContentAuditComplete: true,
    floors: [],
    shares: [],
    nodes: [],
    nodeTypes: [],
    templates: [],
    mediaAssets: [],
    notes: [],
    audioRecordings: [],
    transcripts: [],
    transcriptCues: [],
    transcriptInsights: [],
    actionItems: [],
    nodeMedia: {},
    nodeAudio: {},
    globalMedia: [],
    nodeNotes: {},
    walkthroughNotes: null,
    activeRecording: null,
    latestCompletedRecording: null,
    hasCleanedTranscript: false,
    audioRanges: [],
    annotationsByPage: {},
  };
}
