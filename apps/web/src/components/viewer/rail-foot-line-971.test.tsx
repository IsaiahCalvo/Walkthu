// @vitest-environment jsdom
// Walkthru #971: the left rail's foot drew two hairlines with an empty gap.
// Owner 2026-12-08: the sync status left the foot for the dot on your picture
// (tab strip), so the foot holds only its buttons, under its one top line.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FloorRail } from "./floor-rail";
import { useSyncTracked } from "@/lib/sync-badge-target";

vi.mock("./floor-rail-sheets-panel", () => ({ SheetsPanel: () => <div>Pages body</div> }));
vi.mock("./floor-rail-search-panel", () => ({ SearchPanel: () => <div>Search body</div> }));
vi.mock("./floor-rail-bookmarks-panel", () => ({ BookmarksPanel: () => <div>Bookmarks body</div> }));
vi.mock("./floor-rail-markups-panel", () => ({ MarkupsPanel: () => <div>Markups body</div> }));
vi.mock("./floor-rail-comments-panel", () => ({ CommentsPanel: () => <div>Comments body</div> }));
vi.mock("./floor-rail-layers-panel", () => ({ LayersPanel: () => <div>Layers body</div> }));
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

function rail(footerAction: React.ReactNode) {
  return render(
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
}

function Tracked({ id }: { id: string }) {
  return <span data-testid="tracked">{String(useSyncTracked(id))}</span>;
}

describe("the rail's foot (#971, owner 2026-12-08)", () => {
  it("shows no sync status of its own and draws one line above its buttons", async () => {
    rail(<button type="button">Pinned tools</button>);
    await act(async () => {});
    expect(screen.queryByTestId("sync-status")).toBeNull();
    const actions = document.querySelector("[data-rail-foot-actions]") as HTMLElement;
    expect(actions.contains(screen.getByRole("button", { name: "Pinned tools" }))).toBe(true);
    expect(actions.className).not.toMatch(/border-b/);
    const foot = actions.closest(".mt-auto") as HTMLElement;
    expect(foot.className).toMatch(/(^|\s)border-t(\s|$)/);
  });

  it("has no foot at all with no buttons", async () => {
    rail(null);
    await act(async () => {});
    expect(document.querySelector("[data-rail-foot-actions]")).toBeNull();
  });

  it("tells the avatar that this walk syncs while it is open", async () => {
    const view = rail(null);
    render(<Tracked id="w" />);
    await act(async () => {});
    expect(screen.getByTestId("tracked").textContent).toBe("true");
    view.unmount();
    await act(async () => {});
    expect(screen.getByTestId("tracked").textContent).toBe("false");
  });
});
