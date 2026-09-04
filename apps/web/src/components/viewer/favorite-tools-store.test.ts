import { describe, expect, it, vi } from "vitest";
import {
  captureFavoriteToolPreset,
  chooseFavoriteDockPlacement,
  chooseFavoriteDockPlacementForBounds,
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

  it("only snaps within the three edge zones", () => {
    expect(chooseFavoriteDockPlacement(50, 950, 1000, 1000)).toBe("bottom");
    expect(chooseFavoriteDockPlacement(50, 839, 1000, 1000)).toBe("left");
    expect(chooseFavoriteDockPlacement(250, 200, 1000, 1000)).toBe("left");
    expect(chooseFavoriteDockPlacement(251, 200, 1000, 1000)).toBeNull();
    expect(chooseFavoriteDockPlacement(750, 200, 1000, 1000)).toBe("right");
    expect(chooseFavoriteDockPlacement(749, 200, 1000, 1000)).toBeNull();
    expect(chooseFavoriteDockPlacement(500, 200, 1000, 1000)).toBeNull();
    expect(chooseFavoriteDockPlacement(500, 929, 1000, 1000)).toBeNull();
  });

  it("uses quarter-width side targets and a smaller bottom target", () => {
    expect(chooseFavoriteDockPlacement(179, 200, 716, 654)).toBe("left");
    expect(chooseFavoriteDockPlacement(180, 200, 716, 654)).toBeNull();
    expect(chooseFavoriteDockPlacement(537, 200, 716, 654)).toBe("right");
    expect(chooseFavoriteDockPlacement(536, 200, 716, 654)).toBeNull();
    expect(chooseFavoriteDockPlacement(358, 609, 716, 654)).toBe("bottom");
    expect(chooseFavoriteDockPlacement(358, 608, 716, 654)).toBeNull();
  });

  it("keeps the bottom target through a small exit buffer", () => {
    expect(
      chooseFavoriteDockPlacementForBounds(
        { left: 400, right: 440, bottom: 741 },
        1000,
        800,
        0,
        "bottom",
        10,
      ),
    ).toBe("bottom");
    expect(
      chooseFavoriteDockPlacementForBounds(
        { left: 400, right: 440, bottom: 733 },
        1000,
        800,
        0,
        "bottom",
        10,
      ),
    ).toBeNull();
  });

  it("caps bottom snap reach across short and tall viewports", () => {
    expect(chooseFavoriteDockPlacement(500, 459, 1000, 500)).toBeNull();
    expect(chooseFavoriteDockPlacement(500, 460, 1000, 500)).toBe("bottom");
    expect(chooseFavoriteDockPlacement(500, 943, 1000, 1000)).toBeNull();
    expect(chooseFavoriteDockPlacement(500, 944, 1000, 1000)).toBe("bottom");
    expect(chooseFavoriteDockPlacement(500, 1143, 1000, 1200)).toBeNull();
    expect(chooseFavoriteDockPlacement(500, 1144, 1000, 1200)).toBe("bottom");
  });

  it("snaps from the dock edge nearest each rail", () => {
    expect(
      chooseFavoriteDockPlacementForBounds(
        { left: 226, right: 326, bottom: 400 },
        1000,
        800,
        100,
      ),
    ).toBeNull();
    expect(
      chooseFavoriteDockPlacementForBounds(
        { left: 225, right: 325, bottom: 400 },
        1000,
        800,
        100,
      ),
    ).toBe("left");
    expect(
      chooseFavoriteDockPlacementForBounds(
        { left: 574, right: 674, bottom: 400 },
        1000,
        800,
        100,
      ),
    ).toBeNull();
    expect(
      chooseFavoriteDockPlacementForBounds(
        { left: 575, right: 675, bottom: 400 },
        1000,
        800,
        100,
      ),
    ).toBe("right");
  });

  it("hides an empty dock and restores its last placement when a tool is pinned", () => {
    const store = createFavoriteToolsStore({
      visible: true,
      placement: "bottom",
      favorites: [
        captureFavoriteToolPreset(
          "pen",
          DEFAULT_STROKE_STYLE_STATE,
          null,
          "pen",
        ),
      ],
    });

    store.removeFavorite("pen");
    expect(store.getState()).toMatchObject({
      visible: false,
      placement: "bottom",
      favorites: [],
    });

    store.addFavorite(
      captureFavoriteToolPreset(
        "shape-arrow",
        DEFAULT_STROKE_STYLE_STATE,
        null,
        "arrow",
      ),
    );
    expect(store.getState()).toMatchObject({
      visible: true,
      placement: "bottom",
    });
    expect(store.getState().favorites).toHaveLength(1);
  });

  it("moves old floating state to the nearest fixed side", () => {
    expect(
      sanitizeFavoriteToolsState({
        visible: true,
        placement: "floating",
        floatingPosition: { xPct: 0.2, yPct: 0.4 },
        favorites: [],
      }).placement,
    ).toBe("left");
    expect(
      sanitizeFavoriteToolsState({
        visible: true,
        placement: "floating",
        floatingPosition: { xPct: 0.8, yPct: 0.4 },
        favorites: [],
      }).placement,
    ).toBe("right");
  });
});
