// @vitest-environment jsdom
/**
 * KAL-907 round 3: one Home across the suite, Survey's the standard. The
 * side menu folds All files / Shared by me / Shared with me under Documents
 * (Survey's HubShell), the shared views filter the list, the search box's
 * Ctrl K hint is drawn as Survey's .kbd, and the Preview's footer is Survey's.
 */
import type { ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorialSidebar, type DocumentsNav } from "./home-sidebar";
import { HomeIndex } from "./home-index";
import { HomeSearchField, SEARCH_HINT } from "./home-search-field";
import { HomeSkeleton } from "./home-skeleton";
import type { Walkthrough } from "./home-types";
import {
  DOCS_NAV_OPEN_KEY,
  docsNavCountPlacement,
  docsNavHasActive,
  homeViewCounts,
  inHomeView,
  nextDocsNavOpen,
  PREVIEW_HIDE_BELOW,
  previewPaneFits,
  readDocsNavOpen,
  type HomeView,
} from "./home-views";
import { loadSharedByMe } from "@/lib/walkthrough-read-model/home-extras";

const ME = "user-me";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

function nav(overrides: Partial<DocumentsNav> = {}): DocumentsNav {
  return {
    view: "all",
    counts: { all: 5, "shared-by-me": 2, "shared-with-me": 1 },
    onView: vi.fn(),
    ...overrides,
  };
}

function rail(props: Partial<ComponentProps<typeof EditorialSidebar>> = {}) {
  return render(
    <EditorialSidebar section="home" onChange={vi.fn()} templateCount={4} walkthroughCount={5} documentsNav={nav()} {...props} />,
  );
}

const toggle = () => screen.getByRole("button", { name: /document filters/ });
const fold = () => document.getElementById(toggle().getAttribute("aria-controls") ?? "") as HTMLElement;

describe("the side menu's Documents fold (Survey's HubShell)", () => {
  it("is folded by default, with the All files count on the Documents row", () => {
    rail();
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(toggle().getAttribute("aria-label")).toBe("Show document filters");
    // aria-controls always names the fold's wrapper, open or shut.
    expect(fold()).toBeTruthy();
    expect(fold().textContent).toBe("");
    const documents = screen.getByRole("button", { name: "Documents" });
    expect(within(documents).getByTestId("sidebar-home-count").textContent).toBe("5");
    expect(documents.className).toContain("pr-[30px]");
    // The chevron sits over the row's right end: a 24px button, 3px in.
    expect(toggle().className).toContain("absolute");
    expect(toggle().className).toContain("right-[3px]");
    expect(toggle().className).toContain("size-6");
    expect(toggle().querySelector("svg")?.getAttribute("width")).toBe("12");
  });

  it("opens on the chevron, remembers it per device, and moves the count to All files", () => {
    rail();
    fireEvent.click(toggle());
    expect(window.localStorage.getItem(DOCS_NAV_OPEN_KEY)).toBe("1");
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(toggle().getAttribute("aria-label")).toBe("Hide document filters");
    const rows = within(fold()).getAllByRole("button");
    expect(rows.map((row) => row.textContent)).toEqual(["All files5", "Shared by me2", "Shared with me1"]);
    // Only All files carries the count now; Documents shows none.
    const documents = screen.getByRole("button", { name: "Documents" });
    expect(within(documents).queryByTestId("sidebar-home-count")).toBeNull();
    expect(within(rows[0]).getByTestId("sidebar-home-count").textContent).toBe("5");
    expect(screen.getAllByTestId("sidebar-home-count")).toHaveLength(1);
    // Walkthru has no labels: no Labels group.
    expect(within(fold()).queryByText("Labels")).toBeNull();
    fireEvent.click(toggle());
    expect(window.localStorage.getItem(DOCS_NAV_OPEN_KEY)).toBe("0");
  });

  it("starts open when the device remembers it open", () => {
    window.localStorage.setItem(DOCS_NAV_OPEN_KEY, "1");
    rail();
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(within(fold()).getByText("Shared with me")).toBeTruthy();
  });

  it("opens by itself when a shared view is picked, without remembering it", () => {
    const { rerender } = rail();
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    rerender(<EditorialSidebar section="home" onChange={vi.fn()} templateCount={4} walkthroughCount={5} documentsNav={nav({ view: "shared-with-me" })} />);
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(window.localStorage.getItem(DOCS_NAV_OPEN_KEY)).toBeNull();
    const picked = within(fold()).getByRole("button", { name: /Shared with me/ });
    expect(picked.getAttribute("aria-current")).toBe("true");
    expect(picked.className).toContain("bg-[var(--bg-elev-3)]");
    // One fill at a time: Documents reads as the open heading.
    expect(screen.getByRole("button", { name: "Documents" }).className).not.toContain("bg-[var(--bg-elev-3)]");
  });

  it("picks a view from its row and goes back to All files from the Documents row", () => {
    const onView = vi.fn();
    const onChange = vi.fn();
    window.localStorage.setItem(DOCS_NAV_OPEN_KEY, "1");
    rail({ onChange, documentsNav: nav({ onView }) });
    fireEvent.click(within(fold()).getByRole("button", { name: /Shared by me/ }));
    expect(onView).toHaveBeenLastCalledWith("shared-by-me");
    expect(onChange).toHaveBeenLastCalledWith("home");
    fireEvent.click(screen.getByRole("button", { name: "Documents" }));
    expect(onView).toHaveBeenLastCalledWith("all");
  });

  it("shows no count on Projects or Templates, and rows at Survey's 28.8px", () => {
    rail();
    for (const name of ["Projects", "Templates"]) {
      const row = screen.getByRole("button", { name });
      expect(row.textContent).toBe(name);
      expect(row.className).toContain("h-[28.8px]");
    }
    expect(screen.queryByTestId("sidebar-templates-count")).toBeNull();
  });

  it("keeps the rail in a narrow desktop window: only the phone rule makes it a top row", () => {
    rail();
    const railEl = screen.getByTestId("home-rail");
    expect(railEl.className).toContain("w-[168px]");
    expect(railEl.className).toContain("phone:flex-row");
    expect(railEl.className).not.toContain("compact:");
  });

  it("draws the same folded rail while Home loads, its counts grey bars", () => {
    render(<HomeSkeleton />);
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    const documents = screen.getByRole("button", { name: "Documents" });
    expect(within(documents).getByTestId("sidebar-home-count").hasAttribute("data-count-pending")).toBe(true);
    // The loading card drops its pane by the same container query.
    expect(screen.getByTestId("home-skeleton-card").hasAttribute("data-home-card")).toBe(true);
    expect(screen.getByTestId("home-skeleton-preview").hasAttribute("data-home-pane")).toBe(true);
    expect(screen.getByTestId("home-skeleton-preview-footer").querySelectorAll(".sk-block")).toHaveLength(3);
  });

  it("draws a remembered-open fold while loading too, so nothing jumps", () => {
    window.localStorage.setItem(DOCS_NAV_OPEN_KEY, "1");
    render(<HomeSkeleton />);
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(within(fold()).getAllByRole("button")).toHaveLength(3);
    expect(fold().querySelectorAll("[data-count-pending]")).toHaveLength(3);
  });
});

