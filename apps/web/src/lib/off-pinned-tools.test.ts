// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { offPinnedTools } from "./keep-on-screen";

const area = { left: 0, top: 100, right: 1000, bottom: 800 };
const size = { width: 200, height: 40 };
/** As the bar over picked words does: at the area's right end, at one height. */
const at = (top: number) => (box: typeof area) => ({ left: box.right - 8 - size.width, top });

function pins(left: number, top: number, right: number, bottom: number) {
  const dock = document.createElement("div");
  dock.className = "pinned-dock";
  dock.setAttribute("data-pinned-dock", "");
  dock.checkVisibility = () => true;
  dock.getClientRects = () => [{}] as unknown as DOMRectList;
  dock.getBoundingClientRect = () => ({ left, top, right, bottom, x: left, y: top, width: right - left, height: bottom - top }) as DOMRect;
  document.body.append(dock);
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it("leaves the spot alone with no pinned tools, or none in the way", () => {
  expect(offPinnedTools(area, size, at(300))).toEqual({ left: 792, top: 300 });
  pins(950, 600, 990, 700);
  expect(offPinnedTools(area, size, at(300))).toEqual({ left: 792, top: 300 });
});

it("moves beside the pinned tools it would lie over", () => {
  pins(950, 250, 990, 400);
  expect(offPinnedTools(area, size, at(300))).toEqual({ left: 742, top: 300 });
});

it("keeps its spot when there is none beside them", () => {
  pins(950, 250, 990, 400);
  expect(offPinnedTools(area, size, (box) => (box === area ? { left: 792, top: 300 } : null))).toEqual({ left: 792, top: 300 });
});
