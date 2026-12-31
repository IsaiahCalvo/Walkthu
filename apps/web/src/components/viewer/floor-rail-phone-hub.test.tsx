// @vitest-environment jsdom
// KAL-946: on a phone, Pages, Search and Bookmarks (and the other strip
// panels) rise in Survey's hub, a bottom sheet with the panel tabs under its
// handle (Survey PDFSidebar.jsx + mobilePdfViewer.css .mobile-pdf-sheet),
// instead of sliding in from the left. A desk keeps its side panel.
// KAL-948: the hub opens from the bottom dock's pill, as Survey's, on the
// tab used last; the left rail no longer carries the panel tabs.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { FloorRail } from "./floor-rail";
import { phoneKeepsSheetOpen } from "./floor-rail-model";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerModeProvider } from "./viewer-mode";

const seen = vi.hoisted(() => ({ commentsMounts: 0, requestShow: null as null | (() => void), searchAutoFocus: undefined as boolean | undefined }));

vi.mock("./floor-rail-sheets-panel", () => ({
  SheetsPanel: ({ onJump }: { onJump: (floorId: string, pageIndex: number) => void }) => (
    <button type="button" onClick={() => onJump("f", 1)}>Page 2</button>
  ),
}));
vi.mock("./floor-rail-search-panel", () => ({
  SearchPanel: ({ onJumpToSearchResult, autoFocus }: { onJumpToSearchResult: (result: unknown, picked: boolean) => void; autoFocus?: boolean }) => {
    seen.searchAutoFocus = autoFocus;
    return <button type="button" onClick={() => onJumpToSearchResult({ id: "r1" }, true)}>Match on page 1</button>;
  },
}));
vi.mock("./floor-rail-bookmarks-panel", () => ({
  BookmarksPanel: ({ onJump }: { onJump: (floorId: string, pageIndex: number) => void }) => (
    <button type="button" onClick={() => onJump("f", 0)}>Lobby bookmark</button>
  ),
}));
vi.mock("./floor-rail-markups-panel", () => ({ MarkupsPanel: () => null }));
vi.mock("./floor-rail-layers-panel", () => ({ LayersPanel: () => null }));
vi.mock("./floor-rail-comments-panel", async () => {
  const { useEffect } = await import("react");
  return {
    CommentsPanel: ({ onRequestShow }: { onRequestShow: () => void }) => {
      useEffect(() => {
        seen.commentsMounts += 1;
        seen.requestShow = onRequestShow;
      }, [onRequestShow]);
      return <p>Comment thread</p>;
    },
  };
});
vi.mock("./use-floor-rail-thumbnails", () => ({
  useFloorRailThumbnails: () => ({ caches: { pdf: {}, pageText: {} }, thumbnails: {}, handleThumbnailVisible: () => {} }),
}));

function setPhone(phone: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: phone && (query === PHONE_LAYOUT_MEDIA || query.includes("max-device-width: 599px")),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

const onJump = vi.fn();
const onJumpToSearchResult = vi.fn();

function rail({ active = true }: { active?: boolean } = {}) {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: "w", isActive: active }}>
      <ViewerModeProvider value={{ mode: "edit" }}>
        <FloorRail
          walkthroughId="w"
          floors={[{
            id: "f", level_index: 0, name: "Floor", active_asset_id: "a",
            floor_assets: [{
              id: "a", kind: "floor_plan", format: "pdf", storage_path: "plan.pdf",
              original_filename: "plan.pdf", width: 800, height: 400,
            }],
          }]}
          nodes={[]}
          pdfPageCounts={{ f: 2 }}
          activePageKey="f:0"
          searchResults={[]}
          activeSearchResultId={null}
          onSearchResultsChange={vi.fn()}
          onActiveSearchResultChange={vi.fn()}
          onJump={onJump}
          onJumpToSearchResult={onJumpToSearchResult}
        />
      </ViewerModeProvider>
    </ViewerActiveStateProvider>
  );
}

const hub = () => screen.getByTestId("floor-rail-sheet");
const railOpen = () => screen.getByTestId("floor-rail").dataset.open;

