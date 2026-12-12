// @vitest-environment jsdom
// KAL-907 (owner, Dec 12): "Copy Survey. Survey has files, project, last
// edited, and size columns." Walkthru's Documents list takes Survey's
// DocumentsLedger columns, sizes and Preview, with no status anywhere, and
// the loading screen is the loaded screen's own shape.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ComponentProps } from "react";
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setDeviceCacheOwnerResolverForTests } from "@/lib/device-cache/device-cache-owner";
import { resetWalkthroughThumbnailCacheForTests } from "../walkthrough-thumbnail";
import { TemplatesPanelHeader } from "../templates/template-navigation";
import { HomeIndex } from "./home-index";
import { HomeSkeleton } from "./home-skeleton";
import { WalkthroughCard } from "./walkthrough-card";
import { fmtEditedTime, fmtLongDate, fmtSize } from "./home-formatters";
import {
  LEDGER_HEAD,
  LEDGER_ROW,
  PAGE_HEAD,
  PAGE_HEAD_COUNT,
} from "./home-control-classes";
import type { Walkthrough } from "./home-types";

vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));

const pdfMocks = vi.hoisted(() => ({ getDocument: vi.fn() }));
vi.mock("react-pdf", () => ({
  pdfjs: { GlobalWorkerOptions: { workerSrc: "" }, getDocument: pdfMocks.getDocument },
}));

const css = readFileSync(join(__dirname, "../../../app/globals.css"), "utf8");