describe("the fold's rules (home-views.ts, Survey's homeLibrary.js)", () => {
  it("reads the remembered state, folded unless it says 1", () => {
    expect(readDocsNavOpen(null)).toBe(false);
    window.localStorage.setItem(DOCS_NAV_OPEN_KEY, "0");
    expect(readDocsNavOpen()).toBe(false);
    window.localStorage.setItem(DOCS_NAV_OPEN_KEY, "1");
    expect(readDocsNavOpen()).toBe(true);
  });

  it("opens only when something under it becomes picked", () => {
    expect(docsNavHasActive("all")).toBe(false);
    expect(docsNavHasActive("shared-by-me")).toBe(true);
    expect(nextDocsNavOpen({ open: false, wasActive: false, active: true })).toBe(true);
    expect(nextDocsNavOpen({ open: false, wasActive: true, active: true })).toBe(false);
    expect(nextDocsNavOpen({ open: true, wasActive: true, active: false })).toBe(true);
    expect(docsNavCountPlacement(false)).toBe("documents");
    expect(docsNavCountPlacement(true)).toBe("all-files");
  });

  it("hides the Preview under a 608px card, as Survey's", () => {
    expect(PREVIEW_HIDE_BELOW).toBe(608);
    expect(previewPaneFits(607)).toBe(false);
    expect(previewPaneFits(608)).toBe(true);
  });
});

