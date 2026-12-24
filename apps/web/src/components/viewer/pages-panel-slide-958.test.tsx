// @vitest-environment jsdom
// Walkthru #958 (tester on 944, also on master): the Pages panel's edge fell
// a frame or two behind the drawing as it opened and closed. The drawing
// glides on translate, off the main thread; the panel glided on clip-path,
// which waits for the main thread. The panel now slides out from under the
// strip on translate too, with its contents held still, so the two keep in
// step.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FloorRail } from "./floor-rail";

// The left rail's own panels load PDFs and talk to the server; this file is
// about the rail's frame, so each panel is a stub.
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


beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function leftRail() {
  return (
    <FloorRail
      walkthroughId="w"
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
    />
  );
}

describe("the Pages panel slides on translate, in step with the drawing (#958)", () => {
  it("opens from under the strip with its contents held still", async () => {
    render(leftRail());
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Pages" }));
    const panel = screen.getByTestId("floor-rail-panel");
    const contents = panel.firstElementChild as HTMLElement;
    expect(panel.className).toContain("transition-[translate] duration-[var(--motion-panel)] ease-[var(--ease-out)]");
    expect(panel.className).toContain("[translate:0px_0px]");
    expect(panel.className).toContain("starting:[translate:-100%_0px]");
    expect(contents.className).toContain("transition-[translate] duration-[var(--motion-panel)] ease-[var(--ease-out)]");
    expect(contents.className).toContain("starting:[translate:100%_0px]");
    expect(panel.className).not.toContain("clip-path");
  });

  it("slides back under the strip on close, its contents still held", async () => {
    render(leftRail());
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Pages" }));
    fireEvent.click(screen.getByRole("button", { name: "Close Pages" }));
    const panel = screen.getByTestId("floor-rail-panel");
    expect(panel.className).toContain("[translate:-100%_0px]");
    expect(panel.className).not.toContain("[translate:0px_0px]");
    expect((panel.firstElementChild as HTMLElement).className).toContain("[translate:100%_0px]");
  });

  it("keeps the strip above the panel and cuts the panel off at the rail's left edge", async () => {
    render(leftRail());
    await act(async () => {});
    const rail = screen.getByTestId("floor-rail");
    // The strip and the panel stand side by side over the rail's foot band.
    const strip = rail.firstElementChild?.firstElementChild as HTMLElement;
    expect(strip.className).toMatch(/(^| )relative( |$)/);
    expect(strip.className).toContain("z-[1]");
    // Only the left side is cut; the others reach far out, so menus never are.
    expect(rail.className).toContain("[clip-path:inset(-9999px_-9999px_-9999px_0px)]");
    // A phone has no sliding panel, and Safari hides menus inside a clip.
    expect(rail.className).toContain("phone:[clip-path:none]");
  });
});
