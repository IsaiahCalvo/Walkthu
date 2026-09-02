import { describe, expect, it, vi } from "vitest";
import {
  captureFavoriteToolPreset,
  chooseFavoriteDockPlacement,
  createFavoriteToolsStore,
  favoriteToolPresetMatches,
  sanitizeFavoriteToolsState,
} from "./favorite-tools-store";
import { DEFAULT_STROKE_STYLE_STATE } from "./stroke-layer/stroke-style-store";

describe("favorite tools store", () => {
  it("keeps saved settings for separate presets of the same tool", () => {
    const persist = vi.fn();
    const store = createFavoriteToolsStore(
      { visible: true, placement: "right", favorites: [] },
      persist,
    );
    const blackPen = captureFavoriteToolPreset(
      "pen",
      DEFAULT_STROKE_STYLE_STATE,
      null,
      "black-pen",
    );
    const redPen = captureFavoriteToolPreset(
      "pen",
      {
        ...DEFAULT_STROKE_STYLE_STATE,
        pen: { color: "#ef4444", widthPx: 8, opacity: 0.7, lineStyle: "solid" },
      },
      null,
      "red-pen",
    );

    store.addFavorite(blackPen);
    store.addFavorite(redPen);
    store.addFavorite({ ...redPen, id: "red-pen-copy" });

    expect(store.getState().favorites).toEqual([blackPen, redPen]);
    expect(persist).toHaveBeenCalledTimes(3);
    expect(favoriteToolPresetMatches(blackPen, redPen)).toBe(false);
  });

  it("sanitizes stored dock state and tool settings", () => {
    expect(
      sanitizeFavoriteToolsState({
        visible: false,
        placement: "bottom",
        favorites: [
          {
            id: "wide-pen",
            tool: "pen",
            strokeStyle: { color: "bad", widthPx: 999, opacity: 0 },
          },
          { id: "bad-tool", tool: "laser" },
        ],
      }),
    ).toEqual({
      visible: false,
      placement: "bottom",
      floatingPosition: { xPct: 0.82, yPct: 0.58 },
      favorites: [
        {
          id: "wide-pen",
          tool: "pen",
          label: "Pen",
          strokeStyle: DEFAULT_STROKE_STYLE_STATE.pen,
        },
      ],
    });
  });

  it("snaps a drag to the bottom first, then the nearest side", () => {
    expect(chooseFavoriteDockPlacement(50, 750, 1000, 1000)).toBe("bottom");
    expect(chooseFavoriteDockPlacement(100, 200, 1000, 1000)).toBe("left");
    expect(chooseFavoriteDockPlacement(900, 200, 1000, 1000)).toBe("right");
    expect(chooseFavoriteDockPlacement(500, 200, 1000, 1000)).toBe("floating");
  });
});
