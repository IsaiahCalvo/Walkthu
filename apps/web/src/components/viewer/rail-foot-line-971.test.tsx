// @vitest-environment jsdom
// Walkthru #971: the left rail's foot drew two hairlines with an empty gap.
// Owner 2026-12-24 (KAL-999): the foot is Survey's. Toolbars and Keyboard
// shortcuts, then under the one line History and your picture, whose dot is
// the sync status.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FloorRail } from "./floor-rail";
import { PhoneWalkFrameProvider } from "./phone-walk-frame";
import { useSyncTracked } from "@/lib/sync-badge-target";

vi.mock("./floor-rail-sheets-panel", () => ({ SheetsPanel: () => <div>Pages body</div> }));
vi.mock("./floor-rail-search-panel", () => ({ SearchPanel: () => <div>Search body</div> }));
vi.mock("./floor-rail-bookmarks-panel", () => ({ BookmarksPanel: () => <div>Bookmarks body</div> }));
vi.mock("./floor-rail-markups-panel", () => ({ MarkupsPanel: () => <div>Markups body</div> }));
vi.mock("./floor-rail-comments-panel", () => ({ CommentsPanel: () => <div>Comments body</div> }));
vi.mock("./floor-rail-layers-panel", () => ({ LayersPanel: () => <div>Layers body</div> }));
vi.mock("./floor-rail-history-panel", () => ({ HistoryPanel: () => <div>History body</div> }));
vi.mock("@/lib/use-signed-out", () => ({ useSignedOut: () => false }));
vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));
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

function railNode(footerAction: React.ReactNode) {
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
      footerAction={footerAction}
    />
  );
}

const rail = (footerAction: React.ReactNode) => render(railNode(footerAction));

function Tracked({ id }: { id: string }) {
  return <span data-testid="tracked">{String(useSyncTracked(id))}</span>;
}

describe("the rail's foot (#971, KAL-999)", () => {
  it("shows no sync status of its own and draws one line above its buttons", async () => {
    rail(<button type="button">Pinned tools</button>);
    await act(async () => {});
    expect(screen.queryByTestId("sync-status")).toBeNull();
    const actions = document.querySelector("[data-rail-foot-actions]") as HTMLElement;
    expect(actions.contains(screen.getByRole("button", { name: "Pinned tools" }))).toBe(true);
    expect(actions.className).not.toMatch(/border-[bt]/);
    expect([...actions.querySelectorAll("button")].map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual([
      // On top, so the two under it hold still when it comes and goes.
      "Pinned tools",
      "Toolbars",
      "Keyboard shortcuts",
    ]);
    const foot = document.querySelector("[data-presence-footer='collapsed']") as HTMLElement;
    expect(foot.className).toMatch(/(^|\s)border-t(\s|$)/);
    expect(foot.contains(screen.getByRole("button", { name: "History" }))).toBe(true);
  });

  it("holds your picture under History, which opens the account menu", async () => {
    render(
      <PhoneWalkFrameProvider value={{ onBack: vi.fn(), onRename: vi.fn(), user: { id: "u1", email: "pat@example.com", displayName: "Pat Doe" }, onOpenHome: vi.fn() }}>
        {railNode(null)}
      </PhoneWalkFrameProvider>,
    );
    await act(async () => {});
    const foot = document.querySelector("[data-presence-footer='collapsed']") as HTMLElement;
    const picture = screen.getByRole("button", { name: "Open account menu" });
    expect(foot.contains(picture)).toBe(true);
    const history = screen.getByRole("button", { name: "History" });
    expect(history.compareDocumentPosition(picture) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(picture);
    const menu = screen.getByRole("menu", { name: "Account menu" });
    expect([...menu.querySelectorAll("[role='menuitem']")].map((row) => row.textContent?.trim())).toEqual(
      expect.arrayContaining(["Settings / Account", "Connected services", "Keyboard shortcuts", "Sign out"]),
    );
  });

  it("opens History beside the rail, with the picture and History in one band under it", async () => {
    rail(null);
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    expect(screen.getByText("History body")).toBeTruthy();
    expect(document.querySelector("[data-presence-footer='collapsed']")).toBeNull();
    const band = document.querySelector("[data-presence-footer='expanded']") as HTMLElement;
    expect(band.contains(screen.getByRole("button", { name: "History" }))).toBe(true);
  });

  // Two holds, one on the icon strip and one on the foot, pushed Toolbars and Keyboard shortcuts up when a panel opened.
  it("makes room for the band in one place only, so no icon moves when a panel opens", async () => {
    render(
      <PhoneWalkFrameProvider value={{ onBack: vi.fn(), onRename: vi.fn(), user: { id: "u1", email: "pat@example.com", displayName: "Pat Doe" }, onOpenHome: vi.fn() }}>
        {railNode(null)}
      </PhoneWalkFrameProvider>,
    );
    await act(async () => {});
    // The panel an earlier test opened is still open (the rail keeps it).
    if (!document.querySelector("[data-presence-footer='expanded']")) fireEvent.click(screen.getByRole("button", { name: "History" }));
    const holds = [...document.querySelectorAll<HTMLElement>("[style*='padding-bottom']")];
    expect(holds.map((node) => node.dataset.railFootActions ?? node.className)).toEqual([""]);
    expect(holds[0].style.paddingBottom).toMatch(/^calc\(8px \+ var\(--rail-foot-hold, \d+px\)\)$/);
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
