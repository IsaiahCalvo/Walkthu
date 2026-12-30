// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { TabShell } from "./tab-shell";

const registryMock = vi.hoisted(() => ({
  viewerRegistry: new Map<string, WalkthroughDetails>(),
  viewerLoadErrors: new Map<
    string,
    { stage: "initial" | "full"; message: string }
  >(),
  goneWalkthroughs: new Map<string, "not-found" | "archived" | "wrong-account">(),
  warmingWalkthroughIds: new Set(["walk-1"]),
  mountedViewerEntries: [] as Array<[string, WalkthroughDetails]>,
  warmWalkthrough: vi.fn(),
  retryWalkthrough: vi.fn(),
  closeWalkthroughViewer: vi.fn(),
}));
const tabStateMocks = vi.hoisted(() => ({
  closeTab: vi.fn(),
}));
const activationMocks = vi.hoisted(() => ({
  activateHome: vi.fn(),
  activateWalkthrough: vi.fn(),
}));

const pathMock = vi.hoisted(() => ({ at: "/walkthroughs/walk-1" }));
const phoneMock = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/phone-layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/phone-layout")>()),
  usePhoneLayout: () => phoneMock.on,
}));

const tabs = [
  { kind: "home" as const },
  {
    kind: "walkthrough" as const,
    walkthroughId: "walk-1",
    name: "Lobby",
  },
];

