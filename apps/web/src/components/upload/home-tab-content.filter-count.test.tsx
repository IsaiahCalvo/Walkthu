// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import type { Walkthrough } from "./home/home-types";
import { HomeTabContent } from "./home-tab-content";

const navMocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: navMocks.refresh, replace: navMocks.replace }),
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("./home/settings-view", () => ({
  SettingsView: () => <div>Settings content</div>,
}));
vi.mock("./templates-panel", () => ({
  TemplatesPanel: () => <div>Templates content</div>,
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

function walkthrough(overrides: Partial<Walkthrough> = {}): Walkthrough {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Main Building",
    address: "10 Main St",
    status: "field-ready",
    updated_at: "2026-11-28T12:00:00Z",
    stats: {
      floors: 1,
      nodes: 2,
      notes: 1,
      photos: 3,
      audioMs: 5000,
      fileFormat: "pdf",
    },
    ...overrides,
  };
}

function renderHome(walkthroughs: Walkthrough[]) {
  return render(
    <HomeTabContent
      initialUpdatedAtReferenceTimeMs={Date.parse("2026-11-29T12:00:00Z")}
      user={{
        id: "user-1",
        email: "tester@example.com",
        verifiedDeletionEmail: "tester@example.com",
        displayName: "Tester",
        preferences: DEFAULT_USER_PREFERENCES,
        accountPlan: "free",
        billingPlanId: "free",
      }}
      walkthroughs={walkthroughs}
      initialWalkthroughPageInfo={{ hasNextPage: false, nextCursor: null }}
      templates={[]}
      initialWorkspace={null}
    />,
  );
}

describe("HomeTabContent sidebar Walkthroughs badge filter count (#380)", () => {
  afterEach(() => {
    cleanup();
    navMocks.refresh.mockReset();
    navMocks.replace.mockReset();
  });

  it("keeps the sidebar Walkthroughs badge in sync with search, status filters, and clear", () => {
    renderHome([
      walkthrough({ id: "w1", name: "Pass28 Wing A", status: "field-ready" }),
      walkthrough({ id: "w2", name: "Pass28 Wing B", status: "field-ready" }),
      walkthrough({ id: "w3", name: "North Annex", status: "draft" }),
    ]);

    const heading = () => screen.getByTestId("home-walkthrough-count").textContent;
    const sidebarCount = () => screen.getByTestId("sidebar-home-count").textContent;
    const searchInput = screen.getByPlaceholderText("Search documents…");

    expect(heading()).toBe("3 documents");
    expect(sidebarCount()).toBe("3");

    // Search matching 2 rows
    fireEvent.change(searchInput, { target: { value: "Pass28" } });
    expect(heading()).toBe("2 of 3 documents");
    expect(sidebarCount()).toBe("2");

    // Search matching 0 rows
    fireEvent.change(searchInput, { target: { value: "Zorvelxyz" } });
    expect(heading()).toBe("0 of 3 documents");
    expect(sidebarCount()).toBe("0");

    // Clear via "Show all documents"
    fireEvent.click(screen.getByRole("button", { name: "Show all documents" }));
    expect(heading()).toBe("3 documents");
    expect(sidebarCount()).toBe("3");

    // Whitespace-only query keeps full count
    fireEvent.change(searchInput, { target: { value: "   " } });
    expect(heading()).toBe("3 documents");
    expect(sidebarCount()).toBe("3");

    // Status filter: Draft (1 row)
    fireEvent.change(searchInput, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Draft" }));
    expect(heading()).toBe("1 of 3 documents");
    expect(sidebarCount()).toBe("1");

    // Combined status filter + search (0 rows)
    fireEvent.change(searchInput, { target: { value: "Pass28" } });
    expect(heading()).toBe("0 of 3 documents");
    expect(sidebarCount()).toBe("0");

    // Clear search and switch back to All
    fireEvent.change(searchInput, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(heading()).toBe("3 documents");
    expect(sidebarCount()).toBe("3");
  });

  it("shows 0 in both heading and sidebar badge when Draft filter matches no documents", () => {
    renderHome([
      walkthrough({ id: "w1", name: "Pass28 Wing A", status: "field-ready" }),
      walkthrough({ id: "w2", name: "Building B", status: "field-ready" }),
    ]);

    expect(screen.getByTestId("sidebar-home-count").textContent).toBe("2");

    fireEvent.click(screen.getByRole("button", { name: "Draft" }));
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("0 of 2 documents");
    expect(screen.getByTestId("sidebar-home-count").textContent).toBe("0");
  });

  it("resets the sidebar Walkthroughs badge to the unfiltered total when leaving Home", () => {
    renderHome([
      walkthrough({ id: "w1", name: "Pass28 Wing A", status: "field-ready" }),
      walkthrough({ id: "w2", name: "Building B", status: "field-ready" }),
      walkthrough({ id: "w3", name: "North Annex", status: "field-ready" }),
    ]);

    const searchInput = screen.getByPlaceholderText("Search documents…");
    fireEvent.change(searchInput, { target: { value: "Pass28" } });
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("1 of 3 documents");
    expect(screen.getByTestId("sidebar-home-count").textContent).toBe("1");

    // Navigating away to Settings resets the sidebar badge back to total
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Settings / Account" }));
    expect(screen.getByTestId("sidebar-home-count").textContent).toBe("3");

    // Returning to Walkthroughs stays unfiltered and consistent with the badge
    fireEvent.click(screen.getByRole("button", { name: /Documents/i }));
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("3 documents");
    expect(screen.getByTestId("sidebar-home-count").textContent).toBe("3");

    // Same for navigating away to Templates while a status filter is active
    fireEvent.click(screen.getByRole("button", { name: "Draft" }));
    expect(screen.getByTestId("sidebar-home-count").textContent).toBe("0");
    fireEvent.click(screen.getByRole("button", { name: /Templates/i }));
    expect(screen.getByTestId("sidebar-home-count").textContent).toBe("3");
  });
});