describe("Shared by me / Shared with me", () => {
  const rows: Walkthrough[] = [
    walkthrough({ id: "mine", name: "Mine", owner_id: ME }),
    walkthrough({ id: "mine-shared", name: "Mine shared", owner_id: ME, shared_by_me: true }),
    walkthrough({ id: "theirs", name: "Theirs", owner_id: "someone-else" }),
  ];

  it("counts and filters each view from the owner and the server's sharing mark", () => {
    expect(homeViewCounts(rows, ME)).toEqual({ all: 3, "shared-by-me": 1, "shared-with-me": 1 });
    expect(rows.filter((w) => inHomeView(w, "shared-by-me", ME)).map(({ id }) => id)).toEqual(["mine-shared"]);
    expect(rows.filter((w) => inHomeView(w, "shared-with-me", ME)).map(({ id }) => id)).toEqual(["theirs"]);
    // Someone else's document marked shared is never "by me".
    expect(inHomeView(walkthrough({ owner_id: "x", shared_by_me: true }), "shared-by-me", ME)).toBe(false);
  });

  it("lists only the picked view's documents", () => {
    renderIndex({ view: "shared-with-me" });
    expect(listed()).toEqual(["theirs"]);
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("1 file");
    cleanup();
    renderIndex({ view: "shared-by-me" });
    expect(listed()).toEqual(["mine-shared"]);
  });

  it("says so when a view is empty, in Survey's words, with the way back to All files", () => {
    const onViewChange = vi.fn<(view: HomeView) => void>();
    renderIndex({ view: "shared-by-me", walkthroughs: [rows[0], rows[2]], onViewChange });
    const empty = screen.getByTestId("home-view-empty");
    expect(within(empty).getByText("Nothing shared yet")).toBeTruthy();
    expect(within(empty).getByText(/To share one, open its More menu and choose Share\./)).toBeTruthy();
    // No "0 documents" and no Select over the notice.
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("");
    expect(screen.queryByTestId("select-mode-toggle")).toBeNull();
    fireEvent.click(within(empty).getByRole("button", { name: "Show all files" }));
    expect(onViewChange).toHaveBeenCalledWith("all");
    cleanup();
    renderIndex({ view: "shared-with-me", walkthroughs: [rows[0]] });
    expect(within(screen.getByTestId("home-view-empty")).getByText("Nothing shared with you yet")).toBeTruthy();
    expect(screen.getByText("Documents others share with you show here.")).toBeTruthy();
  });

  it("works out Shared by me on the server from invites, live links and shared projects", async () => {
    const now = Date.parse("2026-12-16T12:00:00Z");
    const owners = new Map([["a", ME], ["b", ME], ["c", ME], ["d", ME], ["e", ME], ["f", "other"]]);
    const tables: Record<string, Record<string, unknown>[]> = {
      walkthrough_shares: [{ walkthrough_id: "a", invitee_user_id: "friend" }, { walkthrough_id: "f", invitee_user_id: null }],
      share_links: [{ walkthrough_id: "b", expires_at: null }, { walkthrough_id: "e", expires_at: "2026-01-01T00:00:00Z" }],
      walkthrough_guest_links: [{ walkthrough_id: "c", expires_at: "2027-01-01T00:00:00Z" }],
      project_walkthroughs: [{ walkthrough_id: "d", project_id: "p-team" }, { walkthrough_id: "e", project_id: "p-solo" }],
      project_collaborators: [
        { project_id: "p-team", user_id: ME, status: "active" },
        { project_id: "p-team", user_id: "teammate", status: "active" },
        { project_id: "p-solo", user_id: ME, status: "active" },
      ],
    };
    const query = (table: string) => {
      const result = { data: tables[table] ?? [], error: null };
      const chain = {
        select: () => chain,
        in: () => chain,
        is: () => chain,
        order: () => chain,
        then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
      };
      return chain;
    };
    const supabase = { from: query, schema: () => ({ from: query }) } as unknown as Parameters<typeof loadSharedByMe>[0];
    const shared = await loadSharedByMe(supabase, [...owners.keys()], owners, now);
    // a: invite; b: a link with no end; c: a live guest link; d: a project
    // with a teammate. e's link ran out and its project is the owner's alone.
    // f is someone else's, marked by the walkthrough's own rows only.
    expect([...shared].sort()).toEqual(["a", "b", "c", "d", "f"]);
  });
});

