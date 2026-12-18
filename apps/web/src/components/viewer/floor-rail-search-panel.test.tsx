// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SearchPanel } from "./floor-rail-search-panel";
import type { RailSearchResult, SheetEntry } from "./floor-rail-model";
import { loadPageTextData } from "./floor-rail-pdf";
import {
  ViewerActiveStateProvider,
  type ViewerActiveState,
} from "./viewer-active-state";

vi.mock("./floor-rail-pdf", () => ({
  buildRectanglesForMatch: vi.fn(() => [
    { x: 10, y: 20, width: 30, height: 40 },
  ]),
  loadPageTextData: vi.fn(),
}));

function sheet(
  overrides: Partial<SheetEntry> &
    Pick<SheetEntry, "key" | "floorId" | "sheetNumber">,
): SheetEntry {
  return {
    key: overrides.key,
    floorId: overrides.floorId,
    pageIndex: overrides.pageIndex ?? 0,
    sheetNumber: overrides.sheetNumber,
    title: overrides.title ?? `Sheet ${overrides.sheetNumber}`,
    nodeCount: overrides.nodeCount ?? 0,
    thumbnailHint: overrides.thumbnailHint ?? "PDF",
    assetFormat: overrides.assetFormat ?? "pdf",
    signedUrl: overrides.signedUrl ?? "https://example.com/sheet.pdf",
  };
}

function searchResult(id: string, sheetNumber = 1): RailSearchResult {
  return {
    id,
    sheetKey: `floor-${sheetNumber}:0`,
    floorId: `floor-${sheetNumber}`,
    pageIndex: 0,
    sheetNumber,
    matchIndex: 0,
    length: 4,
    snippet: "Door opening",
    snippetMatchIndex: 0,
    rectangles: [{ x: 1, y: 2, width: 3, height: 4 }],
    bounds: null,
  };
}

function renderSearchPanel(
  overrides: Partial<Parameters<typeof SearchPanel>[0]> = {},
  activeViewer: ViewerActiveState | null = null,
) {
  const props: Parameters<typeof SearchPanel>[0] = {
    entries: [sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 })],
    searchResults: [],
    activeSearchResultId: null,
    onSearchResultsChange: vi.fn(),
    onActiveSearchResultChange: vi.fn(),
    onJumpToSearchResult: vi.fn(),
    pdfCache: new Map(),
    pageTextCache: new Map(),
    ...overrides,
  };
  const panel = <SearchPanel {...props} />;
  render(
    activeViewer ? (
      <ViewerActiveStateProvider value={activeViewer}>
        {panel}
      </ViewerActiveStateProvider>
    ) : (
      panel
    ),
  );
  return props;
}

