// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FloorRail } from "./floor-rail";

vi.mock("./floor-rail-model", () => ({ deriveSheetEntries: () => [{ key: "floor-1:0" }] }));
vi.mock("./use-floor-rail-thumbnails", () => ({ useFloorRailThumbnails: () => ({ caches: {}, thumbnails: {}, handleThumbnailVisible: vi.fn() }) }));
vi.mock("./floor-rail-sheets-panel", () => ({ SheetsPanel: () => <div>Sheets body</div> }));
vi.mock("./floor-rail-search-panel", () => ({ SearchPanel: () => <div>Search body</div> }));
vi.mock("./floor-rail-bookmarks-panel", () => ({ BookmarksPanel: () => <div>Bookmarks body</div> }));

function Rail() {
  return <FloorRail walkthroughId="walkthrough-1" floors={[]} nodes={[]} pdfPageCounts={{}}
    activePageKey={null} searchResults={[]} activeSearchResultId={null}
    onSearchResultsChange={vi.fn()} onActiveSearchResultChange={vi.fn()} onJump={vi.fn()} onJumpToSearchResult={vi.fn()}
    footerAction={<button type="button">Share walkthrough</button>} />;
}

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => window.setTimeout(() => callback(performance.now()), 0));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("FloorRail persistent tabs", () => {
  it("uses the same tabs to open, switch and close beside the permanent icon strip", () => {
    render(<Rail />);
    const strip = screen.getByTestId("floor-rail-tab-strip");
    const sheets = screen.getByRole("button", { name: "Sheets" });
    const search = screen.getByRole("button", { name: "Search Text" });
    expect(sheets.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: "Expand sidebar" })).toBeNull();
    fireEvent.click(sheets);
    expect(sheets.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(sheets.getAttribute("aria-controls")!)?.textContent).toContain("Sheets body");
    fireEvent.click(search);
    expect(search.getAttribute("aria-expanded")).toBe("true");
    expect(sheets.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByTestId("floor-rail-tab-strip")).toBe(strip);
    expect(screen.getByRole("button", { name: "Sheets" })).toBe(sheets);
    expect(strip.contains(screen.getByRole("button", { name: "Share walkthrough" }))).toBe(true);
    fireEvent.click(search);
    expect(screen.getByTestId("floor-rail").getAttribute("data-open")).toBe("false");
    expect(screen.queryByText("Search body")).toBeNull();
  });

  it("returns keyboard close focus to the exact active persistent tab", async () => {
    render(<Rail />);
    const bookmarks = screen.getByRole("button", { name: "Bookmarks" });
    fireEvent.click(bookmarks);
    const close = screen.getByRole("button", { name: "Close floor plan panel" });
    close.focus();
    fireEvent.click(close, { detail: 0 });
    await waitFor(() => expect(document.activeElement).toBe(bookmarks));
    expect(bookmarks.getAttribute("aria-expanded")).toBe("false");
  });
});
