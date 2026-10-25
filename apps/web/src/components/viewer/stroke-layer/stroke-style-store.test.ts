import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_STROKE_STYLE_STATE,
  createStrokeStyleStore,
  sanitizeStrokeStyleState,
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
      eraser: { radiusPx: 32, mode: "entire" },
    });
    expect(persist).toHaveBeenCalledTimes(3);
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
      highlighter: { color: "#abc", widthPx: 12, opacity: 0.4, lineStyle: "solid" },
      text: DEFAULT_STROKE_STYLE_STATE.text,
      callout: DEFAULT_STROKE_STYLE_STATE.callout,
      eraser: { radiusPx: 200/3, mode: "partial" },
    });
  });
});
