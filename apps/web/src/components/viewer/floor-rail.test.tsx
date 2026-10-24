// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FloorRail } from "./floor-rail";

vi.mock("./use-floor-rail-thumbnails", () => ({ useFloorRailThumbnails: () => ({ caches: {}, thumbnails: {}, handleThumbnailVisible: vi.fn() }) }));
vi.mock("./floor-rail-sheets-panel", () => ({ SheetsPanel: () => <input aria-label="Saved panel state" defaultValue="draft" /> }));
vi.mock("./floor-rail-search-panel", () => ({ SearchPanel: () => <div>Search body</div> }));
vi.mock("./floor-rail-bookmarks-panel", () => ({ BookmarksPanel: () => <div>Bookmark body</div> }));

describe("FloorRail panel chrome", () => {
  it("keeps document actions mounted for an empty walkthrough",()=>{
    render(<FloorRail walkthroughId="empty" floors={[]} nodes={[]} pdfPageCounts={{}} activePageKey={null} searchResults={[]} activeSearchResultId={null} onSearchResultsChange={vi.fn()} onActiveSearchResultChange={vi.fn()} onJump={vi.fn()} onJumpToSearchResult={vi.fn()} footerAction={<button>Share or download</button>}/>);
    expect(screen.getByRole("button",{name:"Share or download"})).toBeTruthy();
  });

  afterEach(() => { cleanup(); vi.useRealTimers(); });
  it("opens and swaps panels, closes from the header, and keeps panel state", () => {
    vi.useFakeTimers();
    render(<FloorRail walkthroughId="test" sheetEntries={[{ key: "p1" } as never]} floors={[]} nodes={[]} pdfPageCounts={{}} activePageKey="p1" searchResults={[]} activeSearchResultId={null} onSearchResultsChange={vi.fn()} onActiveSearchResultChange={vi.fn()} onJump={vi.fn()} onJumpToSearchResult={vi.fn()} />);
    for (const name of ["Sheets", "Search Text", "Bookmarks"]) {
      expect(screen.getByRole("button", { name }).querySelector("svg")).toBeTruthy();
    }
    fireEvent.click(screen.getByRole("button", { name: "Sheets" }));
    expect(screen.getByRole("heading", { name: "Sheets" })).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Saved panel state" }), { target: { value: "kept" } });
    fireEvent.click(screen.getByRole("button", { name: "Search Text" }));
    expect(screen.getByRole("heading", { name: "Search text" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close Search text" }));
    expect(screen.getByTestId("floor-rail").dataset.open).toBe("false");
    expect(screen.getByTestId("floor-rail").style.width).toBe("308px");
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByTestId("floor-rail").style.width).toBe("48px");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Search Text" }));
    fireEvent.click(screen.getByRole("button", { name: "Sheets" }));
    expect((screen.getByRole("textbox", { name: "Saved panel state" }) as HTMLInputElement).value).toBe("kept");
    fireEvent.click(screen.getByRole("button", { name: "Sheets" }));
    expect(screen.getByTestId("floor-rail").dataset.open).toBe("false");
  });
});
