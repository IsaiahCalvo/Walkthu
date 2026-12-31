// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { tidyCanvasMenu, type CanvasMenuItem } from "@/components/viewer/canvas-context-menu";
import { besideRightPanel, besideSidePanels, keepOnScreenFit, leastOverDockedPanel, occlusionInsets, placeHangingPopover, placeMenuAtPoint, placeSubmenu } from "./keep-on-screen";

const viewport = { width: 1280, height: 600 };
const noop = () => undefined;

describe("keepOnScreenFit", () => {
  it("leaves a menu that fits alone", () => {
    expect(
      keepOnScreenFit({ rect: { left: 100, top: 100, width: 200, height: 200 }, viewportWidth: 1280, viewportHeight: 600 }),
    ).toEqual({ dx: 0, dy: 0, maxHeight: null, maxWidth: null });
  });

  it("slides a menu back from the bottom right corner", () => {
    const fit = keepOnScreenFit({ rect: { left: 1200, top: 500, width: 200, height: 300 }, viewportWidth: 1280, viewportHeight: 600 });
    expect(fit.dx).toBe(1280 - 8 - 200 - 1200);
    expect(fit.dy).toBe(600 - 8 - 300 - 500);
  });

  it("caps a menu taller than the window so it scrolls", () => {
    const fit = keepOnScreenFit({ rect: { left: 10, top: 40, width: 200, height: 900 }, viewportWidth: 1280, viewportHeight: 600 });
    expect(fit.maxHeight).toBe(584);
    expect(fit.dy).toBe(8 - 40);
  });
});

describe("placeMenuAtPoint", () => {
  it("opens down and right of the pointer when there is room", () => {
    expect(placeMenuAtPoint({ x: 100, y: 100, width: 200, height: 300, viewport })).toEqual({ left: 100, top: 100, maxHeight: 584 });
  });

  it("flips left and up near the bottom right corner", () => {
    expect(placeMenuAtPoint({ x: 1200, y: 560, width: 200, height: 170, viewport })).toEqual({ left: 1000, top: 390, maxHeight: 584 });
  });

  it("slides up from the pointer when it fits neither above nor below", () => {
    expect(placeMenuAtPoint({ x: 100, y: 300, width: 200, height: 400, viewport })).toEqual({ left: 100, top: 192, maxHeight: 584 });
  });

  it("pins a menu taller than the window to the top edge", () => {
    expect(placeMenuAtPoint({ x: 100, y: 300, width: 200, height: 900, viewport })).toEqual({ left: 100, top: 8, maxHeight: 584 });
  });
});

describe("placeSubmenu", () => {
  it("opens to the right of the menu when it fits", () => {
    expect(placeSubmenu({ row: { left: 100, top: 200, right: 300 }, width: 200, height: 100, viewport }).left).toBe(302);
  });

  it("flips to the left near the right edge", () => {
    expect(placeSubmenu({ row: { left: 950, top: 200, right: 1150 }, width: 200, height: 100, viewport }).left).toBe(748);
  });

  it("slides up so its last row stays on screen", () => {
    expect(placeSubmenu({ row: { left: 100, top: 560, right: 300 }, width: 200, height: 100, viewport }).top).toBe(492);
  });
});

describe("placeHangingPopover", () => {
  const bounds = { left: 48, top: 113, right: 1232, bottom: 540 };

  it("keeps the side it asks for when that fits", () => {
    const place = placeHangingPopover({ barRect: { left: 500, top: 150, bottom: 186, width: 200 }, width: 196, height: 230, preferred: "below", bounds });
    expect(place.side).toBe("below");
    expect(place.maxHeight).toBeNull();
  });

  it("never reaches above the viewer's top bars", () => {
    const place = placeHangingPopover({ barRect: { left: 500, top: 321, bottom: 357, width: 236 }, width: 196, height: 235, preferred: "below", bounds });
    expect(place.side).toBe("above");
    expect(place.top).toBeGreaterThanOrEqual(bounds.top + 8);
    expect(place.maxHeight).toBe(321 - 6 - (113 + 8));
  });
});

describe("tidyCanvasMenu", () => {
  it("drops empty submenus, unwraps one-row submenus and trims separators", () => {
    const items: CanvasMenuItem[] = [
      "separator",
      { label: "Paste", onSelect: noop },
      "separator",
      "separator",
      { label: "Empty", submenu: [] },
      { label: "Only", submenu: [{ label: "Rotate right", onSelect: noop }] },
      "separator",
    ];
    const out = tidyCanvasMenu(items);
    expect(out.map((item) => (item === "separator" ? "-" : item.label))).toEqual(["Paste", "-", "Rotate right"]);
  });

  it("greys out a submenu row when nothing inside can run", () => {
    const [arrange] = tidyCanvasMenu([
      {
        label: "Arrange",
        submenu: [
          { label: "Bring to front", disabled: true, onSelect: noop },
          { label: "Send to back", disabled: true, onSelect: noop },
        ],
      },
    ]);
    expect(arrange !== "separator" && arrange.disabled).toBe(true);
  });
});

