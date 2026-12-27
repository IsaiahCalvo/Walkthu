// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

function walkthrough(index: number, overrides: Partial<Walkthrough> = {}): Walkthrough {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    name: `Walkthrough ${index}`,
    address: `${index} Main St`,
    status: "field-ready",
    updated_at: new Date(Date.UTC(2026, 10, 28, 12, 0, 0) - index * 60_000).toISOString(),
    stats: {
      floors: 1,
      nodes: 1,
      notes: 0,
      photos: 0,
      audioMs: 0,
      fileFormat: "pdf",
    },
    ...overrides,
  };
}

describe("HomeTabContent search across unloaded pages (#592)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    navMocks.refresh.mockReset();
    navMocks.replace.mockReset();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
  });

  it("fetches matching walkthroughs outside the first 50 without requiring Load more", async () => {
    const firstPage = Array.from({ length: 50 }, (_, idx) => walkthrough(idx + 1));
    const olderWalk = walkthrough(51, { name: "Older Building 51" });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/workspace")) {
        return new Response(JSON.stringify({ ok: true, workspace: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.startsWith("/api/walkthroughs/home?")) {
        const params = new URL(url, "http://localhost").searchParams;
        if (params.get("q") === "Older Building 51") {
          return new Response(
            JSON.stringify({
              walkthroughs: [olderWalk],
              pageInfo: { hasNextPage: false, nextCursor: null },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        // The list reads the older documents by itself; here that read fails.
        if (!params.get("q")) return new Response("", { status: 503 });
      }
      return new Response(
        JSON.stringify({
          walkthroughs: [],
          pageInfo: { hasNextPage: false, nextCursor: null },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <HomeTabContent
        initialUpdatedAtReferenceTimeMs={Date.parse("2026-11-29T12:00:00Z")}
        user={{
          id: "user-1",
          email: "tester@example.com",
          verifiedDeletionEmail: "tester@example.com",
          displayName: "Tester",
          preferences: DEFAULT_USER_PREFERENCES,
          accountPlan: "pro",
          billingPlanId: "pro_50",
        }}
        walkthroughs={firstPage}
        initialWalkthroughPageInfo={{
          hasNextPage: true,
          nextCursor: {
            updatedAt: firstPage[49]!.updated_at,
            id: firstPage[49]!.id,
          },
        }}
        templates={[]}
        initialWorkspace={null}
      />,
    );

    const searchInput = screen.getByPlaceholderText("Search documents");
    fireEvent.change(searchInput, { target: { value: "Older Building 51" } });

    // Must not falsely claim "No documents match your search" while waiting on server search.
    expect(screen.queryByText("No documents match your search")).toBeNull();

    // The row and the Preview pane both name it.
    expect((await screen.findAllByText("Older Building 51")).length).toBeGreaterThan(0);
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe(
      "1 file",
    );
    expect(screen.getByTestId("sidebar-home-count").textContent).toBe("50");

    // Clearing search restores the loaded page without losing Load more.
    fireEvent.change(searchInput, { target: { value: "" } });
    await waitFor(() => {
      expect(screen.getAllByText("Walkthrough 1").length).toBeGreaterThan(0);
    });
    expect(screen.getByRole("button", { name: "Load more" })).toBeTruthy();

    // A search with 0 server matches shows "No documents match your search" (not FirstWalkthrough).
    fireEvent.change(searchInput, { target: { value: "NoSuchWalk999" } });
    expect(await screen.findByText("No documents match your search")).toBeTruthy();
    expect(screen.queryByTestId("home-first-walkthrough")).toBeNull();
  });

  it("reads the older documents by itself, and a refresh of the first page keeps them", async () => {
    const firstPage = Array.from({ length: 50 }, (_, idx) => walkthrough(idx + 1));
    const older = Array.from({ length: 105 }, (_, idx) => walkthrough(idx + 51));
    const pageAfter = (id: string | null) => {
      const start = older.findIndex((row) => row.id === id) + 1;
      const rows = older.slice(start, start + 100);
      const last = rows.at(-1)!;
      const hasNextPage = start + 100 < older.length;
      return { walkthroughs: rows, pageInfo: { hasNextPage, nextCursor: hasNextPage ? { updatedAt: last.updated_at, id: last.id } : null } };
    };
    const reads: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const params = new URL(url, "http://localhost").searchParams;
      if (url.startsWith("/api/walkthroughs/home?")) reads.push(url);
      const body = url.startsWith("/api/walkthroughs/home?")
        ? pageAfter(params.get("beforeId"))
        : { ok: true, workspace: null };
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;

    const home = (rows: Walkthrough[]) => (
      <HomeTabContent
        initialUpdatedAtReferenceTimeMs={Date.parse("2026-11-29T12:00:00Z")}
        user={{ id: "user-1", email: "tester@example.com", verifiedDeletionEmail: "tester@example.com", displayName: "Tester", preferences: DEFAULT_USER_PREFERENCES, accountPlan: "pro", billingPlanId: "pro_50" }}
        walkthroughs={rows}
        initialWalkthroughPageInfo={{ hasNextPage: true, nextCursor: { updatedAt: rows.at(-1)!.updated_at, id: rows.at(-1)!.id } }}
        templates={[]}
        initialWorkspace={null}
      />
    );
    const { rerender } = render(home(firstPage));
    await waitFor(() => expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("155 files"), { timeout: 10_000 });
    expect(screen.getByTestId("sidebar-home-count").textContent).toBe("155");
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    expect(reads).toHaveLength(2);

    // The first page comes again, one row renamed: nothing drops off, nothing is read twice.
    rerender(home(firstPage.map((row, idx) => (idx ? row : { ...row, name: "Renamed" }))));
    expect((await screen.findAllByText("Renamed", {}, { timeout: 10_000 })).length).toBeGreaterThan(0);
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("155 files");
    expect(reads).toHaveLength(2);
  }, 30_000);
});