beforeEach(() => {
  resetWalkthroughThumbnailCacheForTests();
  setDeviceCacheOwnerResolverForTests(async () => null);
  pdfMocks.getDocument.mockReset();
  pdfMocks.getDocument.mockReturnValue({
    destroy: vi.fn(),
    promise: Promise.resolve({
      getPage: vi.fn(async () => ({
        getViewport: ({ scale }: { scale: number }) => ({ width: 612 * scale, height: 792 * scale }),
        render: () => ({ promise: Promise.resolve() }),
      })),
    }),
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,cGFnZQ==");
});

afterEach(async () => {
  cleanup();
  // Let a render already under way finish before its mocks go.
  await new Promise((done) => setTimeout(done, 20));
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("Documents list columns, as Survey's (KAL-907)", () => {
  it("heads the list File, Project, Last edited and Size, and nothing else", () => {
    render(<HomeIndex {...props()} />);
    const head = screen.getByTestId("home-ledger-head");
    const labels = Array.from(head.querySelectorAll("[data-ledger-label]")).map((label) => label.textContent);
    expect(labels).toEqual(["File", "Project", "Last edited", "Size"]);
    expect(head.className).toContain("sticky");
    // The heads sit inside the list's scroll area, so a scrollbar narrows both.
    expect(head.parentElement).toBe(screen.getByTestId("home-results"));
    expect(screen.getByTestId("home-results").className).toContain("home-ledger-scroll");
  });

  it("fills each row's cells: picture, name, project, time over date, size", () => {
    const originalTimezone = process.env.TZ;
    process.env.TZ = "UTC";
    try {
      render(<HomeIndex {...props()} />);
      const row = document.querySelector<HTMLElement>("[data-walkthrough-card='w2']")!;
      const cell = (name: string) => row.querySelector(`[data-ledger-cell="${name}"]`)!;
      expect(cell("picture").querySelector('[data-thumbnail-frame="row"]')).not.toBeNull();
      expect(cell("file").firstElementChild?.textContent).toBe("Level 2");
      expect(cell("project").textContent).toBe("Hospital wing");
      expect(Array.from(cell("edited").children).map((line) => line.textContent)).toEqual(["4:41 PM", "Dec 12, 2026"]);
      expect(cell("size").textContent).toBe("3.1 KB");
      // A document in no project leaves the cell empty, as Survey's does.
      const first = document.querySelector("[data-walkthrough-card='w1'] [data-ledger-cell='project']");
      expect(first?.textContent).toBe("");
    } finally {
      if (originalTimezone === undefined) delete process.env.TZ;
      else process.env.TZ = originalTimezone;
    }
  });

  it("shows no status in the rows: no column, no dot, no Draft or Ready", () => {
    render(<HomeIndex {...props()} />);
    const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-walkthrough-card]"));
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.textContent).not.toMatch(/\b(Draft|Ready|In review|Capturing|Status)\b/);
      expect(row.querySelector(".rounded-full")).toBeNull();
    }
    expect(screen.getByTestId("home-ledger-head").textContent).not.toMatch(/Status/);
    expect(within(screen.getByTestId("walkthrough-preview")).queryByText(/Status|Draft|Ready/)).toBeNull();
  });

  it("uses Survey's column widths, beside the Preview and without it", () => {
    expect(css).toMatch(/\.home-ledger-grid \{[^}]*grid-template-columns: 32px 54px 2fr 1fr 1fr 1fr 36px;/);
    expect(css).toContain(".home-ledger-grid.is-preview { grid-template-columns: 32px 54px minmax(150px, 1fr) 124px 124px 72px 36px; }");
    expect(css).toMatch(/@container \(max-width: 620px\) \{\s*\.home-ledger-grid\.is-preview \{ grid-template-columns: 32px 54px minmax\(0, 1fr\) 110px 116px 36px; \}\s*\.home-ledger-grid\.is-preview \.home-col-size \{ display: none; \}/);
    expect(css).toMatch(/@container \(max-width: 480px\) \{\s*\.home-ledger-grid\.is-preview \{ grid-template-columns: 32px 54px minmax\(0, 1fr\) 116px 36px; \}\s*\.home-ledger-grid\.is-preview \.home-col-project \{ display: none; \}/);
    expect(css).toContain(".home-ledger-scroll { container-type: inline-size; }");

    const view = render(<HomeIndex {...props()} />);
    const head = screen.getByTestId("home-ledger-head");
    const row = document.querySelector<HTMLElement>("[data-walkthrough-card='w1']")!;
    expect(head.classList.contains("is-preview")).toBe(true);
    expect(row.classList.contains("is-preview")).toBe(true);
    for (const name of LEDGER_ROW.split(" ")) expect(row.classList).toContain(name);
    fireEvent.click(screen.getByRole("button", { name: "Close preview" }));
    expect(screen.getByTestId("home-ledger-head").classList.contains("is-preview")).toBe(false);
    expect(document.querySelector("[data-walkthrough-card='w1']")!.classList.contains("home-ledger-grid")).toBe(true);
    view.unmount();
  });

  it("sorts by a clicked heading, the active one brighter with its arrow", () => {
    render(<HomeIndex {...props()} />);
    const order = () => Array.from(document.querySelectorAll("[data-walkthrough-card]")).map((row) => row.getAttribute("data-walkthrough-card"));
    expect(order()).toEqual(["w2", "w1"]);
    expect(screen.getByRole("button", { name: "Sort by Last edited" }).textContent).toBe("Last edited ↓");
    fireEvent.click(screen.getByRole("button", { name: "Sort by File" }));
    expect(order()).toEqual(["w2", "w1"]);
    expect(screen.getByRole("button", { name: "Sort by File" }).textContent).toBe("File ↑");
    fireEvent.click(screen.getByRole("button", { name: "Sort by File" }));
    expect(order()).toEqual(["w1", "w2"]);
    fireEvent.click(screen.getByRole("button", { name: "Sort by Size" }));
    expect(order()).toEqual(["w2", "w1"]);
  });

  it("keeps the ⋯ button Survey's 24px with a 14px glyph, always shown", () => {
    render(<HomeIndex {...props({ onWalkthroughAction: vi.fn() })} />);
    const more = screen.getByRole("button", { name: "More actions for Level 2" });
    expect(more.className).toContain("h-6");
    expect(more.className).toContain("w-6");
    expect(more.className).not.toContain("opacity-0");
    expect(more.querySelector("svg")?.getAttribute("width")).toBe("14");
  });

  it("gives the Preview 28px buttons, its project and size, and its dates", () => {
    render(<HomeIndex {...props({ onWalkthroughAction: vi.fn() })} />);
    const pane = screen.getByTestId("walkthrough-preview");
    const open = within(pane).getByTestId("walkthrough-preview-open");
    const more = within(pane).getByTestId("walkthrough-preview-more");
    for (const button of [open, more]) {
      expect(button.className).toContain("h-7");
      expect(button.className).not.toMatch(/\bh-8\b/);
    }
    expect(more.className).toContain("w-7");
    expect(within(pane).getByTestId("walkthrough-preview-meta").textContent).toBe("Hospital wing · 3.1 KB");
    expect(pane.className).toContain("overflow-hidden");
  });

  it("draws the row pictures without a hover, by document id, and the Preview reuses them", async () => {
    render(<HomeIndex {...props()} />);
    const pictures = () => document.querySelectorAll('img[alt="Walkthrough preview"]');
    await waitFor(() => expect(pictures()).toHaveLength(3));
    // Two documents, one render each: the Preview's picture is the row's.
    expect(pdfMocks.getDocument).toHaveBeenCalledTimes(2);
    const srcs = Array.from(pictures()).map((img) => img.getAttribute("src"));
    expect(new Set(srcs)).toEqual(new Set(["data:image/jpeg;base64,cGFnZQ=="]));
  });
});

describe("Survey's formats", () => {
  it("writes sizes as Survey does", () => {
    expect(fmtSize(812)).toBe("812 B");
    expect(fmtSize(3140)).toBe("3.1 KB");
    expect(fmtSize(1_200_000)).toBe("1.20 MB");
    expect(fmtSize(1_050_000_000)).toBe("1.05 GB");
    expect(fmtSize(undefined)).toBe("");
    expect(fmtSize(null)).toBe("");
  });

  it("hydrates Last edited without a timezone mismatch", async () => {
    const originalTimezone = process.env.TZ;
    process.env.TZ = "America/New_York";
    const ui = (
      <WalkthroughCard
        w={walkthrough({ updated_at: "2026-12-12T04:41:00Z" })}
        layout="list"
        selectMode={false}
        selected={false}
        onClick={() => {}}
      />
    );
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      const serverHtml = renderToString(ui);
      expect(serverHtml).not.toContain("11:41 PM");
      expect(serverHtml).not.toContain("4:41 AM");
      const container = document.createElement("div");
      container.innerHTML = serverHtml;
      document.body.append(container);
      const recoverableErrors: unknown[] = [];
      await act(async () => {
        root = hydrateRoot(container, ui, {
          onRecoverableError: (error) => recoverableErrors.push(error),
        });
      });
      expect(recoverableErrors).toEqual([]);
      await waitFor(() => {
        const edited = container.querySelector('[data-ledger-cell="edited"]');
        expect(Array.from(edited?.children ?? []).map((line) => line.textContent)).toEqual([
          "11:41 PM",
          "Dec 11, 2026",
        ]);
      });
    } finally {
      if (root) await act(async () => root?.unmount());
      if (originalTimezone === undefined) delete process.env.TZ;
      else process.env.TZ = originalTimezone;
    }
  });

  it("writes the edited time and the long date", () => {
    const originalTimezone = process.env.TZ;
    process.env.TZ = "UTC";
    try {
      expect(fmtEditedTime("2026-12-12T16:41:00Z")).toBe("4:41 PM");
      expect(fmtLongDate("2026-12-12T16:41:00Z")).toBe("Dec 12, 2026");
      expect(fmtLongDate("nope")).toBe("");
    } finally {
      if (originalTimezone === undefined) delete process.env.TZ;
      else process.env.TZ = originalTimezone;
    }
  });
});

describe("one page head, and a loading screen of the loaded shape (KAL-907)", () => {
  it("gives Documents and Templates the same head: 22px count band, controls on one line", () => {
    render(<HomeIndex {...props()} />);
    const documents = screen.getByRole("heading", { level: 1, name: "Documents" }).closest("header")!;
    cleanup();
    render(<TemplatesPanelHeader templateCount={2} query="" onQueryChange={vi.fn()} />);
    const templates = screen.getByRole("heading", { level: 1, name: "Templates" }).closest("header")!;
    for (const head of [documents, templates]) {
      for (const name of PAGE_HEAD.split(" ")) expect(head.classList).toContain(name);
      const count = head.querySelector("h1")!.nextElementSibling as HTMLElement;
      for (const name of PAGE_HEAD_COUNT.split(" ")) expect(count.classList).toContain(name);
      expect(head.className).not.toMatch(/(^|\s)flex-wrap(\s|$)/);
    }
  });

  it("keeps the head's controls 28px and never wraps them on a desktop", () => {
    render(<HomeIndex {...props({ selectMode: true, selectedIds: new Set(["w1"]) })} />);
    for (const id of ["share-selected-button", "delete-selected-button", "select-mode-toggle", "home-upload-button"]) {
      expect(screen.getByTestId(id).className).toContain("h-7");
    }
    const controls = screen.getByTestId("home-upload-button").parentElement!;
    expect(controls.className).toContain("flex-none");
    expect(controls.className).not.toMatch(/(^|\s)flex-wrap(\s|$)/);
    // The search field gives way first, down to Survey's 140px.
    const search = screen.getByPlaceholderText("Search documents").closest("label")!;
    expect(search.className).toContain("min-w-[140px]");
    expect(search.className).toContain("shrink");
  });

  it("loads in the loaded screen's own boxes", () => {
    render(<HomeSkeleton />);
    const head = screen.getByRole("heading", { level: 1, name: "Documents" }).closest("header")!;
    for (const name of PAGE_HEAD.split(" ")) expect(head.classList).toContain(name);
    const count = screen.getByTestId("home-skeleton-count");
    for (const name of PAGE_HEAD_COUNT.split(" ")) expect(count.classList).toContain(name);
    // The same controls hold the head's room, unseen.
    const actions = screen.getByTestId("home-skeleton-actions");
    expect(actions.className).toContain("invisible");
    expect(actions.querySelector("input[type=search]")).not.toBeNull();
    expect(Array.from(actions.querySelectorAll("button")).map((button) => button.className.includes("h-7"))).toEqual([true, true]);
    // Column heads and rows on the list's own grid, with the Preview beside.
    const skeletonHead = screen.getByTestId("home-skeleton-head");
    for (const name of LEDGER_HEAD.split(" ")) expect(skeletonHead.classList).toContain(name);
    expect(skeletonHead.classList).toContain("is-preview");
    const rows = screen.getAllByTestId("home-skeleton-row");
    expect(rows).toHaveLength(7);
    for (const name of LEDGER_ROW.split(" ")) expect(rows[0]!.classList).toContain(name);
    expect(rows[0]!.classList).toContain("is-preview");
    expect(screen.getByTestId("home-skeleton-card").className).toContain("md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]");
    expect(screen.getByTestId("home-skeleton-preview").className).toContain("p-[18px]");
  });

  it("matches the loaded list card and its rows' cells", () => {
    render(<HomeIndex {...props()} />);
    const loadedCard = screen.getByTestId("dropzone").className;
    const loadedCells = Array.from(document.querySelector("[data-walkthrough-card='w1']")!.children).map((cell) => cell.className);
    cleanup();
    render(<HomeSkeleton />);
    const card = screen.getByTestId("home-skeleton-card").className;
    for (const name of loadedCard.split(/\s+/).filter(Boolean)) expect(card.split(/\s+/)).toContain(name);
    const cells = Array.from(screen.getAllByTestId("home-skeleton-row")[0]!.children).map((cell) => cell.className);
    expect(cells).toHaveLength(loadedCells.length);
    // The cells that set a row's height keep the same padding and line.
    for (const [index, needles] of [
      [2, ["px-[14px]", "py-3"]],
      [3, ["home-col-project", "py-3"]],
      [4, ["home-col-edited", "py-[10px]", "text-[11px]", "leading-[1.35]"]],
      [5, ["home-col-size", "py-3", "text-[11px]"]],
    ] as const) {
      for (const needle of needles) {
        expect(loadedCells[index]).toContain(needle);
        expect(cells[index]).toContain(needle);
      }
    }
  });
});

function walkthrough(overrides: Partial<Walkthrough>): Walkthrough {
  return {
    id: "w1",
    name: "Lobby",
    address: null,
    status: "draft",
    updated_at: "2026-12-11T09:00:00Z",
    thumbnail: { format: "pdf", signedUrl: "https://example.test/lobby.pdf?token=1", originalFilename: "lobby.pdf", width: null, height: null },
    size_bytes: 812,
    ...overrides,
  };
}

function props(overrides: Partial<ComponentProps<typeof HomeIndex>> = {}): ComponentProps<typeof HomeIndex> {
  return {
    initialUpdatedAtReferenceTimeMs: Date.parse("2026-12-12T17:00:00Z"),
    walkthroughs: [
      walkthrough({}),
      walkthrough({
        id: "w2",
        name: "Level 2",
        status: "field-ready",
        updated_at: "2026-12-12T16:41:00Z",
        project: { id: "p1", name: "Hospital wing" },
        size_bytes: 3140,
        created_at: "2026-12-01T10:00:00Z",
        thumbnail: { format: "pdf", signedUrl: "https://example.test/level-2.pdf?token=2", originalFilename: "level-2.pdf", width: null, height: null },
      }),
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
}
