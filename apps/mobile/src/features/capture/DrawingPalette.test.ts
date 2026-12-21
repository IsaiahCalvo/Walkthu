// @vitest-environment jsdom
import { createElement as h, useState, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DrawingPalette, EraserStrip, PaintStrip } from "./DrawingPalette";
import { eraserRadii, makeStroke, markPoint, type EraserRadius } from "./marks";
import { paintFor, paintStroke, samePaint, type PaintTool, type ToolPaint, widthSteps } from "./toolPaint";
import { updatablePlanMark } from "./markSelection";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/theme", () => ({ fonts: {} }));
vi.mock("@/components/SurveyIcon", () => ({ SurveyIcon: () => null }));
vi.mock("./SheetControls", () => ({ LineSample: () => null, RainbowRing: () => null }));
vi.mock("./PlanPopover", () => ({
  measureAnchor: (_ref: unknown, done: (anchor: object) => void) => done({ x: 0, y: 0, width: 10, height: 10 }),
  Popover: ({ anchor, label, onClose, children }: { anchor: object | null; label: string; onClose: () => void; children: ReactNode }) =>
    anchor ? h("section", {}, h("button", { "aria-label": "Close " + label, onClick: onClose }), children) : null,
}));
vi.mock("react-native", () => ({
  Modal: ({ children }: { children: ReactNode }) => h("section", {}, children),
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  ScrollView: ({ children }: { children: ReactNode }) => h("div", {}, children),
  View: ({ children, onLayout }: { children: ReactNode; onLayout?: (event: unknown) => void }) =>
    h("div", { onDoubleClick: () => onLayout?.({ nativeEvent: { layout: { width: 272 } } }) }, children),
  Text: ({ children }: { children: ReactNode }) => h("span", {}, children),
  Pressable: ({ accessibilityLabel, accessibilityState, onPress, children }: { accessibilityLabel: string; accessibilityState?: { selected?: boolean }; onPress: () => void; children: ReactNode }) =>
    h("button", { "aria-label": accessibilityLabel, "aria-pressed": accessibilityState?.selected, onClick: onPress }, children),
}));
afterEach(cleanup);
const openColor = vi.fn();
const openSettings = vi.fn();
function setup(tool: PaintTool) {
  let paint = paintFor(tool, {});
  function Mounted() {
    const [current, set] = useState(paint);
    return h(PaintStrip, { tool, paint: current, openColor, openSettings, change: (next: ToolPaint) => { paint = next; set(next); } });
  }
  render(h(Mounted));
  return () => paintStroke(makeStroke(tool, [markPoint(.1, .1), markPoint(.5, .5)], "Door", 650), paint);
}
function tap(...labels: string[]) {
  for (const name of labels) fireEvent.click(screen.getByRole("button", { name }));
}

it.each(["text", "callout"] as const)("creates %s at the chosen point size and keeps the border independent", tool => {
  const stroke = setup(tool);
  expect(screen.getByText("16 pt")).toBeTruthy();
  tap("Font size", "24 pt", tool === "callout" ? "Border and fill colors" : "Open color picker");
  expect(openColor).toHaveBeenLastCalledWith(tool === "callout" ? "stroke" : "text");
  if (tool === "callout") {
    for (const width of widthSteps(tool)) {
      tap("Line width", width + " pt");
      expect(updatablePlanMark({ id: "label", page_index: 0, floor_id: "f", walkthrough_id: "w", version: 1,
        deleted_at: null, stroke: stroke() })).toBe(true);
    }
  }
  expect(stroke().text?.fontSizePx).toBe(32);
});

