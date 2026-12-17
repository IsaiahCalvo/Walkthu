// @vitest-environment jsdom
// KAL-907 (owner, Dec 12): "Copy Survey. Survey has files, project, last
// edited, and size columns." Walkthru's Documents list takes Survey's
// DocumentsLedger columns, sizes and Preview, with no status anywhere, and
// the loading screen is the loaded screen's own shape.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ComponentProps } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setDeviceCacheOwnerResolverForTests } from "@/lib/device-cache/device-cache-owner";
import { resetWalkthroughThumbnailCacheForTests } from "../walkthrough-thumbnail";
import { TemplatesPanelHeader } from "../templates/template-navigation";
import { HomeIndex } from "./home-index";
import { HomeSkeleton } from "./home-skeleton";
import { fmtEditedTime, fmtLongDate, fmtSize } from "./home-formatters";
import {
  DOCUMENT_ROW_GRID,
  LEDGER_HEAD,
  PAGE_HEAD,
  PAGE_HEAD_COUNT,
} from "./home-control-classes";
import { resetHomeListStores } from "./home-columns";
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
  resetHomeListStores();
});

describe("Documents list columns, as Survey's (KAL-907)", () => {
  it("heads the list with the default columns: File, Project, Last opened, Last edited, Size, Labels", () => {
    render(<HomeIndex {...props()} />);
    const head = screen.getByTestId("home-ledger-head");
    const labels = Array.from(head.querySelectorAll("[data-ledger-label]")).map((label) => label.textContent);
    expect(labels).toEqual(["File", "Project", "Last opened", "Last edited", "Size"]);
    // Labels heads its column but doesn't sort.
    expect(head.querySelector("[data-home-col='labels']")?.textContent).toBe("Labels");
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
      // A document in no project shows a dash, the list's empty cell
      // (KAL-907 Home parity), and an unknown size shows one too.
      const first = document.querySelector<HTMLElement>("[data-walkthrough-card='w1'] [data-ledger-cell='project']")!;
      expect(first.textContent).toBe("—");
      expect(first.hasAttribute("data-empty")).toBe(true);
      expect(cell("project").hasAttribute("data-empty")).toBe(false);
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

  it("uses Survey's column widths for the heads and the rows alike", () => {
    expect(css).toContain(".home-ledger-scroll { container-type: inline-size; }");
    const view = render(<HomeIndex {...props()} />);
    const head = screen.getByTestId("home-ledger-head");
    const row = document.querySelector<HTMLElement>("[data-home-card='w1'][data-home-row]")!;
    const template = "32px 54px minmax(160px, 2fr) 120px 108px 110px 72px 156px 36px";
    expect(head.style.gridTemplateColumns).toBe(template);
    expect(row.style.gridTemplateColumns).toBe(template);
    for (const name of DOCUMENT_ROW_GRID.split(" ")) expect(row.classList).toContain(name);
    // The row's button takes the wrapper's tracks, so its cells sit under the heads.
    expect(row.querySelector("[data-walkthrough-card]")!.className).toContain("grid-cols-subgrid");
    fireEvent.click(screen.getByRole("button", { name: "Close preview" }));
    expect(screen.getByTestId("home-ledger-head").style.gridTemplateColumns).toBe(template);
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
    const download = within(pane).getByTestId("walkthrough-preview-download");
    for (const button of [open, download]) {
      expect(button.className).toContain("h-7");
      expect(button.className).not.toMatch(/\bh-8\b/);
    }
    expect(download.className).toContain("w-7");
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
    for (const id of ["share-selected-button", "delete-selected-button", "home-upload-button"]) {
      expect(screen.getByTestId(id).className).toContain("h-7");
    }
    // Select sits on the count's line in the Filter button's 24px box.
    expect(screen.getByTestId("select-mode-toggle").className).toContain("h-6");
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
    const template = "32px 54px minmax(160px, 2fr) 120px 108px 110px 72px 156px 36px";
    expect(skeletonHead.style.gridTemplateColumns).toBe(template);
    const rows = screen.getAllByTestId("home-skeleton-row");
    expect(rows).toHaveLength(7);
    for (const name of DOCUMENT_ROW_GRID.split(" ")) expect(rows[0]!.classList).toContain(name);
    expect(rows[0]!.style.gridTemplateColumns).toBe(template);
    expect(screen.getByTestId("home-skeleton-card").className).toContain("desk:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]");
    expect(screen.getByTestId("home-skeleton-preview").className).toContain("p-[18px]");
  });

  it("matches the loaded list card and its rows' cells", () => {
    render(<HomeIndex {...props()} />);
    const loadedCard = screen.getByTestId("dropzone").className;
    const loadedRow = document.querySelector<HTMLElement>("[data-walkthrough-card='w1']")!;
    const loadedCells = Array.from(loadedRow.children).map((cell) => cell.className);
    const loadedPad = (loadedRow.children[2] as HTMLElement).style.paddingTop;
    cleanup();
    render(<HomeSkeleton />);
    const card = screen.getByTestId("home-skeleton-card").className;
    for (const name of loadedCard.split(/\s+/).filter(Boolean)) expect(card.split(/\s+/)).toContain(name);
    const skeletonRow = screen.getAllByTestId("home-skeleton-row")[0]!.firstElementChild as HTMLElement;
    const cells = Array.from(skeletonRow.children).map((cell) => cell.className);
    expect(cells).toHaveLength(loadedCells.length);
    // The cells that set a row's height keep the same padding and line:
    // the name's padding is the list size's (12px in the medium list).
    expect(loadedPad).toBe("12px");
    expect((skeletonRow.children[2] as HTMLElement).style.paddingTop).toBe(loadedPad);
    for (const [index, needles] of [
      [2, ["px-[14px]"]],
      [5, ["py-1.5", "text-[11px]", "leading-[1.35]"]],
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
