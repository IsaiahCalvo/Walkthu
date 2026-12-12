// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { FloorRail } from "./floor-rail";
import { PhoneMoreMenu } from "./phone-rail-foot";
import { PHONE_RAIL_WIDTH, railMenuBottom } from "./phone-rail-look";
import { setDrawInputSetting } from "./stroke-layer/draw-input-settings";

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

function setPhone(phone: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: phone && query.includes("max-device-width: 599px"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

function rail(foot = <div data-testid="foot">Share and More</div>) {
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
      phoneFoot={foot}
    />
  );
}

beforeEach(() => {
  setDrawInputSetting("stylusOnly", false);
  setDrawInputSetting("holdToShape", true);
});

afterEach(() => {
  cleanup();
  resetBackLayersForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the phone's slim left rail (Survey's mobile rail)", () => {
  it("always shows on a phone: panel tabs on a 44px strip and the foot below, no floating toggle", () => {
    setPhone(true);
    render(rail());
    const aside = screen.getByTestId("floor-rail");
    expect(aside.style.width).toBe(`${PHONE_RAIL_WIDTH}px`);
    expect(aside.className).not.toContain("phone:hidden");
    expect(screen.getByTestId("floor-rail-slot").className).toContain("phone:w-11");
    expect(screen.getByTestId("floor-rail-strip").className).toContain("phone:w-11");
    expect(screen.getByRole("button", { name: "Pages" })).toBeTruthy();
    expect(screen.getByTestId("foot")).toBeTruthy();
    expect(screen.queryByTestId("phone-left-rail-toggle")).toBeNull();
  });

  it("keeps the desktop strip and no phone foot above a phone", () => {
    setPhone(false);
    render(rail());
    expect(screen.getByTestId("floor-rail").style.width).toBe("48px");
    expect(screen.queryByTestId("foot")).toBeNull();
  });
});

describe("More at the rail's foot (Survey's phone More)", () => {
  it("holds Annotate with and Hold to shape as menu rows, beside its button", () => {
    setPhone(true);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 700, 44, 44));
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    render(<PhoneMoreMenu />);
    const more = screen.getByRole("button", { name: "More document options" });
    fireEvent.click(more);
    const menu = screen.getByRole("menu", { name: "More document options" });
    // Beside the button, its bottom edge lined up with the button's.
    expect(menu.style.bottom).toBe("100px");
    expect(menu.style.left).toContain(`${PHONE_RAIL_WIDTH + 6}px`);
    expect(menu.dataset.menuMotion).toBe("right");
    const group = within(menu).getByRole("group", { name: "Annotate with" });
    const touch = within(group).getByRole("menuitemradio", { name: "Annotate with Pencil or Touch" });
    const stylus = within(group).getByRole("menuitemradio", { name: "Stylus / Apple Pencil only" });
    expect(touch.getAttribute("aria-checked")).toBe("true");
    expect(stylus.getAttribute("aria-checked")).toBe("false");
    expect(within(menu).getByRole("menuitemcheckbox", { name: "Hold to shape" }).getAttribute("aria-checked")).toBe("true");

    fireEvent.click(stylus);
    fireEvent.click(more);
    expect(screen.getByRole("menuitemradio", { name: "Stylus / Apple Pencil only" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Hold to shape" }));
    fireEvent.click(more);
    expect(screen.getByRole("menuitemcheckbox", { name: "Hold to shape" }).getAttribute("aria-checked")).toBe("false");
  });

  it("closes on Escape with focus back on More, and on the back gesture", async () => {
    setPhone(true);
    render(<PhoneMoreMenu />);
    const more = screen.getByRole("button", { name: "More document options" });
    fireEvent.click(more);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(more);

    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(more.getAttribute("aria-expanded")).toBe("false");
  });

  it("lines a menu's bottom up with its button, never below 8px", () => {
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    const button = document.createElement("button");
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 790, 44, 50));
    expect(railMenuBottom(button)).toBe(8);
    expect(railMenuBottom(null)).toBeNull();
  });
});