const pill = () => screen.getByTestId("phone-dock-hub");

async function openFromDock(name: string) {
  if (hub().hidden || railOpen() !== "true") fireEvent.click(pill());
  // The sheet rises on its next frame.
  await act(async () => {});
  const tab = within(hub()).getByRole("button", { name });
  if (tab.getAttribute("aria-pressed") !== "true") fireEvent.click(tab);
  await act(async () => {});
}

beforeEach(() => {
  seen.commentsMounts = 0;
  seen.requestShow = null;
  onJump.mockClear();
  onJumpToSearchResult.mockClear();
});

afterEach(() => {
  cleanup();
  resetBackLayersForTests();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("on a phone", () => {
  beforeEach(() => setPhone(true));

  it("the dock's pill opens the hub sheet from the bottom, at Standard height, with the panel tabs under the handle", async () => {
    render(rail());
    expect(hub().hidden).toBe(true);
    await openFromDock("Pages");
    expect(railOpen()).toBe("true");
    const sheet = screen.getByRole("dialog", { name: "Pages" });
    expect(sheet).toBe(hub());
    expect(sheet.dataset.detent).toBe("standard");
    // Survey's hub has no title and no cross.
    expect(within(sheet).queryByRole("heading")).toBeNull();
    expect(within(sheet).queryByRole("button", { name: /close/i })).toBeNull();
    const tabs = within(sheet).getByRole("group", { name: "Document panels" });
    // Five named tabs, as Survey's (KAL-1064).
    expect(within(tabs).getAllByRole("button").map((tab) => tab.textContent))
      .toEqual(["Pages", "Search", "Bookmarks", "Layers", "Annotations"]);
    // The rail carries no panel tabs on a phone: the dock's pill is the way in.
    expect(screen.queryByTestId("floor-rail-tabs")).toBeNull();
    expect(within(tabs).getByRole("button", { name: "Pages" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(sheet).getByRole("button", { name: "Page 2" })).toBeTruthy();
    // Nothing slides in from the side: no side panel, no side scrim, the
    // strip keeps Survey's 36px.
    expect(screen.queryByTestId("floor-rail-panel")).toBeNull();
    expect(screen.queryByTestId("floor-rail-scrim")).toBeNull();
    expect(screen.getByTestId("floor-rail").style.width).toBe("36px");
    // It lives on the page's body, over every bar of the viewer.
    expect(sheet.parentElement).toBe(document.body);
  });

  it("switches panels in place from its tab row, and the dock's pill says which is open", async () => {
    render(rail());
    await openFromDock("Pages");
    fireEvent.click(within(hub()).getByRole("button", { name: "Bookmarks" }));
    // The other panels stay mounted, hidden (display: none).
    expect(within(hub()).getByRole("button", { name: "Lobby bookmark" }).parentElement?.className).toContain("flex");
    expect(within(hub()).getByRole("button", { name: "Page 2" }).parentElement?.className).toBe("hidden");
    expect(pill().textContent).toContain("Bookmarks");
    expect(pill().getAttribute("aria-expanded")).toBe("true");
    expect(hub().dataset.phase).not.toBe("closing");
  });

  it("keeps the sheet up after a page or bookmark pick, as Survey's Pages and Bookmarks do", async () => {
    render(rail());
    await openFromDock("Pages");
    fireEvent.click(within(hub()).getByRole("button", { name: "Page 2" }));
    expect(onJump).toHaveBeenCalledWith("f", 1);
    expect(railOpen()).toBe("true");
    fireEvent.click(within(hub()).getByRole("button", { name: "Bookmarks" }));
    fireEvent.click(within(hub()).getByRole("button", { name: "Lobby bookmark" }));
    expect(railOpen()).toBe("true");
  });

  it("closes after a search result pick, as Survey's Search does", async () => {
    render(rail());
    await openFromDock("Search");
    fireEvent.click(within(hub()).getByRole("button", { name: "Match on page 1" }));
    expect(onJumpToSearchResult).toHaveBeenCalled();
    expect(railOpen()).toBe("false");
  });

  it("closes on a tap outside and on Escape, and slides out before it hides", async () => {
    vi.useFakeTimers();
    render(rail());
    await openFromDock("Pages");
    fireEvent.click(screen.getByTestId("floor-rail-sheet-backdrop"));
    await act(async () => {});
    expect(railOpen()).toBe("false");
    expect(hub().dataset.phase).toBe("closing");
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    expect(hub().hidden).toBe(true);

    await openFromDock("Search");
    fireEvent.keyDown(within(hub()).getByRole("button", { name: "Search" }), { key: "Escape" });
    await act(async () => {});
    expect(railOpen()).toBe("false");
  });

  it("closes on the back gesture before the walk is left", async () => {
    render(rail());
    await openFromDock("Pages");
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(railOpen()).toBe("false");
  });

  it("keeps every panel mounted while the sheet is shut, so Comments can still ask to open", async () => {
    render(rail());
    expect(seen.commentsMounts).toBe(1);
    expect(hub().hidden).toBe(true);
    await act(async () => {
      seen.requestShow?.();
    });
    expect(railOpen()).toBe("true");
    expect(within(hub()).getByRole("button", { name: "Annotations" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(hub()).getByRole("tab", { name: "Comments" }).getAttribute("aria-selected")).toBe("true");
    expect(seen.commentsMounts).toBe(1);
  });

  it("keeps Marks and Comments under Annotations, on the one used last", async () => {
    render(rail());
    await openFromDock("Annotations");
    expect(within(hub()).getByRole("tab", { name: "Marks" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(within(hub()).getByRole("tab", { name: "Comments" }));
    await openFromDock("Pages");
    expect(within(hub()).queryByRole("tab", { name: "Comments" })).toBeNull();
    await openFromDock("Annotations");
    expect(within(hub()).getByRole("tab", { name: "Comments" }).getAttribute("aria-selected")).toBe("true");
  });

  it("brings up no keyboard when Search opens: the field focuses only when tapped", async () => {
    render(rail());
    await openFromDock("Search");
    expect(seen.searchAutoFocus).toBe(false);
  });

  it("ignores a request to show Comments from a walk kept open in another tab", async () => {
    const { rerender } = render(rail({ active: false }));
    await act(async () => {
      seen.requestShow?.();
    });
    rerender(rail());
    await act(async () => {});
    expect(railOpen()).toBe("false");
  });

  it("never shows the sheet of a walk kept open in another tab, and shuts it when the walk goes to the back", async () => {
    const { rerender } = render(rail({ active: false }));
    await act(async () => {});
    // A walk in a background tab shows no dock, so nothing can open its sheet.
    expect(screen.queryByTestId("phone-viewer-dock")).toBeNull();
    expect(hub().hidden).toBe(true);
    rerender(rail());
    await openFromDock("Pages");
    expect(railOpen()).toBe("true");
    rerender(rail({ active: false }));
    await act(async () => {});
    expect(railOpen()).toBe("false");
  });
});

describe("on a desk", () => {
  beforeEach(() => setPhone(false));

  it("keeps the side panel beside the strip and draws no sheet", () => {
    render(rail());
    expect(seen.searchAutoFocus).toBe(true);
    fireEvent.click(within(screen.getByTestId("floor-rail-tabs")).getByRole("button", { name: "Pages" }));
    expect(screen.queryByTestId("floor-rail-sheet")).toBeNull();
    expect(screen.getByTestId("floor-rail-panel").className).toContain("flex");
    expect(within(screen.getByTestId("floor-rail-panel")).getByRole("button", { name: "Close Pages" })).toBeTruthy();
    expect(screen.getByTestId("floor-rail").style.width).toBe("368px");
  });
});

it("Survey's rule for which picks leave the phone sheet up", () => {
  expect(phoneKeepsSheetOpen("sheets")).toBe(true);
  expect(phoneKeepsSheetOpen("bookmarks")).toBe(true);
  expect(phoneKeepsSheetOpen("search")).toBe(false);
  expect(phoneKeepsSheetOpen("markups")).toBe(false);
  expect(phoneKeepsSheetOpen("comments")).toBe(false);
});