describe("Survey's search hint and Preview footer", () => {
  it("draws Ctrl K as Survey's .kbd: mono 11px, quiet grey, raised fill, a 1px border-grey line", () => {
    render(<HomeSearchField shortcut label="Search documents" value="" onChange={vi.fn()} />);
    const hint = document.querySelector("[data-search-hint]") as HTMLElement;
    expect(hint.textContent).toMatch(/Ctrl K|⌘K/);
    for (const cls of [
      "text-[11px]", "font-normal", "text-[var(--ink-muted)]", "bg-[var(--surface-2)]",
      "px-[5px]", "py-px", "rounded-[4px]", "border", "border-[var(--rule)]", "right-[10px]", "phone:hidden",
    ]) expect(hint.className.split(/\s+/)).toContain(cls);
    expect(hint.className).toContain("font-[var(--font-mono)]");
    // Never the old light edge line.
    expect(hint.className).not.toContain("border-[var(--edge)]");
    expect(SEARCH_HINT).toBe(hint.className);
    // Survey's 240 x 28 box.
    const field = screen.getByRole("searchbox", { name: "Search documents" });
    expect(field.className).toContain("h-7");
    expect(field.closest("label")!.className).toContain("w-[240px]");
  });

  it("ends the Preview with Open file, then Share and Download as 28px squares, then the double-click hint", () => {
    const onWalkthroughAction = vi.fn();
    renderIndex({ onWalkthroughAction });
    const pane = screen.getByTestId("walkthrough-preview");
    const footer = within(pane).getByTestId("walkthrough-preview-footer");
    const buttons = within(footer).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Open file", "Share", "Download"]);
    expect(buttons[0].className).toContain("flex-1");
    expect(buttons[0].className).toContain("h-7");
    for (const square of buttons.slice(1)) {
      expect(square.className).toContain("w-7");
      expect(square.className).toContain("h-7");
    }
    expect(footer.nextElementSibling?.textContent).toBe("Double-click a row or press Enter to open it");
    act(() => { fireEvent.click(buttons[1]); });
    expect(onWalkthroughAction).toHaveBeenCalledWith("share", expect.objectContaining({ id: listed()[0] }));
  });

  it("gives the picture Survey's frame: a plain white page, no dark backdrop", () => {
    renderIndex({ walkthroughs: [walkthrough({ id: "bare", name: "No picture", owner_id: ME, thumbnail: undefined })] });
    const frame = screen.getByTestId("walkthrough-preview").querySelector("[data-blank='true']") as HTMLElement;
    expect(frame.className).toContain("bg-white");
    expect(frame.className).toContain("rounded-[2px]");
    expect(frame.className).not.toContain("paper-deep");
  });

  it("shows the meta line as Project · size · N pages", () => {
    renderIndex({
      walkthroughs: [walkthrough({
        id: "m", name: "Meta", owner_id: ME, project: { id: "p", name: "Tower" }, size_bytes: 2048,
        stats: { floors: 3, nodes: 0, notes: 0, photos: 0, audioMs: 0, fileFormat: "pdf" },
      })],
    });
    expect(screen.getByTestId("walkthrough-preview-meta").textContent).toBe("Tower · 2.0 KB · 3 pages");
  });
});

function listed(): string[] {
  return Array.from(document.querySelectorAll("[data-walkthrough-card]")).map((el) => el.getAttribute("data-walkthrough-card") ?? "");
}

function walkthrough(overrides: Partial<Walkthrough>): Walkthrough {
  return {
    id: "w1",
    name: "Lobby",
    address: null,
    status: "field-ready",
    updated_at: "2026-05-29T12:00:00Z",
    stats: { floors: 1, nodes: 2, notes: 0, photos: 4, audioMs: 0, fileFormat: "pdf" },
    ...overrides,
  };
}

function renderIndex(overrides: Partial<ComponentProps<typeof HomeIndex>> = {}) {
  const props: ComponentProps<typeof HomeIndex> = {
    initialUpdatedAtReferenceTimeMs: Date.parse("2026-05-29T12:00:00Z"),
    userId: ME,
    walkthroughs: [
      walkthrough({ id: "mine", name: "Mine", owner_id: ME }),
      walkthrough({ id: "mine-shared", name: "Mine shared", owner_id: ME, shared_by_me: true }),
      walkthrough({ id: "theirs", name: "Theirs", owner_id: "someone-else" }),
    ],
    templates: [],
    selectMode: false,
    selectedIds: new Set<string>(),
    deleteError: null,
    onToggleSelect: vi.fn(),
    onOpenWalkthrough: vi.fn(),
    onEnterSelectMode: vi.fn(),
    onExitSelectMode: vi.fn(),
    onDeleteSelected: vi.fn(),
    onShareSelected: vi.fn(),
    hasMoreWalkthroughs: false,
    isLoadingMoreWalkthroughs: false,
    loadMoreWalkthroughsError: null,
    onLoadMoreWalkthroughs: vi.fn(),
    onJumpToTemplates: vi.fn(),
    onUpload: vi.fn(),
    uploadDisabled: false,
    uploadError: null,
    onRetryUpload: vi.fn(),
    ...overrides,
  };
  return render(<HomeIndex {...props} />);
}
