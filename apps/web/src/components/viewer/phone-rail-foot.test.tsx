// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { FloorRail } from "./floor-rail";
import { PhoneMoreMenu, PhoneRailFoot } from "./phone-rail-foot";
import { PhoneWalkFrameProvider } from "./phone-walk-frame";
import { PHONE_RAIL_WIDTH, railMenuPlace } from "./phone-rail-look";
import { setDrawInputSetting } from "./stroke-layer/draw-input-settings";

vi.mock("./floor-rail-sheets-panel", () => ({ SheetsPanel: () => <div>Pages body</div> }));
vi.mock("./floor-rail-search-panel", () => ({ SearchPanel: () => <div>Search body</div> }));
vi.mock("./floor-rail-bookmarks-panel", () => ({ BookmarksPanel: () => <div>Bookmarks body</div> }));
vi.mock("./floor-rail-markups-panel", () => ({ MarkupsPanel: () => <div>Markups body</div> }));
vi.mock("./floor-rail-comments-panel", () => ({ CommentsPanel: () => <div>Comments body</div> }));
vi.mock("./floor-rail-history-panel", () => ({ HistoryPanel: ({ userId }: { userId: string | null }) => <div>History of {userId ?? "nobody"}</div> }));
vi.mock("./floor-rail-layers-panel", () => ({ LayersPanel: () => <div>Layers body</div> }));
vi.mock("@/lib/use-signed-out", () => ({ useSignedOut: () => false }));
vi.mock("./sync-status-rail", () => ({ SyncStatusRailFoot: () => null }));
vi.mock("./use-floor-rail-thumbnails", () => ({
  useFloorRailThumbnails: () => ({
    caches: { pdf: new Map(), pageText: new Map() },
    thumbnails: {},
    handleThumbnailVisible: () => {},
  }),
}));
const sheet = vi.hoisted(() => ({
  entries: [{ key: "f:0", floorId: "f", pageIndex: 0, sheetNumber: 1, title: "Sheet 1" }] as unknown[],
}));
vi.mock("./floor-rail-model", () => ({
  deriveSheetEntries: () => sheet.entries,
}));

