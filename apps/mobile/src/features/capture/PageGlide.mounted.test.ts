// @vitest-environment jsdom
import { createElement as h, type ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(createRequire(import.meta.url).resolve("react-dom/package.json"))("react");
});
const rn = vi.hoisted(() => ({
  reduced: false,
  runs: [] as Array<{ duration: number; done?: () => void }>,
  layout: undefined as undefined | ((event: { nativeEvent: { layout: { height: number } } }) => void),
}));
vi.mock("react-native", () => {
  class Value {
    value: number;
    constructor(value: number) { this.value = value; }
    setValue(value: number) { this.value = value; }
    interpolate({ outputRange }: { outputRange: number[] }) { return { range: outputRange }; }
  }
  return {
    Animated: {
      Value,
      View: ({ children, pointerEvents, style }: { children?: ReactNode; pointerEvents?: string; style?: unknown[] }) => {
        const shift = (style?.[1] as { transform?: Array<{ translateY: { range: number[] } }> })?.transform?.[0]?.translateY.range;
        return h("div", { "data-layer": pointerEvents === "none" ? "leaving" : "current", "data-shift": shift?.join(",") }, children);
      },
      timing: (_value: unknown, config: { duration: number }) => {
        const run: { duration: number; done?: () => void } = { duration: config.duration };
        rn.runs.push(run);
        return { start: (done: () => void) => { run.done = done; }, stop() {} };
      },
    },
    Easing: { bezier: () => ({}) },
    StyleSheet: { absoluteFill: {}, create: (styles: object) => styles },
    View: ({ children, onLayout }: { children?: ReactNode; onLayout?: typeof rn.layout }) => {
      rn.layout = onLayout;
      return h("div", {}, children);
    },
  };
});
vi.mock("@/lib/motion", () => ({ useReduceMotion: () => rn.reduced }));

import { PageGlide } from "./PageGlide";
import { PAGE_GLIDE_MS, carryOnGlide, cubicBezier, freshGlide, pageGlideDirection, pageGlideEase } from "./pageGlideMath";

function Page({ name, zoomControls }: { name: string; zoomControls?: object }) {
  return h("p", { "data-zoom": zoomControls ? "yes" : "no" }, name);
}
const controls = {};
function show(page: number, floor = "f1") {
  return h(PageGlide, { swapKey: floor + ":" + page, order: page, group: floor, leavingProps: { zoomControls: undefined },
    children: h(Page, { name: `Page ${page + 1}`, zoomControls: controls }) });
}
const layers = () => Array.from(document.querySelectorAll("[data-layer]")).map(layer =>
  `${layer.getAttribute("data-layer")}:${layer.textContent}:${layer.getAttribute("data-shift") ?? ""}`);

beforeEach(() => { rn.reduced = false; rn.runs.length = 0; });
afterEach(cleanup);

it("glides one screen over Survey's 250ms: the next page up from below, the page you leave up and out", () => {
  expect(PAGE_GLIDE_MS).toBe(250);
  const view = render(show(0));
  act(() => rn.layout?.({ nativeEvent: { layout: { height: 600 } } }));
  view.rerender(show(1));
  expect(layers()).toEqual(["leaving:Page 1:0,-600", "current:Page 2:600,0"]);
  expect(rn.runs.at(-1)?.duration).toBe(250);
  // The page leaving lets go of the zoom controls; the new page holds them.
  expect(screen.getByText("Page 1").getAttribute("data-zoom")).toBe("no");
  expect(screen.getByText("Page 2").getAttribute("data-zoom")).toBe("yes");
  act(() => rn.runs.at(-1)?.done?.());
  expect(layers()).toEqual(["current:Page 2:"]);
});

it("glides the other way to an earlier page, one screen however far the jump", () => {
  const view = render(show(9));
  act(() => rn.layout?.({ nativeEvent: { layout: { height: 500 } } }));
  view.rerender(show(0));
  expect(layers()).toEqual(["leaving:Page 10:0,500", "current:Page 1:-500,0"]);
});

it("lands at once under Reduce motion, and fades a floor switch instead of gliding", () => {
  rn.reduced = true;
  const view = render(show(0));
  act(() => rn.layout?.({ nativeEvent: { layout: { height: 600 } } }));
  view.rerender(show(1));
  expect(layers()).toEqual(["current:Page 2:"]);
  rn.reduced = false;
  view.rerender(show(0, "f2"));
  expect(layers()).toEqual(["current:Page 1:"]);
  expect(rn.runs.at(-1)?.duration).toBe(220);
});

it("knows which way a move goes", () => {
  expect([pageGlideDirection(2, 5), pageGlideDirection(5, 2), pageGlideDirection(3, 3), pageGlideDirection(NaN, 1)]).toEqual([1, -1, 0, 0]);
});

// Review: a second page move mid-glide reset the glide to its start (a jump).
it("carries a second move on from where the pages are, as Survey's scroll does", () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(10_000);
  const view = render(show(0));
  act(() => rn.layout?.({ nativeEvent: { layout: { height: 600 } } }));
  view.rerender(show(1));
  now.mockReturnValue(10_000 + PAGE_GLIDE_MS / 2);
  view.rerender(show(2));
  const e = pageGlideEase(0.5);
  const at = 600 * (1 - e);
  // Page 1 is still a sliver at the top, page 2 below it; both keep their
  // places and page 3 comes in right under page 2.
  expect(layers()).toEqual([
    `leaving:Page 1:${-600 * e},${-600 * e - at - 600}`,
    `leaving:Page 2:${at},${-600}`,
    `current:Page 3:${at + 600},0`,
  ]);
  expect(rn.runs.at(-1)?.duration).toBe(250);
  act(() => rn.runs.at(-1)?.done?.());
  expect(layers()).toEqual(["current:Page 3:"]);
});

it("eases out on the suite's curve and keeps the moving pages side by side", () => {
  expect(pageGlideEase(0)).toBe(0);
  expect(pageGlideEase(1)).toBe(1);
  expect(pageGlideEase(0.5)).toBeGreaterThan(0.8);
  expect(cubicBezier(0, 0, 1, 1)(0.3)).toBeCloseTo(0.3, 5);
  expect(freshGlide("a", 1, 600)).toEqual({ leaving: [{ key: "a", from: 0, to: -600 }], incomingFrom: 600 });
  // Turned back at 75%: page b goes back down, page a comes back from where it is.
  expect(carryOnGlide(freshGlide("a", 1, 600), "b", 0.75, "a", -1, 600))
    .toEqual({ leaving: [{ key: "b", from: 150, to: 600 }], incomingFrom: -450 });
  // A move after the glide has landed starts fresh; a page out of view all the way is dropped.
  expect(carryOnGlide(freshGlide("a", 1, 600), "b", 1, "c", 1, 600))
    .toEqual({ leaving: [{ key: "b", from: 0, to: -600 }], incomingFrom: 600 });
});