it("follows Survey's strip: a shape's one swatch, width and line style, and no opacity", () => {
  const stroke = setup("rectangle");
  expect(screen.queryByRole("button", { name: "Stroke opacity" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Blue" })).toBeNull();
  tap("Line style", "Dashed", "Line width", "3 pt", "More rectangle settings");
  expect(openSettings).toHaveBeenCalledOnce();
  expect(stroke()).toMatchObject({ widthPx: 4, lineStyle: "dashed" });
  tap("Border and fill colors");
  expect(openColor).toHaveBeenLastCalledWith("stroke");
});

it("gives a one-colour tool Survey's three quick colours and a custom disc", () => {
  const stroke = setup("pen");
  expect(screen.queryByRole("button", { name: "Line style" })).toBeNull();
  tap("Blue");
  expect(screen.getByRole("button", { name: "Blue", pressed: true })).toBeTruthy();
  expect(stroke().color).toBe("#0000ff");
  tap("Open color picker");
  expect(openColor).toHaveBeenLastCalledWith("stroke");
  cleanup();
  setup("highlighter");
  expect(screen.getByRole("button", { name: "Yellow", pressed: true })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Red" })).toBeNull();
});

it("keeps an arrow's heads when its paint draws a new arrow", () => {
  const stroke = setup("arrow");
  tap("Line style", "Dotted");
  expect(stroke()).toMatchObject({ lineStyle: "dotted", shape: { kind: "arrow", arrowheadStyle: "vShape" } });
  const both = paintStroke(makeStroke("arrow", [markPoint(.1, .1), markPoint(.5, .5)]), { ...paintFor("arrow", {}), head: "solidTriangle", startHead: "solidTriangle" });
  expect(both.shape).toMatchObject({ arrowheadStyle: "solidTriangle", startArrowheadStyle: "solidTriangle" });
});

it("keeps its pins when a group's tool is armed (KAL-962: a pinned bar never swaps to the group)", () => {
  const choosePin = vi.fn();
  const palette = {
    raised: false, pins: [{ tool: "pen" as const, paint: paintFor("pen", {}) }],
    paints: {}, eraserRadius: 12 as const, manage: vi.fn(), choosePin,
  };
  const ui = render(h(DrawingPalette, palette));
  tap("Use pinned pen 3 pt");
  expect(choosePin).toHaveBeenCalledExactlyOnceWith(palette.pins[0]);
  for (const tool of ["rectangle", "arrow", "text", "eraser"] as const) {
    ui.rerender(h(DrawingPalette, { ...palette, tool }));
    expect(screen.getByRole("button", { name: "Use pinned pen 3 pt" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: tool })).toBeNull();
  }
  ui.rerender(h(DrawingPalette, { ...palette, tool: "pen" }));
  expect(screen.getByRole("button", { name: "Use pinned pen 3 pt", pressed: true })).toBeTruthy();
});

it("matches a specific eraser radius among pinned erasers", () => {
  const choosePin = vi.fn();
  render(h(DrawingPalette, {
    tool: "eraser", raised: false, paints: {}, eraserRadius: 24,
    pins: [{ tool: "eraser", radius: 6 }, { tool: "eraser", radius: 24 }],
    manage: vi.fn(), choosePin,
  }));
  expect(screen.getByRole("button", { name: "Use pinned eraser 48 pt", pressed: true })).toBeTruthy();
  tap("Use pinned eraser 12 pt");
  expect(choosePin).toHaveBeenCalledExactlyOnceWith({ tool: "eraser", radius: 6 });
});

it("matches equivalent saved styles after JSON reload while comparing fill and opacity", () => {
  const paint = paintFor("rectangle", {});
  const reloaded = JSON.parse(JSON.stringify({ widthPx: paint.widthPx, lineStyle: "solid", color: paint.color.toUpperCase(), fillOpacity: 1 }));
  expect(samePaint(reloaded, paint)).toBe(true);
  expect(samePaint(reloaded, { ...paint, opacity: .7 })).toBe(false);
  expect(samePaint(reloaded, { ...paint, fillColor: "#3388ff", fillOpacity: 0.4 })).toBe(false);
});

it("distinguishes two same-width pins with different opacity", () => {
  const choosePin = vi.fn();
  render(h(DrawingPalette, {
    raised: false, paints: {}, eraserRadius: 12,
    pins: [.25, .75].map(opacity => ({ tool: "pen" as const, paint: { color: "#3388ff", widthPx: 4, opacity } })),
    manage: vi.fn(), choosePin,
  }));
  expect(screen.getByText("3 · 25%")).toBeTruthy();
  tap("Use pinned pen 3 pt, #3388ff, 75% opacity, preset 2");
  expect(choosePin.mock.calls[0]![0].paint.opacity).toBe(.75);
});

it("keeps the eraser strip, tray and hit radius in step before and after choosing a size", () => {
  function Mounted() {
    const [radius, set] = useState<EraserRadius>(10);
    return h(EraserStrip, { radius, change: set });
  }
  render(h(Mounted));
  const check = (diameter: number) => {
    expect(screen.getByRole("button", { name: "Eraser size" }).textContent).toBe(String(diameter));
  };
  check(20);
  for (const radius of eraserRadii) {
    tap("Eraser size", "Eraser diameter " + radius * 2 + " points");
    check(radius * 2);
    expect(screen.queryByRole("button", { name: "Close Eraser size" })).toBeNull();
  }
  tap("Eraser size", "Close Eraser size");
  check(100);
});

it("does not replace controls when a menu opens", () => {
  setup("ellipse");
  const width = screen.getByRole("button", { name: "Line width" });
  tap("Line style");
  expect(screen.getByRole("button", { name: "Line width" })).toBe(width);
  tap("Close Line style");
  expect(screen.queryByRole("button", { name: "Close Line style" })).toBeNull();
});

it("pages through pinned tools that do not fit", () => {
  const props = { raised: false, paints: {}, eraserRadius: 10 as const, manage: vi.fn(), choosePin: vi.fn() };
  const ui = render(h(DrawingPalette, { ...props, pins: eraserRadii.map(radius => ({ tool: "eraser" as const, radius })) }));
  fireEvent.doubleClick(ui.container.firstElementChild!);
  expect(screen.getByRole("button", { name: "More pinned tools" })).toBeTruthy();
  ui.rerender(h(DrawingPalette, props));
  expect(screen.queryByRole("button", { name: "More pinned tools" })).toBeNull();
  expect(screen.getByRole("button", { name: "Pinned tools" })).toBeTruthy();
});
