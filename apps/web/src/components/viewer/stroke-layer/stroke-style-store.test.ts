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
      textMarks: DEFAULT_STROKE_STYLE_STATE.textMarks,
      text: DEFAULT_STROKE_STYLE_STATE.text,
      callout: DEFAULT_STROKE_STYLE_STATE.callout,
      shapes: DEFAULT_STROKE_STYLE_STATE.shapes,
      eraser: { radiusPx: 32, mode: "entire" },
    });
    expect(persist).toHaveBeenCalledTimes(3);
  });

  it("starts each mark on words in Survey's paint and remembers its own", () => {
    // Settings saved when a line held only a colour, red until picked.
    const saved = sanitizeStrokeStyleState({
      highlighter: { color: "#fde047", widthPx: 12, opacity: 0.4, textMarkupKind: "underline" },
      textLineColors: { underline: "#ff0000", strikeout: "#00ff00" },
    });
    const store = createStrokeStyleStore(saved);
    const mark = () => styleForTool(store.getState(), "text-highlight");
    expect(mark()).toMatchObject({ textMarkupKind: "underline", color: "#ef3029", opacity: 1 });

    store.setToolStyle("text-highlight", { color: "#3b82f6" });
    store.setToolStyle("text-highlight", { textMarkupKind: "squiggly" });
    expect(mark().color).toBe("#15803d");
    store.setToolStyle("text-highlight", { textMarkupKind: "underline" });
    expect(mark().color).toBe("#3b82f6");

    // Highlight and the Highlighter tool each keep their own yellow throughout.
    expect(styleForTool(store.getState(), "highlighter")).toMatchObject({ color: "#fde047", opacity: 0.4 });
    store.setToolStyle("text-highlight", { textMarkupKind: undefined });
    expect(mark()).toMatchObject({ color: "#f5c229", opacity: 0.4 });
    store.setToolStyle("text-highlight", { color: "#86efac" });
    expect(mark().color).toBe("#86efac");
    expect(styleForTool(store.getState(), "highlighter").color).toBe("#fde047");

    const reopened = sanitizeStrokeStyleState(JSON.parse(JSON.stringify(store.getState())));
    expect(Object.fromEntries(Object.entries(reopened.textMarks).map(([kind, { color }]) => [kind, color]))).toEqual({
      highlight: "#86efac", underline: "#3b82f6", strikeout: "#00ff00", squiggly: "#15803d",
    });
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
      textMarks: DEFAULT_STROKE_STYLE_STATE.textMarks,
      text: DEFAULT_STROKE_STYLE_STATE.text,
      callout: DEFAULT_STROKE_STYLE_STATE.callout,
      shapes: DEFAULT_STROKE_STYLE_STATE.shapes,
      eraser: { radiusPx: 50, mode: "partial" },
    });
  });
});
