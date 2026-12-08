// @vitest-environment jsdom
// Walkthru #971: the sync status at the left rail's foot showed two hairlines
// with an empty gap between them. The foot draws one; the sync status drew a
// second whenever footerAction was set, even when it rendered only the laser
// and ruler layers (no button). The line between the foot's buttons and the
// sync status now shows only when the foot holds a button.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FloorRail } from "./floor-rail";

vi.mock("./floor-rail-sheets-panel", () => ({ SheetsPanel: () => <div>Pages body</div> }));
vi.mock("./floor-rail-search-panel", () => ({ SearchPanel: () => <div>Search body</div> }));
vi.mock("./floor-rail-bookmarks-panel", () => ({ BookmarksPanel: () => <div>Bookmarks body</div> }));
vi.mock("./floor-rail-markups-panel", () => ({ MarkupsPanel: () => <div>Markups body</div> }));
vi.mock("./floor-rail-comments-panel", () => ({ CommentsPanel: () => <div>Comments body</div> }));
vi.mock("./floor-rail-layers-panel", () => ({ LayersPanel: () => <div>Layers body</div> }));
vi.mock("./sync-status-rail", () => ({ SyncStatusRailFoot: () => <div data-testid="sync-foot" /> }));
vi.mock("./viewer-mode", () => ({ useViewerMode: () => ({ mode: "edit", deviceFile: false }) }));
vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: (key: string) => key === "sync-status" }));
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

afterEach(cleanup);

async function rail(footerAction: React.ReactNode) {
  render(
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
      footerAction={footerAction}
    />,
  );
  await act(async () => {});
  return screen.getByTestId("sync-foot");
}

/** Every element from the sync status up to the foot, which draws the one top line. */
function linesAbove(sync: HTMLElement) {
  const lines: HTMLElement[] = [];
  for (let node: HTMLElement | null = sync; node && !node.className.includes("mt-auto"); node = node.parentElement) {
    if (/(^|\s)border-t(\s|$)/.test(node.className)) lines.push(node);
  }
  return lines;
}

describe("one hairline at the rail's foot (#971)", () => {
  it("draws no second line of its own above the sync status, only the foot's", async () => {
    const sync = await rail(
      <div data-rail-extra className="contents">
        <span data-testid="laser-layer" />
      </div>,
    );
    expect(linesAbove(sync)).toHaveLength(0);
    const foot = sync.closest(".mt-auto") as HTMLElement;
    expect(foot.className).toMatch(/(^|\s)border-t(\s|$)/);
  });

  it("puts the line under the foot's buttons only while a button is there", async () => {
    const sync = await rail(<button type="button">Pinned tools</button>);
    const actions = sync.parentElement!.querySelector("[data-rail-foot-actions]") as HTMLElement;
    expect(actions.contains(screen.getByRole("button", { name: "Pinned tools" }))).toBe(true);
    // The line is drawn by has-[button]: with only layers inside, no line.
    expect(actions.className).toContain("has-[button]:border-b");
    expect(actions.className).toContain("has-[button]:mb-1");
    expect(actions.className).not.toMatch(/(^|\s)border-b(\s|$)/);
  });
});