describe("SearchPanel", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("clears results for an empty query", async () => {
    const props = renderSearchPanel();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });

    expect(props.onSearchResultsChange).toHaveBeenCalledWith([]);
    expect(props.onActiveSearchResultChange).toHaveBeenCalledWith(null);
  });

  it("searches PDF text and emits active results", async () => {
    vi.mocked(loadPageTextData).mockResolvedValue({
      text: "Front door and rear door",
      items: [],
      ranges: [],
      viewportTransform: [],
    });
    const props = renderSearchPanel();

    fireEvent.change(screen.getByPlaceholderText("Search text in PDF..."), {
      target: { value: "door" },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });

    expect(props.onSearchResultsChange).toHaveBeenLastCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          floorId: "floor-1",
          sheetNumber: 1,
          matchIndex: 6,
          length: 4,
        }),
        expect.objectContaining({
          matchIndex: 20,
        }),
      ]),
    );
    expect(props.onActiveSearchResultChange).toHaveBeenLastCalledWith(
      "floor-1:0:6:0",
    );
  });

  it("clears a visible query and focuses the input", () => {
    const props = renderSearchPanel();
    const input = screen.getByPlaceholderText("Search text in PDF...");

    fireEvent.change(input, { target: { value: "door" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));

    expect(props.onSearchResultsChange).toHaveBeenCalledWith([]);
    expect(props.onActiveSearchResultChange).toHaveBeenCalledWith(null);
    expect(document.activeElement).toBe(input);
  });

  it("Escape in the field with a query only clears it, and goes no further", () => {
    const outer = vi.fn();
    document.addEventListener("keydown", outer);
    renderSearchPanel();
    const input = screen.getByPlaceholderText("Search text in PDF...") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "door" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input.value).toBe("");
    expect(outer).not.toHaveBeenCalled();
    // With nothing typed, Escape goes on to whatever holds the panel.
    fireEvent.keyDown(input, { key: "Escape" });
    expect(outer).toHaveBeenCalledTimes(1);
    document.removeEventListener("keydown", outer);
  });

  it("does not focus its field on show when autoFocus is off (phone)", () => {
    renderSearchPanel({ autoFocus: false });
    expect(document.activeElement).not.toBe(screen.getByPlaceholderText("Search text in PDF..."));
  });

  it("navigates search results with buttons, Enter, and F3", () => {
    const first = searchResult("first", 1);
    const second = searchResult("second", 2);
    const props = renderSearchPanel(
      {
        searchResults: [first, second],
        activeSearchResultId: "first",
      },
      { walkthroughId: "walkthrough-1", isActive: true },
    );
    const input = screen.getByPlaceholderText("Search text in PDF...");

    fireEvent.click(screen.getByTitle("Next match (Enter)"));
    expect(props.onActiveSearchResultChange).toHaveBeenLastCalledWith("second");
    expect(props.onJumpToSearchResult).toHaveBeenLastCalledWith(second);

    input.focus();
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    expect(props.onActiveSearchResultChange).toHaveBeenLastCalledWith("second");

    fireEvent.keyDown(document, { key: "F3" });
    expect(props.onJumpToSearchResult).toHaveBeenLastCalledWith(second);
  });

  it.each([false, true])("handles Enter before the first hit (query changed: %s)", async (changeQuery) => {
    const jump = vi.fn();
    const entries = [sheet({ key: "floor-2:0", floorId: "floor-2", sheetNumber: 2 })];
    const pdfCache = new Map();
    const pageTextCache = new Map();
    vi.mocked(loadPageTextData).mockResolvedValue({
      text: "Door and desk", items: [], ranges: [], viewportTransform: [],
    });
    function Harness() {
      const [results, setResults] = useState<RailSearchResult[]>([]);
      const [id, setId] = useState<string | null>(null);
      return (
        <ViewerActiveStateProvider value={{ walkthroughId: "walk", isActive: true }}>
          <SearchPanel entries={entries} searchResults={results} activeSearchResultId={id}
            onSearchResultsChange={setResults} onActiveSearchResultChange={setId}
            onJumpToSearchResult={jump} pdfCache={pdfCache} pageTextCache={pageTextCache} />
        </ViewerActiveStateProvider>
      );
    }
    render(<Harness />);
    const input = screen.getByRole("textbox", { name: "Search text in PDF" });
    fireEvent.change(input, { target: { value: "Door" } });
    fireEvent.keyDown(input, { key: "Enter" });
    if (changeQuery) fireEvent.change(input, { target: { value: "desk" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(screen.getByTestId("search-result-counter").textContent).toBe("1 of 1");
    expect(jump).toHaveBeenCalledTimes(changeQuery ? 0 : 1);
    if (!changeQuery) expect(jump).toHaveBeenCalledWith(expect.objectContaining({ sheetNumber: 2, matchIndex: 0 }));
  });

  it("combines whole word and case filters", async () => {
    vi.mocked(loadPageTextData).mockResolvedValue({
      text: "Door doorway door_1 door", items: [], ranges: [], viewportTransform: [],
    });
    const props = renderSearchPanel();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "door" } });
    fireEvent.click(screen.getByRole("button", { name: "Whole word" }));
    // Survey's chips: a finger gets 44x36 (#684).
    expect(screen.getByRole("button", { name: "Match case" }).className).toContain("pointer-coarse:min-w-11");
    expect(screen.getByRole("button", { name: "Whole word" }).className).toContain("phone:h-9");
    fireEvent.click(screen.getByRole("button", { name: "Match case" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(props.onSearchResultsChange).toHaveBeenLastCalledWith([expect.objectContaining({ matchIndex: 20 })]);
  });

  it("bounds rows, shows the logical total, and paginates to distant results", () => {
    const results = Array.from({ length: 500 }, (_, index) =>
      searchResult(`result-${index}`, index + 1),
    );
    const onJumpToSearchResult = vi.fn();

    function Harness() {
      const [activeId, setActiveId] = useState<string | null>("result-0");
      return (
        <ViewerActiveStateProvider
          value={{ walkthroughId: "walkthrough-1", isActive: true }}
        >
          <SearchPanel
            entries={[]}
            searchResults={results}
            activeSearchResultId={activeId}
            onSearchResultsChange={vi.fn()}
            onActiveSearchResultChange={setActiveId}
            onJumpToSearchResult={onJumpToSearchResult}
            pdfCache={new Map()}
            pageTextCache={new Map()}
          />
        </ViewerActiveStateProvider>
      );
    }

    render(<Harness />);

    expect(screen.getByTestId("search-result-counter").textContent).toBe(
      "1 of 500",
    );
    expect(document.querySelectorAll("[data-result-index]")).toHaveLength(120);

    fireEvent.click(screen.getByRole("button", { name: "Next result page" }));
    fireEvent.click(screen.getByRole("button", { name: "Next result page" }));
    fireEvent.click(screen.getByRole("button", { name: "Next result page" }));

    const rows = document.querySelectorAll("[data-result-index]");
    expect(rows).toHaveLength(120);
    expect(document.querySelector('[data-result-index="450"]')).toBeTruthy();
    expect(screen.getByTestId("search-result-counter").textContent).toBe(
      "361 of 500",
    );

    fireEvent.click(document.querySelector('[data-result-index="450"]')!);
    expect(screen.getByTestId("search-result-counter").textContent).toBe(
      "451 of 500",
    );
    expect(onJumpToSearchResult).toHaveBeenLastCalledWith(results[450]);
  });

  it("moves the bounded result window across an Enter boundary", () => {
    const results = Array.from({ length: 240 }, (_, index) =>
      searchResult(`result-${index}`, index + 1),
    );

    function Harness() {
      const [activeId, setActiveId] = useState<string | null>("result-119");
      return (
        <ViewerActiveStateProvider
          value={{ walkthroughId: "walkthrough-1", isActive: true }}
        >
          <SearchPanel
            entries={[]}
            searchResults={results}
            activeSearchResultId={activeId}
            onSearchResultsChange={vi.fn()}
            onActiveSearchResultChange={setActiveId}
            onJumpToSearchResult={vi.fn()}
            pdfCache={new Map()}
            pageTextCache={new Map()}
          />
        </ViewerActiveStateProvider>
      );
    }

    render(<Harness />);
    const input = screen.getByPlaceholderText("Search text in PDF...");
    input.focus();
    fireEvent.keyDown(input, { key: "Enter" });

    expect(document.querySelector('[data-result-index="119"]')).toBeNull();
    expect(document.querySelector('[data-result-index="120"]')).toBeTruthy();
    expect(screen.getByTestId("search-result-counter").textContent).toBe(
      "121 of 240",
    );
  });

  it("fails closed without an exact active viewer identity", () => {
    const first = searchResult("first", 1);
    const second = searchResult("second", 2);
    const props = renderSearchPanel(
      {
        searchResults: [first, second],
        activeSearchResultId: "first",
      },
      { walkthroughId: null, isActive: true },
    );
    const input = screen.getByPlaceholderText("Search text in PDF...");
    fireEvent.change(input, { target: { value: "door" } });
    input.focus();

    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.keyDown(document, { key: "F3" });
    fireEvent.keyDown(document, { key: "g", metaKey: true });
    fireEvent.keyDown(document, { key: "Escape" });

    expect(props.onJumpToSearchResult).not.toHaveBeenCalled();
    expect((input as HTMLInputElement).value).toBe("door");
  });

  it("fails closed when rendered outside a viewer provider", () => {
    const props = renderSearchPanel({
      searchResults: [searchResult("first"), searchResult("second")],
      activeSearchResultId: "first",
    });
    const input = screen.getByPlaceholderText("Search text in PDF...");
    fireEvent.change(input, { target: { value: "door" } });
    input.focus();

    fireEvent.keyDown(document, { key: "F3" });
    fireEvent.keyDown(document, { key: "Escape" });

    expect(props.onJumpToSearchResult).not.toHaveBeenCalled();
    expect((input as HTMLInputElement).value).toBe("door");
  });

  it("ignores shortcuts for an identified inactive viewer", () => {
    const props = renderSearchPanel(
      {
        searchResults: [searchResult("first"), searchResult("second")],
        activeSearchResultId: "first",
      },
      { walkthroughId: "walkthrough-1", isActive: false },
    );

    fireEvent.keyDown(document, { key: "F3" });
    fireEvent.keyDown(document, { key: "g", ctrlKey: true });

    expect(props.onJumpToSearchResult).not.toHaveBeenCalled();
  });

  it("handles viewer shortcuts only for the active identified viewer", () => {
    const first = searchResult("first", 1);
    const second = searchResult("second", 2);
    const props = renderSearchPanel(
      {
        searchResults: [first, second],
        activeSearchResultId: "first",
      },
      { walkthroughId: "walkthrough-1", isActive: true },
    );
    const input = screen.getByPlaceholderText("Search text in PDF...");
    fireEvent.change(input, { target: { value: "door" } });
    input.focus();

    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.keyDown(document, { key: "F3", shiftKey: true });
    fireEvent.keyDown(document, { key: "g", ctrlKey: true });
    expect(props.onJumpToSearchResult).toHaveBeenCalledTimes(3);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(props.onSearchResultsChange).toHaveBeenCalledWith([]);
    expect((input as HTMLInputElement).value).toBe("");
  });

  it("leaves unrelated Escape handling alone", () => {
    const props = renderSearchPanel(
      { searchResults: [searchResult("first")] },
      { walkthroughId: "walkthrough-1", isActive: true },
    );
    const input = screen.getByPlaceholderText("Search text in PDF...");
    fireEvent.change(input, { target: { value: "door" } });
    input.blur();
    vi.mocked(props.onSearchResultsChange).mockClear();
    const event = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });

    document.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(props.onSearchResultsChange).not.toHaveBeenCalledWith([]);
    expect((input as HTMLInputElement).value).toBe("door");
  });
});
