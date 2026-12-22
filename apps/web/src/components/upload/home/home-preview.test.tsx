// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import type { ComponentProps } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HomeIndex } from "./home-index";
import type { Walkthrough } from "./home-types";
import { stubPhoneMedia } from "@/test/phone-media";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("Documents preview, built as Survey's (KAL-907)", () => {
  it("names the section Documents and opens previewing the first row", () => {
    render(<HomeIndex {...props()} />);
    expect(screen.getByRole("heading", { level: 1, name: "Documents" })).toBeTruthy();
    expect(screen.getByPlaceholderText("Search documents")).toBeTruthy();
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("2 files");
    const pane = screen.getByTestId("walkthrough-preview");
    expect(within(pane).getByText("Preview")).toBeTruthy();
    expect(within(pane).getByRole("heading", { name: "Lobby" })).toBeTruthy();
    expect(within(pane).getByText("Double-click a row or press Enter to open it")).toBeTruthy();
    expect(card("w1").getAttribute("data-picked")).toBe("true");
  });

  it("picks a row on a click and shows it in the pane without opening it", () => {
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ onOpenWalkthrough })} />);
    fireEvent.click(card("w2"));
    const pane = screen.getByTestId("walkthrough-preview");
    expect(within(pane).getByRole("heading", { name: "Level 2" })).toBeTruthy();
    // Survey's meta line: Project · Size; then its dates, never a status.
    expect(within(pane).getByTestId("walkthrough-preview-meta").textContent).toBe("Hospital wing · 3.1 KB · 2 pages");
    expect(within(pane).getByText("Last edited").nextElementSibling?.textContent).toBe("May 29, 2026");
    expect(within(pane).getByText("Created").nextElementSibling?.textContent).toBe("May 1, 2026");
    expect(within(pane).queryByText("Status")).toBeNull();
    expect(within(pane).queryByText("Nodes")).toBeNull();
    expect(card("w2").getAttribute("data-picked")).toBe("true");
    expect(card("w1").getAttribute("data-picked")).toBeNull();
    expect(onOpenWalkthrough).not.toHaveBeenCalled();
  });

  it("opens on a double-click, on Enter and from the pane's Open", () => {
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ onOpenWalkthrough })} />);
    fireEvent.doubleClick(card("w2"));
    expect(onOpenWalkthrough).toHaveBeenLastCalledWith("w2", "Level 2");
    fireEvent.keyDown(card("w1"), { key: "Enter" });
    expect(onOpenWalkthrough).toHaveBeenLastCalledWith("w1", "Lobby");
    fireEvent.click(card("w2"));
    fireEvent.click(screen.getByTestId("walkthrough-preview-open"));
    expect(onOpenWalkthrough).toHaveBeenLastCalledWith("w2", "Level 2");
    expect(onOpenWalkthrough).toHaveBeenCalledTimes(3);
  });

  it("closes the pane, and a click on a row brings it back", () => {
    render(<HomeIndex {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: "Close preview" }));
    expect(screen.queryByTestId("walkthrough-preview")).toBeNull();
    expect(card("w1").getAttribute("data-picked")).toBeNull();
    fireEvent.click(card("w2"));
    expect(within(screen.getByTestId("walkthrough-preview")).getByRole("heading", { name: "Level 2" })).toBeTruthy();
  });

  it("still toggles the pick in Select mode", () => {
    const onToggleSelect = vi.fn();
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ selectMode: true, onToggleSelect, onOpenWalkthrough })} />);
    fireEvent.click(card("w2"));
    fireEvent.doubleClick(card("w2"));
    expect(onToggleSelect).toHaveBeenCalledWith("w2");
    expect(onOpenWalkthrough).not.toHaveBeenCalled();
  });

  it("opens on a finger tap, as Survey's tablet list does", () => {
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ onOpenWalkthrough })} />);
    fireEvent.pointerDown(card("w2"), { pointerType: "touch" });
    fireEvent.click(card("w2"));
    expect(onOpenWalkthrough).toHaveBeenCalledWith("w2", "Level 2");
  });

  it("keeps tap-to-open and shows no pane in the phone layout", () => {
    stubPhoneMedia(true);
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ onOpenWalkthrough })} />);
    expect(screen.queryByTestId("walkthrough-preview")).toBeNull();
    fireEvent.click(card("w2"));
    expect(onOpenWalkthrough).toHaveBeenCalledWith("w2", "Level 2");
  });

  it("keeps the desktop layout in a narrow desktop window; a mouse click picks, a double-click opens (D2)", () => {
    // The pane hides by a container query on the card's width (globals.css
    // home-docs, Survey's 608px rule), not by the window: it stays in the
    // page, marked as the pane that rule drops.
    stubPhoneMedia(false, { narrowDesk: true });
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ onOpenWalkthrough })} />);
    expect(screen.getByTestId("walkthrough-preview").hasAttribute("data-home-pane")).toBe(true);
    expect(screen.getByTestId("dropzone").hasAttribute("data-home-card")).toBe(true);
    // Still the desktop layout: the column heads stay.
    expect(screen.getByTestId("home-ledger-head")).toBeTruthy();
    fireEvent.click(card("w2"));
    expect(onOpenWalkthrough).not.toHaveBeenCalled();
    fireEvent.doubleClick(card("w2"));
    expect(onOpenWalkthrough).toHaveBeenCalledWith("w2", "Level 2");
  });

  it("drops the pane by the card alone, so a narrow list keeps its rows' columns (#1003)", () => {
    const rules = readFileSync("src/app/globals.css", "utf8");
    const narrow = rules.slice(rules.indexOf("@container home-docs"));
    const [card, pane] = [...narrow.matchAll(/^\s*(\[data-home-card.*?) \{/gm)].map((match) => match[1]!);
    render(<HomeIndex {...props()} />);
    expect(Array.from(document.querySelectorAll(card!))).toEqual([screen.getByTestId("dropzone")]);
    expect(document.querySelector(pane!)).toBe(document.querySelector("[data-home-pane]"));
  });

  it("opens on a tap on the phone, but a modified click there still never opens (D2)", () => {
    stubPhoneMedia(true);
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ onOpenWalkthrough })} />);
    fireEvent.click(card("w2"), { shiftKey: true });
    expect(onOpenWalkthrough).not.toHaveBeenCalled();
    fireEvent.click(card("w2"));
    expect(onOpenWalkthrough).toHaveBeenCalledWith("w2", "Level 2");
  });

  it("picks a card in the grid too", () => {
    window.localStorage.setItem("walkthrough.homeLayout", "grid");
    const onOpenWalkthrough = vi.fn();
    render(<HomeIndex {...props({ onOpenWalkthrough })} />);
    fireEvent.click(card("w2"));
    expect(within(screen.getByTestId("walkthrough-preview")).getByRole("heading", { name: "Level 2" })).toBeTruthy();
    expect(onOpenWalkthrough).not.toHaveBeenCalled();
    fireEvent.doubleClick(card("w2"));
    expect(onOpenWalkthrough).toHaveBeenCalledWith("w2", "Level 2");
  });
});

