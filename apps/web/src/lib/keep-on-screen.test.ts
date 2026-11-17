import { describe, expect, it } from "vitest";
import { tidyCanvasMenu, type CanvasMenuItem } from "@/components/viewer/canvas-context-menu";
import { keepOnScreenFit, placeHangingPopover, placeMenuAtPoint, placeSubmenu } from "./keep-on-screen";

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
