import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_STROKE_STYLE_STATE,
  createStrokeStyleStore,
  sanitizeStrokeStyleState,
  styleForTool,
} from "./stroke-style-store";

describe("stroke style store", () => {
  it("updates valid pen/highlighter/eraser settings and persists", () => {
    const persist = vi.fn();
    const store = createStrokeStyleStore(DEFAULT_STROKE_STYLE_STATE, persist);
    store.setPenStyle({ color: "#ef4444", widthPx: 8, opacity: 0.75 });
    store.setHighlighterStyle({ color: "#93c5fd", widthPx: 20, opacity: 0.6 });
    store.setEraserSettings({ radiusPx: 32, mode: "entire" });
    expect(store.getState()).toEqual({
      pen: { color: "#ef4444", widthPx: 8, opacity: 0.75, lineStyle: "solid" },
      highlighter: { color: "#93c5fd", widthPx: 20, opacity: 0.6, lineStyle: "solid" },
      text: DEFAULT_STROKE_STYLE_STATE.text,
      callout: DEFAULT_STROKE_STYLE_STATE.callout,
      shapes: DEFAULT_STROKE_STYLE_STATE.shapes,
      eraser: { radiusPx: 32, mode: "entire" },
    });
    expect(persist).toHaveBeenCalledTimes(3);
  });

  it("keeps each shape tool's own style, apart from the pen's", () => {
    const store = createStrokeStyleStore(DEFAULT_STROKE_STYLE_STATE);
    store.setToolStyle("shape-arrow", { color: "#0000ff", widthPx: 4 });
    store.setToolStyle("pen", { widthPx: 8 });
    const state = store.getState();
    expect(styleForTool(state, "shape-arrow")).toMatchObject({ color: "#0000ff", widthPx: 4 });
    expect(styleForTool(state, "shape-rect")).toEqual(DEFAULT_STROKE_STYLE_STATE.shapes["shape-rect"]);
    expect(styleForTool(state, "pen").widthPx).toBe(8);
    // Survey starts every shape at 2 pt.
    expect(DEFAULT_STROKE_STYLE_STATE.shapes["shape-line"].widthPx * 0.75).toBeCloseTo(2, 2);
  });

  it("sanitizes malformed persisted settings to bounded defaults", () => {
    expect(
      sanitizeStrokeStyleState({
        pen: { color: "red; background:url(x)", widthPx: Infinity },
        highlighter: { color: "#abc", widthPx: -1 },
        eraser: { radiusPx: 999, mode: "unexpected" },
      }),
    ).toEqual({
      pen: DEFAULT_STROKE_STYLE_STATE.pen,
      highlighter: {
        ...DEFAULT_STROKE_STYLE_STATE.highlighter,
        color: "#abc",
      },
      text: DEFAULT_STROKE_STYLE_STATE.text,
      callout: DEFAULT_STROKE_STYLE_STATE.callout,
      shapes: DEFAULT_STROKE_STYLE_STATE.shapes,
      eraser: { radiusPx: 64, mode: "partial" },
    });
  });
});