describe("occlusionInsets (the phone's chrome laid over the page)", () => {
  const area = { left: 0, top: 0, right: 390, bottom: 844 };

  it("a bar across the foot covers the bottom, a rail down the side covers that side", () => {
    expect(occlusionInsets(area, [{ left: 40, top: 780, right: 350, bottom: 844 }])).toEqual({ left: 0, top: 0, right: 0, bottom: 64 });
    expect(occlusionInsets(area, [{ left: 0, top: 48, right: 36, bottom: 800 }])).toEqual({ left: 36, top: 0, right: 0, bottom: 0 });
    expect(occlusionInsets(area, [{ left: 0, top: 0, right: 390, bottom: 48 }])).toEqual({ left: 0, top: 48, right: 0, bottom: 0 });
  });

  it("ignores what lies outside the page area and always leaves 80px", () => {
    expect(occlusionInsets(area, [{ left: 0, top: 900, right: 390, bottom: 960 }])).toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
    // A sheet edge to edge across is a sheet even when taller than wide.
    expect(occlusionInsets(area, [{ left: 0, top: 400, right: 390, bottom: 844 }])).toEqual({ left: 0, top: 0, right: 0, bottom: 444 });
    expect(occlusionInsets(area, [{ left: 0, top: 20, right: 390, bottom: 844 }]).bottom).toBe(0);
  });
});

describe("besideSidePanels", () => {
  const area = { left: 40, top: 80, right: 1400, bottom: 900 };
  const panel = (left: number, right: number, shown = true) => {
    const node = document.createElement("div");
    node.className = "properties-panel";
    const rect = { left, right, top: 100, bottom: 880, width: right - left, height: 780 } as DOMRect;
    node.getBoundingClientRect = () => rect;
    node.getClientRects = () => (shown ? [rect] : []) as unknown as DOMRectList;
    document.body.append(node);
    return node;
  };

  it("ends the room for the bar where the properties panel starts", () => {
    const node = panel(1120, 1400);
    expect(besideSidePanels(area, 300)).toEqual({ ...area, right: 1120 });
    node.remove();
  });

  it("keeps the whole area with no panel, a hidden one, or no room beside it", () => {
    expect(besideSidePanels(area, 300)).toEqual(area);
    const hidden = panel(1120, 1400, false);
    expect(besideSidePanels(area, 300)).toEqual(area);
    hidden.remove();
    const wide = panel(200, 1400);
    expect(besideSidePanels(area, 300)).toEqual(area);
    wide.remove();
  });

  it("keeps off a panel that lies over the page in a narrow window", () => {
    const node = document.createElement("aside");
    node.setAttribute("data-viewer-occluder", "");
    const rect = { left: 300, top: 0, right: 672, bottom: 900, width: 372, height: 900 } as DOMRect;
    node.getClientRects = () => [rect] as unknown as DOMRectList;
    node.getBoundingClientRect = () => rect;
    document.body.append(node);
    const narrow = { left: 48, top: 0, right: 672, bottom: 900 };
    expect(besideRightPanel(narrow)).toBe(300);
    expect(besideSidePanels(narrow, 200)).toEqual({ ...narrow, right: 300 });
    node.remove();
  });

  it("passes over a panel left open in a tab behind", () => {
    const layer = document.createElement("div");
    layer.setAttribute("data-tab-behind", "");
    const panel = document.createElement("div");
    panel.setAttribute("data-viewer-occluder", "side");
    const rect = { left: 1120, top: 0, right: 1440, bottom: 900, width: 320, height: 900 } as DOMRect;
    panel.getClientRects = () => [rect] as unknown as DOMRectList;
    panel.getBoundingClientRect = () => rect;
    layer.append(panel);
    document.body.append(layer);
    const area = { left: 0, top: 0, right: 1440, bottom: 900 };
    expect(besideSidePanels(area, 300)).toEqual(area);
    layer.removeAttribute("data-tab-behind");
    expect(besideSidePanels(area, 300)).toEqual({ ...area, right: 1120 });
    layer.remove();
  });
});

describe("leastOverDockedPanel", () => {
  const area = { left: 368, top: 69, right: 872, bottom: 760 };

  it("lies over the panel by no more than it is short", () => {
    expect(leastOverDockedPanel(area, 547, 920)).toEqual({ ...area, left: 325 });
    expect(leastOverDockedPanel({ ...area, left: 48, right: 552 }, 547, 920)).toEqual({ ...area, left: 48, right: 595 });
  });

  it("leaves the area alone with room enough, or with only the rails beside it", () => {
    expect(leastOverDockedPanel(area, 500, 920)).toEqual(area);
    const rails = { ...area, left: 48, right: 542 };
    expect(leastOverDockedPanel(rails, 547, 590)).toEqual(rails);
  });
});