vi.mock("next/navigation", () => ({
  usePathname: () => pathMock.at,
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("./tab-state", () => ({
  useTabState: () => ({
    tabs,
    activeIndex: 1,
    openWalkthrough: vi.fn(),
    nameTabs: vi.fn(),
    closeTab: tabStateMocks.closeTab,
    setActive: vi.fn(),
    applyHydratedTabs: vi.fn(),
  }),
}));

vi.mock("./use-tab-shell-hydration", () => ({
  useTabShellHydration: () => undefined,
}));

vi.mock("./use-tab-activation", () => ({
  useTabActivation: () => activationMocks,
}));

vi.mock("./use-walkthrough-viewer-registry", () => ({
  useWalkthroughViewerRegistry: () => registryMock,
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
vi.mock("./deferred-walkthrough-viewer", () => ({
  DeferredWalkthroughViewer: () => <div data-testid="viewer" />,
}));

beforeEach(() => {
  phoneMock.on = false;
  registryMock.viewerRegistry = new Map();
  registryMock.goneWalkthroughs = new Map();
  pathMock.at = "/walkthroughs/walk-1";
  registryMock.viewerLoadErrors = new Map();
  registryMock.warmingWalkthroughIds = new Set(["walk-1"]);
  registryMock.mountedViewerEntries = [];
  registryMock.retryWalkthrough.mockReset();
  registryMock.closeWalkthroughViewer.mockReset();
  tabStateMocks.closeTab.mockReset();
  activationMocks.activateHome.mockReset();
  activationMocks.activateWalkthrough.mockReset();
});

afterEach(cleanup);

describe("TabShell viewer loading state", () => {
  it("shows a truthful viewer shell while the active payload is warming", () => {
    render(
      <TabShell user={user}>
        <div data-testid="stale-route-content">Home</div>
      </TabShell>,
    );

    const shell = screen.getByTestId("walkthrough-viewer");
    expect(shell.getAttribute("data-loading")).toBe("true");
    expect(shell.textContent).toContain("Lobby");
    expect(screen.getByLabelText("Loading walkthrough")).toBe(shell);
    expect(screen.queryByTestId("stale-route-content")).toBeNull();
  });

  it("on a phone, gives the opening walkthrough its own layer so it can slide in over Home (KAL-963)", () => {
    phoneMock.on = true;
    const { container } = render(
      <TabShell user={user}>
        <div data-testid="stale-route-content">Home</div>
      </TabShell>,
    );

    const shell = screen.getByTestId("walkthrough-viewer");
    expect(shell.getAttribute("data-loading")).toBe("true");
    const opening = container.querySelector('[data-tab-layer="__opening__"]') as HTMLElement;
    expect(opening.contains(shell)).toBe(true);
    expect(opening.style.visibility).toBe("visible");
    const route = container.querySelector('[data-tab-layer="__route__"]') as HTMLElement;
    expect(route.contains(shell)).toBe(false);
    expect(route.style.visibility).toBe("hidden");
  });

  it("says why when a tab's walk is in Archive, and never shows Home under it", () => {
    pathMock.at = "/";
    registryMock.warmingWalkthroughIds = new Set();
    const hide = vi.fn();
    vi.stubGlobal("railPaint", { show: vi.fn(), hide });
    const { rerender } = render(
      <TabShell user={user}>
        <div data-testid="stale-route-content">Home</div>
      </TabShell>,
    );
    expect(screen.getByLabelText("Loading walkthrough")).toBeTruthy();
    // Home may stay up so it keeps its place, but never seen, pressed or read out.
    const homeShows = () => {
      const home = screen.queryByTestId("stale-route-content")?.parentElement;
      return Boolean(home && !(home.style.visibility === "hidden" && home.hasAttribute("inert") && home.getAttribute("aria-hidden") === "true"));
    };
    expect(homeShows()).toBe(false);

    registryMock.goneWalkthroughs = new Map([["walk-1", "archived"]]);
    rerender(
      <TabShell user={{ ...user }}>
        <div data-testid="stale-route-content">Home</div>
      </TabShell>,
    );
    expect(screen.getByText("This walkthrough is in Archive")).toBeTruthy();
    expect(hide).toHaveBeenCalled();
    expect(homeShows()).toBe(false);
  });

  it("replaces stale route content with a retryable warm failure", () => {
    registryMock.warmingWalkthroughIds = new Set();
    registryMock.viewerLoadErrors = new Map([
      [
        "walk-1",
        { stage: "initial", message: "Couldn’t load this walkthrough." },
      ],
    ]);

    render(
      <TabShell user={user}>
        <div data-testid="stale-route-content">Home</div>
      </TabShell>,
    );

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Couldn’t load walkthrough")).toBeTruthy();
    expect(screen.queryByTestId("stale-route-content")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(registryMock.retryWalkthrough).toHaveBeenCalledWith("walk-1");
  });

  it("keeps the initial viewer visible with a retryable full-content warning", () => {
    const details = { id: "walk-1" } as WalkthroughDetails;
    registryMock.viewerRegistry = new Map([["walk-1", details]]);
    registryMock.mountedViewerEntries = [["walk-1", details]];
    registryMock.warmingWalkthroughIds = new Set();
    registryMock.viewerLoadErrors = new Map([
      [
        "walk-1",
        { stage: "full", message: "Some notes and attachments couldn’t load." },
      ],
    ]);

    render(
      <TabShell user={user}>
        <div data-testid="stale-route-content">Home</div>
      </TabShell>,
    );

    expect(screen.getByTestId("viewer")).toBeTruthy();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(
      screen.getByText("Some walkthrough content didn’t load"),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(registryMock.retryWalkthrough).toHaveBeenCalledWith("walk-1");
  });

  it("cleans up and closes the active walkthrough before activating Home", () => {
    render(
      <TabShell user={user}>
        <div>Home</div>
      </TabShell>,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Close / }));

    expect(registryMock.closeWalkthroughViewer).toHaveBeenCalledWith("walk-1");
    expect(tabStateMocks.closeTab).toHaveBeenCalledWith(1);
    expect(activationMocks.activateHome).toHaveBeenCalledOnce();
    expect(activationMocks.activateWalkthrough).not.toHaveBeenCalled();
    expect(
      registryMock.closeWalkthroughViewer.mock.invocationCallOrder[0],
    ).toBeLessThan(tabStateMocks.closeTab.mock.invocationCallOrder[0]!);
    expect(
      tabStateMocks.closeTab.mock.invocationCallOrder[0],
    ).toBeLessThan(activationMocks.activateHome.mock.invocationCallOrder[0]!);
  });

  it("shows loading or retryable error instead of empty viewer when a 0-floor walk is refreshing or failed (#417)", () => {
    const emptyDetails = {
      id: "walk-1",
      name: "Pass149 South Amboy",
      floors: [],
    } as unknown as WalkthroughDetails;
    registryMock.viewerRegistry = new Map([["walk-1", emptyDetails]]);
    registryMock.mountedViewerEntries = [["walk-1", emptyDetails]];
    registryMock.warmingWalkthroughIds = new Set(["walk-1"]);

    const { rerender } = render(
      <TabShell user={user}>
        <div>Home</div>
      </TabShell>,
    );
    expect(screen.queryByTestId("viewer")).toBeNull();
    expect(screen.getAllByLabelText("Loading walkthrough").length).toBeGreaterThan(0);

    registryMock.warmingWalkthroughIds = new Set();
    registryMock.viewerLoadErrors = new Map([
      ["walk-1", { stage: "initial", message: "Couldn’t load this walkthrough." }],
    ]);
    rerender(
      <TabShell user={user}>
        <div>Home</div>
      </TabShell>,
    );
    expect(screen.queryByTestId("viewer")).toBeNull();
    expect(screen.getByText("Couldn’t load walkthrough")).toBeTruthy();

    registryMock.viewerLoadErrors = new Map();
    rerender(
      <TabShell user={user}>
        <div>Home</div>
      </TabShell>,
    );
    expect(screen.getByTestId("viewer")).toBeTruthy();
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
