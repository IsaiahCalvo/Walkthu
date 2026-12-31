// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { bindSelectionToolbar, clearPosition, keepGrabberRoom, placeClearOfPicked, placeSelectionMenu } from "./clear-menu-placement";

const canvas = { left: 100, top: 80, right: 700, bottom: 480 };
const size = { width: 160, height: 36 };

describe("selection menu placement", () => {
  it("moves beside a tall selection when both ends reach the canvas edges", () => {
    const mark = { left: 230, top: 80, right: 470, bottom: 480 };
    const placed = clearPosition(canvas, size, { left: 280, top: 90 }, [mark]);
    expect(placed).toEqual({ left: 474, top: 90, height: 36 });
  });

  it("keeps the requested position when it clears the knee and tip", () => {
    const mark = { left: 200, top: 150, right: 450, bottom: 320 };
    const below = { left: 245, top: 338 };
    expect(clearPosition(canvas, size, below, [mark])).toEqual({ ...below, height: 36 });
  });

  it("scrolls a tall panel in the gap between the mark and the toolbar", () => {
    const mark = { left: 100, top: 80, right: 700, bottom: 240 };
    const bar = { left: 100, top: 340, right: 700, bottom: 480 };
    const desired = { left: 180, top: 175 };
    const card = { width: 196, height: 184 };
    expect(clearPosition(canvas, card, desired, [bar, mark])).toBeNull();
    expect(clearPosition(canvas, card, desired, [bar, mark], true)).toEqual({
      left: 180, top: 244, height: 92,
    });
  });

  it("does not put a control over a mark that fills the available space", () => {
    expect(clearPosition(canvas, size, { left: 380, top: 120 }, [canvas], true)).toBeNull();
  });

  it("on a phone scrolls a tall menu inside the plan instead of over the top bar", () => {
    // iPhone 393 x 852: plan 93-564 under the top bar, a stroke at 325-345,
    // the docked pick bar at 506-554; the menu is 333px tall.
    Object.defineProperty(window, "innerWidth", { value: 393, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 852, configurable: true });
    const frame = document.createElement("div");
    const plan = { left: 36, top: 93, right: 393, bottom: 564 };
    const mark = { left: 140, top: 321, right: 310, bottom: 349 };
    const bar = { left: 93, top: 506, right: 336, bottom: 554 };
    const menu = { width: 220, height: 333 };
    const desired = { left: 289, top: 556 };
    const over = placeSelectionMenu(frame, menu, desired, { scrollable: true, bounds: plan, protectedBox: mark, extra: [bar] });
    // Whole, on the mark, and never over the bars at the top.
    expect(over).toMatchObject({ height: 333 });
    expect(over!.top).toBeGreaterThanOrEqual(plan.top);
    const kept = placeSelectionMenu(frame, menu, desired,
      { scrollable: true, stayInBounds: true, bounds: plan, protectedBox: mark, extra: [bar] });
    expect(kept!.top).toBeGreaterThanOrEqual(plan.top);
    expect(kept!.top + kept!.height).toBeLessThanOrEqual(mark.top);
    expect(kept!.height).toBeGreaterThan(200);
  });

  it("on a phone lies whole over a big mark that leaves only a strip a few rows tall", () => {
    Object.defineProperty(window, "innerWidth", { value: 393, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 852, configurable: true });
    const plan = { left: 36, top: 93, right: 393, bottom: 564 };
    const mark = { left: 60, top: 180, right: 380, bottom: 480 };
    const place = placeSelectionMenu(document.createElement("div"), { width: 220, height: 333 }, { left: 289, top: 556 },
      { scrollable: true, stayInBounds: true, bounds: plan, protectedBox: mark });
    expect(place!.height).toBe(333);
    expect(place!.top).toBeGreaterThanOrEqual(plan.top);
  });

  it("hangs a card from the strip beside the picked mark, never over it (Survey)", () => {
    Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
    const boxed = (box: { left: number; top: number; right: number; bottom: number }) => {
      const el = document.body.appendChild(document.createElement("div"));
      el.getBoundingClientRect = () => ({ ...box, width: box.right - box.left, height: box.bottom - box.top, x: box.left, y: box.top, toJSON: () => box });
      return el;
    };
    const swatch = boxed({ left: 567, top: 84, right: 589, bottom: 106 });
    const mark = { left: 556, top: 330, right: 764, bottom: 440 };
    const card = { width: 209, height: 350 };
    const under = { left: 473, top: 116 };
    expect(placeClearOfPicked(swatch, card, under)).toBeNull();

    const bar = boxed({ left: 500, top: 280, right: 800, bottom: 316 });
    bar.setAttribute("data-selection-quick-bar", "");
    bindSelectionToolbar(bar, boxed(mark));
    const placed = placeClearOfPicked(swatch, card, under)!;
    const covers = placed.left < mark.right && placed.left + card.width > mark.left && placed.top < mark.bottom && placed.top + card.height > mark.top;
    expect(covers).toBe(false);
    expect(placed.left + card.width).toBeLessThanOrEqual(mark.left);
    document.body.replaceChildren();
  });
});

it("keeps the resize grabbers' room while Control takes them away, and gives it up when a pick has none", () => {
  const room = { left: 0, top: 0, right: 0, bottom: 0 };
  const frame = { left: 100, top: 100, right: 200, bottom: 160 };
  const withGrabbers = { left: 91, top: 91, right: 209, bottom: 169 };
  expect(keepGrabberRoom(withGrabbers, frame, room, false)).toEqual(withGrabbers);
  expect(keepGrabberRoom(frame, null, room, true)).toEqual(withGrabbers);
  const zoomed = { left: 50, top: 80, right: 250, bottom: 200 };
  expect(keepGrabberRoom(zoomed, null, room, true)).toEqual({ left: 41, top: 71, right: 259, bottom: 209 });
  expect(keepGrabberRoom(frame, null, room, false)).toEqual(frame);
  expect(keepGrabberRoom(frame, null, room, true)).toEqual(frame);
});
