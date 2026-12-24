// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FloorRail } from "./floor-rail";

vi.mock("./floor-rail-sheets-panel", () => ({ SheetsPanel: () => <div>Pages body</div> }));
vi.mock("./floor-rail-search-panel", () => ({ SearchPanel: () => <div>Search body</div> }));
vi.mock("./floor-rail-bookmarks-panel", () => ({ BookmarksPanel: () => <div>Bookmarks body</div> }));
vi.mock("./floor-rail-markups-panel", () => ({ MarkupsPanel: () => <div>Markups body</div> }));
vi.mock("./floor-rail-comments-panel", () => ({ CommentsPanel: () => <div>Comments body</div> }));
vi.mock("./floor-rail-layers-panel", () => ({ LayersPanel: () => <div>Layers body</div> }));
vi.mock("./sync-status-rail", () => ({ SyncStatusRailFoot: () => null }));
vi.mock("./use-floor-rail-thumbnails", () => ({
  useFloorRailThumbnails: () => ({
    caches: { pdf: new Map(), pageText: new Map() },
    thumbnails: {},
    handleThumbnailVisible: () => {},
  }),
}));
vi.mock("./floor-rail-model", () => ({
  deriveSheetEntries: () => [{ key: "f:0", floorId: "f", pageIndex: 0, sheetNumber: 1, title: "Sheet 1" }],
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function open(walkthroughId: string) {
  return render(
    <FloorRail
      walkthroughId={walkthroughId}
      floors={[]}
      nodes={[]}
      pdfPageCounts={{}}
      activePageKey={null}
      searchResults={[]}
      activeSearchResultId={null}
      onSearchResultsChange={vi.fn()}
      onActiveSearchResultChange={vi.fn()}
      onJump={vi.fn()}
      onJumpToSearchResult={vi.fn()}
    />,
  );
}

const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");
const panel = () => screen.getByTestId("floor-rail-panel");

describe("the left panel comes back as it was left", () => {
  it("opens the same panel in the same walk, already in place", () => {
    const first = open("a");
    expect(pressed("Layers")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Layers" }));
    expect(panel().dataset.panelSlide).toBe("left-in");
    first.unmount();

    open("a");
    expect(pressed("Layers")).toBe("true");
    expect(panel().dataset.panelSlide).toBeUndefined();
  });

  it("slides again once it has been shut", () => {
    open("a").unmount();
    window.localStorage.setItem("walkthrough.railLayout.v1:a", JSON.stringify({ open: true, tab: "layers" }));
    open("a");
    fireEvent.click(screen.getByRole("button", { name: "Layers" }));
    fireEvent.click(screen.getByRole("button", { name: "Bookmarks" }));
    expect(panel().dataset.panelSlide).toBe("left-in");
  });

  it("stays shut when it was left shut, and in another walk", () => {
    const first = open("a");
    fireEvent.click(screen.getByRole("button", { name: "Layers" }));
    first.unmount();
    const other = open("b");
    expect(pressed("Layers")).toBe("false");
    other.unmount();

    const again = open("a");
    fireEvent.click(screen.getByRole("button", { name: "Layers" }));
    again.unmount();
    open("a");
    expect(pressed("Layers")).toBe("false");
  });

  it("falls back to Pages when the saved panel no longer exists", () => {
    window.localStorage.setItem("walkthrough.railLayout.v1:a", JSON.stringify({ open: true, tab: "gone" }));
    open("a");
    expect(pressed("Pages")).toBe("true");
  });
});
