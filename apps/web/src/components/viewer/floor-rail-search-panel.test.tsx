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

vi.mock("./floor-rail-pdf", async (importOriginal) => ({
  ...await importOriginal<typeof import("./floor-rail-pdf")>(),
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

  it("focuses the active open search and groups matches under source page headings",()=>{
    renderSearchPanel({searchResults:[searchResult("a",1),searchResult("b",1),searchResult("c",2)],isOpen:true},{walkthroughId:"w",isActive:true});
    expect(document.activeElement).toBe(screen.getByRole("textbox",{name:"Search text in PDF"}));
    expect(screen.getByText("Page 1")).toBeTruthy();expect(screen.getByText("Page 2")).toBeTruthy();
    expect(screen.getAllByRole("option")).toHaveLength(3);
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
    const props = renderSearchPanel(
      {
        searchResults: [first, second],
        activeSearchResultId: "first",
      },
      { walkthroughId: "walkthrough-1", isActive: true },
    );
    const input = screen.getByPlaceholderText("Search text in PDF...");

    fireEvent.click(screen.getByRole("button",{name:"Next match (Enter)"}));
    expect(props.onActiveSearchResultChange).toHaveBeenLastCalledWith("second");
    expect(props.onJumpToSearchResult).toHaveBeenLastCalledWith(second);

    input.focus();
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    expect(props.onActiveSearchResultChange).toHaveBeenLastCalledWith("second");

    fireEvent.keyDown(document, { key: "F3" });
    expect(props.onJumpToSearchResult).toHaveBeenLastCalledWith(second);
  });

  it("groups the full result list like Survey and reaches distant matches", () => {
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
    expect(document.querySelectorAll("[data-result-index]")).toHaveLength(500);

    expect(screen.getByRole("listbox",{name:"Search results"})).toBeTruthy();
    expect(document.querySelector('[data-result-index="450"]')).toBeTruthy();
    fireEvent.click(document.querySelector('[data-result-index="450"]')!);
    expect(screen.getByTestId("search-result-counter").textContent).toBe(
      "451 of 500",
    );
    expect(onJumpToSearchResult).toHaveBeenLastCalledWith(results[450]);
  });

  it("keeps all grouped rows available when Enter moves to the next match", () => {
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

    expect(document.querySelector('[data-result-index="119"]')).toBeTruthy();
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
