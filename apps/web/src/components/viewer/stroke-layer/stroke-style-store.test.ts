import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_STROKE_STYLE_STATE,
  ERASER_MAX_RADIUS_PX,
  ERASER_MIN_RADIUS_PX,
  createStrokeStyleStore,
  sanitizeStrokeStyleState,
} from "./stroke-style-store";

describe("sanitizeStrokeStyleState", () => {
  it("returns defaults for non-object input", () => {
    expect(sanitizeStrokeStyleState(null)).toEqual(DEFAULT_STROKE_STYLE_STATE);
    expect(sanitizeStrokeStyleState("junk")).toEqual(
      DEFAULT_STROKE_STYLE_STATE,
    );
  });

  it("keeps valid persisted values and repairs invalid fields per-tool", () => {
    expect(
      sanitizeStrokeStyleState({
        pen: { color: "#ef4444", widthPx: 8 },
        highlighter: { color: "not-a-color", widthPx: -3 },
        eraser: { radiusPx: 9999, mode: "banana" },
      }),
    ).toEqual({
      pen: { color: "#ef4444", widthPx: 8 },
      highlighter: DEFAULT_STROKE_STYLE_STATE.highlighter,
      eraser: { radiusPx: ERASER_MAX_RADIUS_PX, mode: "partial" },
    });
  });

  it("clamps the eraser radius into its bounds", () => {
    expect(
      sanitizeStrokeStyleState({ eraser: { radiusPx: 1, mode: "entire" } })
        .eraser,
    ).toEqual({ radiusPx: ERASER_MIN_RADIUS_PX, mode: "entire" });
  });
});

describe("createStrokeStyleStore", () => {
  it("patches one tool at a time, notifies subscribers, and persists", () => {
    const persisted: unknown[] = [];
    const store = createStrokeStyleStore(DEFAULT_STROKE_STYLE_STATE, (state) =>
      persisted.push(state),
    );
    const listener = vi.fn();
    store.subscribe(listener);

    store.setPenStyle({ color: "#3b82f6" });
    expect(store.getState().pen).toEqual({ color: "#3b82f6", widthPx: 2 });
    expect(store.getState().highlighter).toEqual(
      DEFAULT_STROKE_STYLE_STATE.highlighter,
    );
    expect(listener).toHaveBeenCalledTimes(1);
    expect(persisted).toHaveLength(1);

    store.setEraserSettings({ mode: "entire" });
    expect(store.getState().eraser).toEqual({ radiusPx: 12, mode: "entire" });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("rejects invalid patches by falling back to the tool defaults", () => {
    const store = createStrokeStyleStore();
    store.setHighlighterStyle({ color: "nope", widthPx: 0 });
    expect(store.getState().highlighter).toEqual(
      DEFAULT_STROKE_STYLE_STATE.highlighter,
    );
  });

  it("stops notifying after unsubscribe", () => {
    const store = createStrokeStyleStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    store.setPenStyle({ widthPx: 4 });
    expect(listener).not.toHaveBeenCalled();
  });
});
