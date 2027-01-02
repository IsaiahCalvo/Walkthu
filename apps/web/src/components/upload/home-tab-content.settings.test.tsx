// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { HomeTabContent } from "./home-tab-content";

const navMocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
  search: new URLSearchParams("section=settings"),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: navMocks.refresh, replace: navMocks.replace }),
  useSearchParams: () => navMocks.search,
}));
vi.mock("./home/projects-panel", () => ({
  ProjectsPanel: ({ initialProjectId, initialDocumentId }: {
    initialProjectId: string; initialDocumentId: string;
  }) => <div>Project {initialProjectId}, document {initialDocumentId}</div>,
}));
vi.mock("./home/settings-view", () => ({
  SettingsView: ({ section }: { section: string | null }) => <div data-section={section}>Settings content</div>,
}));
vi.mock("./templates-panel", () => ({
  TemplatesPanel: () => <div>Template editor content</div>,
}));
vi.mock("./home/home-index", () => ({
  HomeIndex: ({
    initialUpdatedAtReferenceTimeMs,
  }: {
    initialUpdatedAtReferenceTimeMs: number;
  }) => (
    <div data-testid="home-reference-time">
      {initialUpdatedAtReferenceTimeMs}
    </div>
  ),
}));
vi.mock("./upload-progress-overlay", () => ({
  UploadProgressOverlay: () => null,
}));
vi.mock("@/components/viewer/share-modal", () => ({
  ShareModal: () => null,
}));
vi.mock("@/lib/walkthrough-events", () => ({
  addWalkthroughEventListener: () => () => undefined,
  dispatchWalkthroughEvent: vi.fn(),
  walkthroughHomeStatDeltaEventTypes: [],
}));

describe("HomeTabContent settings layout", () => {
  afterEach(() => {
    cleanup();
    navMocks.search = new URLSearchParams("section=settings");
  });

  it("opens the Projects hub for a cross-app project and document link", () => {
    navMocks.search = new URLSearchParams("project=p12&doc=pdf-2");
    render(
      <HomeTabContent
        initialUpdatedAtReferenceTimeMs={0}
        user={{
          id: "user-1", email: null, verifiedDeletionEmail: null, displayName: null,
          preferences: DEFAULT_USER_PREFERENCES, accountPlan: "free", billingPlanId: "free",
        }}
        walkthroughs={[]}
        initialWalkthroughPageInfo={{ hasNextPage: false, nextCursor: null }}
        templates={[]}
      />,
    );
    expect(screen.getByText("Project p12, document pdf-2")).toBeTruthy();
  });

  it.each([
    ["annotations", "annotations"], ["nodes", "annotations"], ["capture", "media"], ["subscription", "plan"], ["security", "security"], ["sync", "sync"],
    ["connected", "connected-services"], ["crash-reports", "help"], ["company", "company"], ["unknown", null],
  ])("opens ?tab=%s on %s", (tab, section) => {
    navMocks.search = new URLSearchParams({ section: "settings", tab });
    render(
      <HomeTabContent
        initialUpdatedAtReferenceTimeMs={0}
        user={{
          id: "user-1", email: null, verifiedDeletionEmail: null, displayName: null,
          preferences: DEFAULT_USER_PREFERENCES, accountPlan: "free", billingPlanId: "free",
        }}
        walkthroughs={[]}
        initialWalkthroughPageInfo={{ hasNextPage: false, nextCursor: null }}
        templates={[]}
      />,
    );
    expect(screen.getByText("Settings content").getAttribute("data-section")).toBe(section);
  });

  it("opens Settings on Connected services from its own menu row, and from an old ?storage=1", async () => {
    const home = () => render(
      <HomeTabContent
        initialUpdatedAtReferenceTimeMs={0}
        user={{
          id: "user-1", email: null, verifiedDeletionEmail: null, displayName: null,
          preferences: DEFAULT_USER_PREFERENCES, accountPlan: "free", billingPlanId: "free",
        }}
        walkthroughs={[]}
        initialWalkthroughPageInfo={{ hasNextPage: false, nextCursor: null }}
        templates={[]}
      />,
    );
    navMocks.search = new URLSearchParams("storage=1");
    navMocks.replace.mockClear();
    home();
    await waitFor(() => expect(navMocks.replace).toHaveBeenCalledWith("/?section=settings&tab=connected-services"));
    cleanup();
    navMocks.search = new URLSearchParams();
    navMocks.replace.mockClear();
    home();
    expect(screen.queryByText("Settings content")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open account menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Connected services" }));
    expect(screen.getByText("Settings content").getAttribute("data-section")).toBe("connected-services");
    expect(navMocks.replace).toHaveBeenCalledWith("/?section=settings&tab=connected-services", { scroll: false });
  });

  // KAL-917: Settings is a dialog over Home, as Survey's is; the section it
  // was opened from stays drawn behind it.
  it("opens Settings as a dialog over Home and forwards the server reference time", () => {
    render(
      <HomeTabContent
        initialUpdatedAtReferenceTimeMs={Date.parse("2026-07-13T12:00:00Z")}
        user={{
          id: "user-1",
          email: "owner@example.com",
          verifiedDeletionEmail: "owner@example.com",
          displayName: "Owner",
          preferences: DEFAULT_USER_PREFERENCES,
          accountPlan: "free",
          billingPlanId: "free",
        }}
        walkthroughs={[]}
        initialWalkthroughPageInfo={{
          hasNextPage: false,
          nextCursor: null,
        }}
        templates={[]}
      />,
    );

    const homePage = screen.getByTestId("home-tab-content");
    const homeNavigation = screen.getByRole("navigation", {
      name: "Home navigation",
    });

    expect(screen.getByText("Settings content")).toBeTruthy();
    expect(homePage.classList.contains("overflow-y-scroll")).toBe(false);
    expect(homeNavigation.className).toMatch(/\bsticky\b/);
    expect(homeNavigation.className).toMatch(/\btop-0\b/);
    // Home behind the dialog keeps its own section picked in the menu.
    expect(screen.getByRole("button", { name: "Documents" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByTestId("home-reference-time").textContent).toBe(
      String(Date.parse("2026-07-13T12:00:00Z")),
    );
    expect(screen.queryByText("Template editor content")).toBeNull();
  });

  it("mounts the template editor only after the user opens Templates", async () => {
    render(
      <HomeTabContent
        initialUpdatedAtReferenceTimeMs={Date.parse("2026-07-13T12:00:00Z")}
        user={{
          id: "user-1",
          email: "owner@example.com",
          verifiedDeletionEmail: "owner@example.com",
          displayName: "Owner",
          preferences: DEFAULT_USER_PREFERENCES,
          accountPlan: "free",
          billingPlanId: "free",
        }}
        walkthroughs={[]}
        initialWalkthroughPageInfo={{
          hasNextPage: false,
          nextCursor: null,
        }}
        templates={[]}
      />,
    );

    expect(screen.queryByText("Template editor content")).toBeNull();
    navMocks.replace.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Templates/i }));
    expect(await screen.findByText("Template editor content")).toBeTruthy();
    expect(navMocks.replace).toHaveBeenCalledWith("/?section=templates", {
      scroll: false,
    });
  });
});