function setPhone(phone: boolean, narrowWindow = false) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches:
        (phone && query.includes("max-device-width: 599px")) ||
        ((phone || narrowWindow) && query === "(max-width: 775px)"),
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
  sheet.entries = [{ key: "f:0", floorId: "f", pageIndex: 0, sheetNumber: 1, title: "Sheet 1" }];
  setDrawInputSetting("stylusOnly", false);
  setDrawInputSetting("holdToShape", true);
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  resetBackLayersForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the phone's slim left rail (Survey's mobile rail)", () => {
  it("always shows on a phone: the tool column on Survey's 36px strip and the foot below, no floating toggle", () => {
    setPhone(true);
    render(rail());
    const aside = screen.getByTestId("floor-rail");
    expect(aside.style.width).toBe(`${PHONE_RAIL_WIDTH}px`);
    expect(aside.className).not.toContain("phone:hidden");
    expect(screen.getByTestId("floor-rail-slot").className).toContain("phone:w-9");
    expect(screen.getByTestId("floor-rail-strip").className).toContain("phone:w-9");
    // The panels open from the dock's pill (KAL-948); the rail holds the tools.
    expect(screen.queryByTestId("floor-rail-tabs")).toBeNull();
    expect(screen.getByTestId("phone-tool-rail")).toBeTruthy();
    expect(screen.getByTestId("phone-dock-hub")).toBeTruthy();
    expect(screen.getByTestId("foot")).toBeTruthy();
    expect(screen.queryByTestId("phone-left-rail-toggle")).toBeNull();
  });

  it("opens History in the sheet from the rail's foot, under More, as Survey's", () => {
    setPhone(true);
    render(rail(<PhoneRailFoot walkthroughId="w" title="W" floors={[]} activeFloorId="f" canShare={false} canDraw />));
    const names = within(screen.getByTestId("phone-rail-foot")).getAllByRole("button").map((b) => b.getAttribute("aria-label"));
    expect(names.slice(0, 2)).toEqual(["More document options", "History"]);
    fireEvent.click(screen.getByTestId("phone-rail-history"));
    expect(screen.getByTestId("phone-dock-hub").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByTestId("floor-rail-sheet").getAttribute("aria-label")).toBe("History");
    // Its own sheet: no hub tabs, and the pill still names the hub's last tab.
    expect(screen.queryByTestId("phone-hub-tabs")).toBeNull();
    expect(screen.getByTestId("phone-dock-hub").textContent).toBe("Pages");
    fireEvent.click(screen.getByTestId("phone-dock-hub"));
    expect(screen.getByTestId("floor-rail-sheet").getAttribute("aria-label")).toBe("Pages");
    expect(screen.getByTestId("phone-dock-hub").getAttribute("aria-expanded")).toBe("true");
  });

  // It got nobody, so every line showed your name in place of You and Only me was empty.
  it("tells History whose lines are yours", () => {
    setPhone(true);
    const user = { id: "u1", email: null, displayName: null };
    render(
      <PhoneWalkFrameProvider value={{ onBack: vi.fn(), onRename: vi.fn(), user }}>
        {rail(<PhoneRailFoot walkthroughId="w" title="W" floors={[]} activeFloorId="f" canShare={false} canDraw />)}
      </PhoneWalkFrameProvider>,
    );
    fireEvent.click(screen.getByTestId("phone-rail-history"));
    expect(screen.getByText("History of u1")).toBeTruthy();
  });

  it("keeps Share and More on a phone while the walk has no pages yet, with no panel tabs", () => {
    setPhone(true);
    sheet.entries = [];
    render(rail());
    expect(screen.getByTestId("floor-rail-strip")).toBeTruthy();
    expect(screen.getByTestId("foot")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pages" })).toBeNull();
  });

  it("keeps the foot of the rail on a desk while the walk has no pages, with the panel tabs off", () => {
    setPhone(false);
    sheet.entries = [];
    render(rail());
    expect(screen.getByTestId("floor-rail-strip")).toBeTruthy();
    expect(screen.getByTestId("rail-shortcuts")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Pages" }).disabled).toBe(true);
  });

  it("covers the drawing in a narrow desktop window instead of pushing it to nothing", () => {
    setPhone(false, true);
    render(rail());
    fireEvent.click(screen.getByRole("button", { name: "Pages" }));
    const slot = screen.getByTestId("floor-rail-slot");
    // The slot keeps the strip's width: the drawing column keeps its room.
    expect(slot.className).toContain("w-12");
    expect(slot.className).not.toContain("w-[368px]");
    expect(slot.style.zIndex).toBe("91");
    const aside = screen.getByTestId("floor-rail");
    expect(aside.style.width).toBe("368px");
    expect(aside.className).toContain("shadow-[var(--shadow-float)]");
    expect(screen.getByTestId("floor-rail-panel").hasAttribute("data-viewer-occluder")).toBe(true);
  });

  it("pushes the drawing in a wide desktop window, with no float shadow", () => {
    setPhone(false);
    render(rail());
    fireEvent.click(screen.getByRole("button", { name: "Pages" }));
    expect(screen.getByTestId("floor-rail-slot").className).toContain("w-[368px]");
    expect(screen.getByTestId("floor-rail").className).not.toContain("shadow-[var(--shadow-float)]");
  });

  it("closes its open panel on the back gesture, on a phone", async () => {
    setPhone(true);
    render(rail());
    fireEvent.click(screen.getByTestId("phone-dock-hub"));
    expect(screen.getByTestId("floor-rail").dataset.open).toBe("true");
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(screen.getByTestId("floor-rail").dataset.open).toBe("false");
  });

  it("on a phone pins the foot and gives the tool column the rest, so a phone held sideways keeps Share and More", () => {
    setPhone(true);
    render(rail());
    expect(screen.getByTestId("floor-rail-strip").className).toContain("phone:overflow-hidden");
    const tools = screen.getByTestId("phone-tool-rail");
    expect(tools.className).toContain("min-h-0");
    expect(tools.className).toContain("flex-1");
    expect(tools.contains(screen.getByTestId("foot"))).toBe(false);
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
    render(<PhoneMoreMenu walkthroughId="w" title="Lobby" />);
    const more = screen.getByRole("button", { name: "More document options" });
    fireEvent.click(more);
    const menu = screen.getByRole("menu", { name: "More document options" });
    // Beside the button, its bottom edge lined up with the button's.
    expect(menu.style.bottom).toBe("100px");
    expect(menu.style.left).toContain(`${PHONE_RAIL_WIDTH + 3}px`);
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
    render(<PhoneMoreMenu walkthroughId="w" title="Lobby" />);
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

  it("R2: a press on the bare page only closes it, and never reaches the page", () => {
    setPhone(true);
    const surface = document.createElement("div");
    surface.setAttribute("data-mobile-pdf-surface", "");
    surface.setAttribute("data-interaction-mode", "pen");
    const paper = document.createElement("div");
    surface.appendChild(paper);
    document.body.appendChild(surface);
    const drew = vi.fn();
    paper.addEventListener("pointerdown", drew);
    render(<PhoneMoreMenu walkthroughId="w" title="Lobby" />);
    const more = screen.getByRole("button", { name: "More document options" });
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    act(() => {
      paper.dispatchEvent(new window.PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, isPrimary: true, pointerType: "touch" }));
    });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(drew).not.toHaveBeenCalled();
    surface.remove();
  });

  it("lines a menu's bottom up with its button, never past 8px from the edge", () => {
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 844 });
    const button = document.createElement("button");
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 790, 44, 50));
    expect(railMenuPlace(button, 200)?.bottom).toBe(8);
    expect(railMenuPlace(null, 200)).toBeNull();
  });

  it("grows a long menu down past its button before it scrolls, and keeps it under the top bar and over the foot bar", () => {
    const rail = document.createElement("div");
    rail.dataset.testid = "floor-rail-strip";
    const button = rail.appendChild(document.createElement("button"));
    const dock = document.createElement("div");
    dock.className = "mobile-pdf-dock";
    document.body.append(dock);
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 667 });
    vi.spyOn(rail, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 104, 36, 493));
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 452, 28, 28));
    vi.spyOn(dock, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 597, 375, 70));
    // Fits above the button: bottom edges lined up.
    expect(railMenuPlace(button, 300)).toEqual({ bottom: 667 - 480, maxHeight: 480 - 112 });
    // A little too tall: it grows down by what it lacks.
    expect(railMenuPlace(button, 420)).toEqual({ bottom: 667 - 532, maxHeight: 420 });
    // Too tall for the screen: all the room there is, then it scrolls.
    expect(railMenuPlace(button, 700)).toEqual({ bottom: 667 - 589, maxHeight: 589 - 112 });
    dock.remove();
  });
});
