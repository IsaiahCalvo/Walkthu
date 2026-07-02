// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SearchPanel } from "./floor-rail-search-panel";
import type { RailSearchResult, SheetEntry } from "./floor-rail-model";
import { loadPageTextData } from "./floor-rail-pdf";

vi.mock("./floor-rail-pdf", () => ({
  buildRectanglesForMatch: vi.fn(() => [
    { x: 10, y: 20, width: 30, height: 40 },
  ]),
  loadPageTextData: vi.fn(),
}));

function sheet(
  overrides: Partial<SheetEntry> & Pick<SheetEntry, "key" | "floorId" | "sheetNumber">,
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
  render(<SearchPanel {...props} />);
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

  it("navigates search results with buttons, Enter, and F3", () => {
    const first = searchResult("first", 1);
    const second = searchResult("second", 2);
    const props = renderSearchPanel({
      searchResults: [first, second],
      activeSearchResultId: "first",
    });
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

  it("clears the search with Escape only while the input is focused", () => {
    const props = renderSearchPanel();
    const input = screen.getByPlaceholderText("Search text in PDF...");

    fireEvent.change(input, { target: { value: "door" } });
    vi.mocked(props.onSearchResultsChange).mockClear();

    input.blur();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(props.onSearchResultsChange).not.toHaveBeenCalled();
    expect((input as HTMLInputElement).value).toBe("door");

    input.focus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(props.onSearchResultsChange).toHaveBeenCalledWith([]);
    expect(props.onActiveSearchResultChange).toHaveBeenCalledWith(null);
    expect((input as HTMLInputElement).value).toBe("");
  });

  it("binds the document keydown listener once across active-index changes", () => {
    const addSpy = vi.spyOn(document, "addEventListener");
    const first = searchResult("first", 1);
    const second = searchResult("second", 2);
    const props: Parameters<typeof SearchPanel>[0] = {
      entries: [sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 })],
      searchResults: [first, second],
      activeSearchResultId: "first",
      onSearchResultsChange: vi.fn(),
      onActiveSearchResultChange: vi.fn(),
      onJumpToSearchResult: vi.fn(),
      pdfCache: new Map(),
      pageTextCache: new Map(),
    };
    const { rerender } = render(<SearchPanel {...props} />);
    const keydownBinds = () =>
      addSpy.mock.calls.filter(([type]) => type === "keydown").length;
    const initialBinds = keydownBinds();

    rerender(<SearchPanel {...props} activeSearchResultId="second" />);
    expect(keydownBinds()).toBe(initialBinds);

    // Navigation still works through the ref after the active index changed:
    // F3 from "second" wraps to "first".
    fireEvent.keyDown(document, { key: "F3" });
    expect(props.onJumpToSearchResult).toHaveBeenLastCalledWith(first);
  });
});
