import { describe, expect, it, vi } from "vitest";
import {
  captureFavoriteToolPreset,
  chooseFavoriteDockPlacement,
  chooseFavoriteDockPlacementForBounds,
  createFavoriteToolsStore,
  defaultFavoriteToolsState,
  favoriteToolPresetMatches,
  sanitizeFavoriteToolsState,
} from "./favorite-tools-store";
import { DEFAULT_STROKE_STYLE_STATE } from "./stroke-layer/stroke-style-store";

describe("favorite tools store", () => {
  it("moves a pinned tool and saves the new order in its tool set", () => {
    const persist = vi.fn();
    const store = createFavoriteToolsStore(
      {
        visible: true,
        placement: "right",
        favorites: [
          { id: "a", tool: "pen", label: "Pen" },
          { id: "b", tool: "text", label: "Text" },
          { id: "c", tool: "shape-rect", label: "Rectangle" },
        ],
      },
      persist,
    );
    store.moveFavorite("c", 0);
    expect(store.getState().favorites.map((f) => f.id)).toEqual(["c", "a", "b"]);
    const active = store
      .getState()
      .toolSets.find((set) => set.id === store.getState().activeToolSetId);
    expect(active?.favorites.map((f) => f.id)).toEqual(["c", "a", "b"]);
    expect(persist).toHaveBeenLastCalledWith(store.getState());

    store.moveFavorite("c", 99);
    expect(store.getState().favorites.map((f) => f.id)).toEqual(["a", "b", "c"]);
    const calls = persist.mock.calls.length;
    store.moveFavorite("c", 2);
    store.moveFavorite("missing", 0);
    expect(persist.mock.calls.length).toBe(calls);
  });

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
      activeToolSetId: "default",
      toolSets: [
        {
          id: "default",
          name: "Favorites",
          favorites: [
            {
              id: "wide-pen",
              tool: "pen",
              label: "Pen",
              strokeStyle: DEFAULT_STROKE_STYLE_STATE.pen,
            },
          ],
        },
      ],
    });
  });

  it("creates blank sets, renames them, and keeps their tools separate", () => {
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

    store.createToolSet("Engineering");
    const engineering = store.getState().toolSets.at(-1);
    expect(engineering?.name).toBe("Engineering");
    expect(store.getState().activeToolSetId).toBe(engineering?.id);
    expect(store.getState().favorites).toEqual([]);
    expect(store.getState().visible).toBe(true);

    store.addFavorite(
      captureFavoriteToolPreset(
        "shape-arrow",
        DEFAULT_STROKE_STYLE_STATE,
        null,
        "arrow",
      ),
    );
    expect(store.getState().favorites).toHaveLength(1);

    store.setActiveToolSet("default");
    expect(store.getState().favorites.map((favorite) => favorite.id)).toEqual([
      "pen",
    ]);

    store.renameToolSet("default", "Site review");
    expect(store.getState().toolSets[0]?.name).toBe("Site review");
  });

  it("duplicates and deletes tool sets while keeping one set available", () => {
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

    store.duplicateToolSet("default");
    const duplicate = store.getState().toolSets.at(-1);
    expect(duplicate).toMatchObject({ name: "Favorites copy" });
    expect(duplicate?.favorites.map((favorite) => favorite.id)).toEqual([
      "pen",
    ]);
    expect(store.getState().activeToolSetId).toBe(duplicate?.id);

    store.deleteToolSet(duplicate?.id ?? "");
    expect(store.getState().toolSets).toHaveLength(1);
    expect(store.getState().activeToolSetId).toBe("default");
    expect(store.getState().favorites.map((favorite) => favorite.id)).toEqual([
      "pen",
    ]);

    store.deleteToolSet("default");
    expect(store.getState().toolSets).toHaveLength(1);
  });

  it("reorders tool sets without changing the active set or its tools", () => {
    const persist = vi.fn();
    const store = createFavoriteToolsStore(
      {
        visible: true,
        placement: "bottom",
        favorites: [],
      },
      persist,
    );

    store.createToolSet("Engineering");
    const engineeringId = store.getState().activeToolSetId;
    store.createToolSet("Field notes");
    const fieldNotesId = store.getState().activeToolSetId;
    persist.mockClear();

    store.reorderToolSet(fieldNotesId, "default");

    expect(store.getState().toolSets.map((toolSet) => toolSet.name)).toEqual([
      "Field notes",
      "Favorites",
      "Engineering",
    ]);
    expect(store.getState().activeToolSetId).toBe(fieldNotesId);
    expect(store.getState().favorites).toEqual([]);
    expect(persist).toHaveBeenCalledOnce();

    store.reorderToolSet("missing", engineeringId);
    expect(persist).toHaveBeenCalledOnce();
  });

  it("uses the midpoint for side snaps and keeps bottom priority", () => {
    expect(chooseFavoriteDockPlacement(50, 950, 1000, 1000)).toBe("bottom");
    expect(chooseFavoriteDockPlacement(50, 839, 1000, 1000)).toBe("left");
    expect(chooseFavoriteDockPlacement(499, 200, 1000, 1000)).toBe("left");
    expect(chooseFavoriteDockPlacement(500, 200, 1000, 1000)).toBe("left");
    expect(chooseFavoriteDockPlacement(501, 200, 1000, 1000)).toBe("right");
    expect(chooseFavoriteDockPlacement(500, 929, 1000, 1000)).toBe("left");
  });

  it("uses half-width side targets and a smaller bottom target", () => {
    expect(chooseFavoriteDockPlacement(358, 200, 716, 654)).toBe("left");
    expect(chooseFavoriteDockPlacement(359, 200, 716, 654)).toBe("right");
    expect(chooseFavoriteDockPlacement(358, 609, 716, 654)).toBe("bottom");
    expect(chooseFavoriteDockPlacement(358, 608, 716, 654)).toBe("left");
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
    ).toBe("left");
  });

  it("caps bottom snap reach across short and tall viewports", () => {
    expect(chooseFavoriteDockPlacement(500, 459, 1000, 500)).toBe("left");
    expect(chooseFavoriteDockPlacement(500, 460, 1000, 500)).toBe("bottom");
    expect(chooseFavoriteDockPlacement(500, 943, 1000, 1000)).toBe("left");
    expect(chooseFavoriteDockPlacement(500, 944, 1000, 1000)).toBe("bottom");
    expect(chooseFavoriteDockPlacement(500, 1143, 1000, 1200)).toBe("left");
    expect(chooseFavoriteDockPlacement(500, 1144, 1000, 1200)).toBe("bottom");
  });

  it("splits side snaps at the usable width midpoint", () => {
    expect(
      chooseFavoriteDockPlacementForBounds(
        { left: 399, right: 499, bottom: 400 },
        1000,
        800,
        100,
      ),
    ).toBe("left");
    expect(
      chooseFavoriteDockPlacementForBounds(
        { left: 401, right: 501, bottom: 400 },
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

describe("defaultFavoriteToolsState", () => {
  it("starts the dock as a bottom bar on a phone and on the right elsewhere", () => {
    expect(defaultFavoriteToolsState(true).placement).toBe("bottom");
    expect(defaultFavoriteToolsState(false).placement).toBe("right");
    expect(defaultFavoriteToolsState(true).favorites).toEqual(
      defaultFavoriteToolsState(false).favorites,
    );
  });
});