function card(id: string): HTMLElement {
  return document.querySelector(`[data-walkthrough-card='${id}']`) as HTMLElement;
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

function props(overrides: Partial<ComponentProps<typeof HomeIndex>> = {}): ComponentProps<typeof HomeIndex> {
  return {
    initialUpdatedAtReferenceTimeMs: Date.parse("2026-05-29T12:00:00Z"),
    walkthroughs: [
      walkthrough({}),
      walkthrough({
        id: "w2",
        name: "Level 2",
        address: "12 Elm St",
        project: { id: "p1", name: "Hospital wing" },
        size_bytes: 3140,
        created_at: "2026-05-01T12:00:00Z",
        stats: { floors: 2, nodes: 7, notes: 0, photos: 1, audioMs: 65000, fileFormat: "pdf" },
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

describe("Survey-style Documents controls", () => {
  it("keeps selection beside the count and search, CSV and New / Import together", () => {
    const onNewImport = vi.fn();
    render(<HomeIndex {...props({ onNewImport })} />);
    const search = screen.getByRole("searchbox", { name: "Search documents" });
    const group = search.closest("label")!.parentElement!;
    expect(Array.from(group.querySelectorAll("[data-home-control]")).map(el => el.getAttribute("data-home-control")))
      .toEqual(["search", "export", "upload"]);
    expect(screen.getByTestId("home-walkthrough-count").parentElement?.contains(screen.getByTestId("select-mode-toggle"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "New / Import" }));
    expect(onNewImport).toHaveBeenCalledOnce();
    const download = screen.getByRole<HTMLButtonElement>("button", { name: "Export list" });
    expect(download.disabled).toBe(false);
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(download.disabled).toBe(true);
  });

  it("focuses search with the visible keyboard shortcut but leaves an inert tab alone", () => {
    render(<HomeIndex {...props()} />);
    const search = screen.getByRole("searchbox", { name: "Search documents" });
    Object.defineProperty(search, "offsetParent", { value: document.body });
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(document.activeElement).toBe(search);
    search.blur();
    search.parentElement!.setAttribute("inert", "");
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(document.activeElement).not.toBe(search);
  });

  it("keeps CSV in the phone sort menu and changes the list order", () => {
    stubPhoneMedia(true);
    render(<HomeIndex {...props()} />);
    expect(screen.queryByRole("button", { name: "Export list" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show and sort documents" }));
    expect(screen.getByRole("menuitem", { name: "Export list" })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "File" }));
    expect(document.querySelector("[data-walkthrough-card]")?.getAttribute("data-walkthrough-card")).toBe("w2");
  });

  it("asks before exporting an incomplete document list", () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    render(<HomeIndex {...props({ hasMoreWalkthroughs: true })} />);
    fireEvent.click(screen.getByRole("button", { name: "Export list" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Only 2 documents"));
  });
});
