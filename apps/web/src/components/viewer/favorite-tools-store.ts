"use client";

import { useSyncExternalStore } from "react";
import { isPhoneWidth } from "./use-phone-width";
import type { ToolId } from "./viewer-toolbar";
import {
  DEFAULT_STROKE_STYLE_STATE,
  isShapeStyleTool,
  styleForTool,
  sanitizeStrokeStyleState,
  type EraserSettings,
  type StrokeStyleState,
  type StrokeToolStyle,
} from "./stroke-layer/stroke-style-store";

export type FavoriteDockPlacement = "left" | "right" | "bottom";

export type FavoriteToolPreset = {
  id: string;
  tool: ToolId;
  label: string;
  strokeStyle?: StrokeToolStyle;
  eraserSettings?: EraserSettings;
  nodeTypeId?: string | null;
};

export type FavoriteToolSet = {
  id: string;
  name: string;
  favorites: FavoriteToolPreset[];
};

export type FavoriteToolsState = {
  visible: boolean;
  placement: FavoriteDockPlacement;
  favorites: FavoriteToolPreset[];
  toolSets: FavoriteToolSet[];
  activeToolSetId: string;
};

type FavoriteToolsStateInput = Pick<
  FavoriteToolsState,
  "visible" | "placement" | "favorites"
> &
  Partial<Pick<FavoriteToolsState, "toolSets" | "activeToolSetId">>;

export type FavoriteToolsStore = {
  getState: () => FavoriteToolsState;
  subscribe: (listener: () => void) => () => void;
  addFavorite: (preset: FavoriteToolPreset) => void;
  removeFavorite: (id: string) => void;
  moveFavorite: (id: string, toIndex: number) => void;
  setPlacement: (placement: FavoriteDockPlacement) => void;
  setVisible: (visible: boolean) => void;
  toggleVisible: () => void;
  createToolSet: (name?: string) => void;
  duplicateToolSet: (id: string) => void;
  deleteToolSet: (id: string) => void;
  reorderToolSet: (activeId: string, overId: string) => void;
  renameToolSet: (id: string, name: string) => void;
  setActiveToolSet: (id: string) => void;
};

const STORAGE_KEY = "walkthrough.viewer.favoriteTools.v1";
const MAX_FAVORITES = 10;
const MAX_TOOL_SETS = 8;
const DEFAULT_TOOL_SET_ID = "default";
const TOOL_IDS: ReadonlySet<ToolId> = new Set([
  "select",
  "pan",
  "place-node",
  "pen",
  "highlighter",
  "eraser",
  "text",
  "callout",
  "stamp",
  "text-highlight",
  "shape-line",
  "shape-arrow",
  "shape-rect",
  "shape-ellipse",
  "shape-polyline",
  "shape-polygon",
  "shape-cloud",
  "measure-length",
  "measure-area",
  "measure-perimeter",
  "measure-angle",
]);

const TOOL_LABELS: Record<ToolId, string> = {
  select: "Select",
  pan: "Pan",
  "place-node": "Node",
  pen: "Pen",
  highlighter: "Highlighter",
  eraser: "Eraser",
  text: "Text",
  callout: "Callout",
  stamp: "Stamp",
  "text-highlight": "Highlight text",
  "shape-line": "Line",
  "shape-arrow": "Arrow",
  "shape-rect": "Rectangle",
  "shape-ellipse": "Ellipse",
  "shape-polyline": "Polyline",
  "shape-polygon": "Polygon",
  "shape-cloud": "Cloud",
  "measure-length": "Measure length",
  "measure-area": "Measure area",
  "measure-perimeter": "Measure perimeter",
  "measure-angle": "Measure angle",
};

const DEFAULT_FAVORITES: FavoriteToolPreset[] = [
  {
    id: "default-pen",
    tool: "pen",
    label: "Pen",
    strokeStyle: DEFAULT_STROKE_STYLE_STATE.pen,
  },
];

export const DEFAULT_FAVORITE_TOOLS_STATE: FavoriteToolsState = {
  visible: true,
  placement: "right",
  favorites: DEFAULT_FAVORITES,
  activeToolSetId: DEFAULT_TOOL_SET_ID,
  toolSets: [
    {
      id: DEFAULT_TOOL_SET_ID,
      name: "Favorites",
      favorites: DEFAULT_FAVORITES,
    },
  ],
};

export function captureFavoriteToolPreset(
  tool: ToolId,
  strokeStyles: StrokeStyleState,
  selectedNodeTypeId: string | null,
  id = createFavoriteId(),
): FavoriteToolPreset {
  const preset: FavoriteToolPreset = {
    id,
    tool,
    label: TOOL_LABELS[tool],
  };

  if (tool === "pen" || isShapeStyleTool(tool)) {
    preset.strokeStyle = { ...styleForTool(strokeStyles, tool) };
  } else if (tool === "highlighter") {
    preset.strokeStyle = { ...strokeStyles.highlighter };
  } else if (tool === "eraser") {
    preset.eraserSettings = { ...strokeStyles.eraser };
  } else if (tool === "text" || tool === "callout") {
    preset.strokeStyle = { ...styleForTool(strokeStyles, tool) };
  } else if (tool === "place-node") {
    preset.nodeTypeId = selectedNodeTypeId;
  }

  return preset;
}

export function favoriteToolPresetMatches(
  left: FavoriteToolPreset,
  right: FavoriteToolPreset,
): boolean {
  return favoriteSignature(left) === favoriteSignature(right);
}

export function chooseFavoriteDockPlacement(
  x: number,
  y: number,
  width: number,
  height: number,
): FavoriteDockPlacement | null {
  return chooseFavoriteDockPlacementForBounds(
    { left: x, right: x, bottom: y },
    width,
    height,
  );
}

export function chooseFavoriteDockPlacementForBounds(
  bounds: { left: number; right: number; bottom: number },
  width: number,
  height: number,
  rightInset = 0,
  currentTarget: FavoriteDockPlacement | null = null,
  exitBuffer = 0,
): FavoriteDockPlacement | null {
  if (width <= 0 || height <= 0) return null;
  const { side: sideSnapDistance, bottom: bottomSnapDistance } =
    getFavoriteDockSnapDistances(width, height, rightInset);

  if (bounds.bottom >= height - bottomSnapDistance) return "bottom";
  if (
    currentTarget === "bottom" &&
    bounds.bottom >= height - bottomSnapDistance - exitBuffer
  ) {
    return "bottom";
  }

  const center = (bounds.left + bounds.right) / 2;
  return center <= sideSnapDistance ? "left" : "right";
}

export function getFavoriteDockSnapDistances(
  width: number,
  height: number,
  rightInset = 0,
) {
  return {
    side: Math.max(0, width - rightInset) * 0.5,
    bottom: Math.min(56, Math.max(40, height * 0.07)),
  };
}

export function sanitizeFavoriteToolsState(raw: unknown): FavoriteToolsState {
  if (!raw || typeof raw !== "object") return DEFAULT_FAVORITE_TOOLS_STATE;
  const candidate = raw as Partial<FavoriteToolsState>;
  const savedPlacement = candidate.placement as string | undefined;
  const legacyPoint = candidate as Partial<{
    floatingPosition: { xPct?: unknown };
  }>;
  const placement: FavoriteDockPlacement =
    candidate.placement === "left" ||
    candidate.placement === "right" ||
    candidate.placement === "bottom"
      ? candidate.placement
      : savedPlacement === "floating"
        ? Number(legacyPoint.floatingPosition?.xPct) < 0.5
          ? "left"
          : "right"
        : DEFAULT_FAVORITE_TOOLS_STATE.placement;
  const legacyFavorites = Array.isArray(candidate.favorites)
    ? candidate.favorites
        .map(sanitizeFavorite)
        .filter((favorite): favorite is FavoriteToolPreset => favorite !== null)
        .slice(0, MAX_FAVORITES)
    : DEFAULT_FAVORITE_TOOLS_STATE.favorites;
  const storedToolSets = Array.isArray(candidate.toolSets)
    ? candidate.toolSets
        .map(sanitizeToolSet)
        .filter((toolSet): toolSet is FavoriteToolSet => toolSet !== null)
        .slice(0, MAX_TOOL_SETS)
    : [];
  const toolSets =
    storedToolSets.length > 0
      ? storedToolSets
      : [
          {
            id: DEFAULT_TOOL_SET_ID,
            name: "Favorites",
            favorites: legacyFavorites,
          },
        ];
  const requestedActiveId =
    typeof candidate.activeToolSetId === "string"
      ? candidate.activeToolSetId
      : DEFAULT_TOOL_SET_ID;
  const activeToolSet =
    toolSets.find((toolSet) => toolSet.id === requestedActiveId) ?? toolSets[0];
  const favorites = activeToolSet?.favorites ?? legacyFavorites;

  const visible =
    typeof candidate.visible === "boolean"
      ? candidate.visible
      : DEFAULT_FAVORITE_TOOLS_STATE.visible;

  return {
    visible,
    placement,
    favorites,
    toolSets,
    activeToolSetId: activeToolSet?.id ?? DEFAULT_TOOL_SET_ID,
  };
}

export function createFavoriteToolsStore(
  initial: FavoriteToolsStateInput = DEFAULT_FAVORITE_TOOLS_STATE,
  persist?: (state: FavoriteToolsState) => void,
): FavoriteToolsStore {
  let state = sanitizeFavoriteToolsState(initial);
  const listeners = new Set<() => void>();
  const update = (next: FavoriteToolsState) => {
    state = next;
    persist?.(state);
    listeners.forEach((listener) => listener());
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    addFavorite(preset) {
      const favorite = sanitizeFavorite(preset);
      if (!favorite) return;
      if (
        state.favorites.some((current) =>
          favoriteToolPresetMatches(current, favorite),
        )
      ) {
        update({ ...state, visible: true });
        return;
      }
      update(
        withActiveFavorites(
          state,
          [...state.favorites, favorite].slice(-MAX_FAVORITES),
          true,
        ),
      );
    },
    removeFavorite(id) {
      const favorites = state.favorites.filter(
        (favorite) => favorite.id !== id,
      );
      update(withActiveFavorites(state, favorites, favorites.length > 0));
    },
    moveFavorite(id, toIndex) {
      const from = state.favorites.findIndex((favorite) => favorite.id === id);
      if (from < 0) return;
      const to = Math.max(
        0,
        Math.min(state.favorites.length - 1, Math.round(toIndex)),
      );
      if (to === from) return;
      const favorites = [...state.favorites];
      const [moved] = favorites.splice(from, 1);
      if (!moved) return;
      favorites.splice(to, 0, moved);
      update(withActiveFavorites(state, favorites, state.visible));
    },
    setPlacement(placement) {
      update({
        ...state,
        placement,
      });
    },
    setVisible(visible) {
      update({ ...state, visible });
    },
    toggleVisible() {
      update({ ...state, visible: !state.visible });
    },
    createToolSet(name) {
      if (state.toolSets.length >= MAX_TOOL_SETS) return;
      const id = createToolSetId();
      const toolSet: FavoriteToolSet = {
        id,
        name: sanitizeToolSetName(
          name,
          `Tool set ${state.toolSets.length + 1}`,
        ),
        favorites: [],
      };
      update({
        ...state,
        visible: true,
        activeToolSetId: id,
        favorites: toolSet.favorites,
        toolSets: [...state.toolSets, toolSet],
      });
    },
    duplicateToolSet(id) {
      if (state.toolSets.length >= MAX_TOOL_SETS) return;
      const source = state.toolSets.find((toolSet) => toolSet.id === id);
      if (!source) return;
      const duplicate: FavoriteToolSet = {
        id: createToolSetId(),
        name: sanitizeToolSetName(`${source.name} copy`, "Tool set copy"),
        favorites: source.favorites.map((favorite) => ({ ...favorite })),
      };
      update({
        ...state,
        visible: true,
        activeToolSetId: duplicate.id,
        favorites: duplicate.favorites,
        toolSets: [...state.toolSets, duplicate],
      });
    },
    deleteToolSet(id) {
      if (state.toolSets.length <= 1) return;
      const deletedIndex = state.toolSets.findIndex(
        (toolSet) => toolSet.id === id,
      );
      if (deletedIndex < 0) return;
      const toolSets = state.toolSets.filter((toolSet) => toolSet.id !== id);
      const activeToolSet =
        id === state.activeToolSetId
          ? (toolSets[Math.min(deletedIndex, toolSets.length - 1)] ??
            toolSets[0])
          : toolSets.find((toolSet) => toolSet.id === state.activeToolSetId);
      if (!activeToolSet) return;
      update({
        ...state,
        visible: true,
        activeToolSetId: activeToolSet.id,
        favorites: activeToolSet.favorites,
        toolSets,
      });
    },
    reorderToolSet(activeId, overId) {
      if (activeId === overId) return;
      const activeIndex = state.toolSets.findIndex(
        (toolSet) => toolSet.id === activeId,
      );
      const overIndex = state.toolSets.findIndex(
        (toolSet) => toolSet.id === overId,
      );
      if (activeIndex < 0 || overIndex < 0) return;
      const toolSets = [...state.toolSets];
      const [moved] = toolSets.splice(activeIndex, 1);
      if (!moved) return;
      toolSets.splice(overIndex, 0, moved);
      update({ ...state, toolSets });
    },
    renameToolSet(id, name) {
      const nextName = sanitizeToolSetName(name, "Tool set");
      update({
        ...state,
        toolSets: state.toolSets.map((toolSet) =>
          toolSet.id === id ? { ...toolSet, name: nextName } : toolSet,
        ),
      });
    },
    setActiveToolSet(id) {
      const toolSet = state.toolSets.find((candidate) => candidate.id === id);
      if (!toolSet || toolSet.id === state.activeToolSetId) return;
      update({
        ...state,
        activeToolSetId: toolSet.id,
        favorites: toolSet.favorites,
        visible: true,
      });
    },
  };
}

function withActiveFavorites(
  state: FavoriteToolsState,
  favorites: FavoriteToolPreset[],
  visible: boolean,
): FavoriteToolsState {
  return {
    ...state,
    visible,
    favorites,
    toolSets: state.toolSets.map((toolSet) =>
      toolSet.id === state.activeToolSetId
        ? { ...toolSet, favorites }
        : toolSet,
    ),
  };
}

function sanitizeToolSet(raw: unknown): FavoriteToolSet | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<FavoriteToolSet>;
  if (typeof candidate.id !== "string" || candidate.id.length === 0)
    return null;
  const favorites = Array.isArray(candidate.favorites)
    ? candidate.favorites
        .map(sanitizeFavorite)
        .filter((favorite): favorite is FavoriteToolPreset => favorite !== null)
        .slice(0, MAX_FAVORITES)
    : [];
  return {
    id: candidate.id,
    name: sanitizeToolSetName(candidate.name, "Tool set"),
    favorites,
  };
}

function sanitizeToolSetName(raw: unknown, fallback: string) {
  if (typeof raw !== "string") return fallback;
  const name = raw.trim().slice(0, 32);
  return name || fallback;
}

function sanitizeFavorite(raw: unknown): FavoriteToolPreset | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<FavoriteToolPreset>;
  if (!candidate.tool || !TOOL_IDS.has(candidate.tool)) return null;
  const favorite: FavoriteToolPreset = {
    id:
      typeof candidate.id === "string" && candidate.id.length > 0
        ? candidate.id
        : createFavoriteId(),
    tool: candidate.tool,
    label: TOOL_LABELS[candidate.tool],
  };
  const sanitizedStyles = sanitizeStrokeStyleState({
    pen: candidate.strokeStyle,
    highlighter: candidate.strokeStyle,
    text: candidate.strokeStyle,
    eraser: candidate.eraserSettings,
  });

  if (candidate.tool === "pen" || isShapeStyleTool(candidate.tool)) {
    favorite.strokeStyle = sanitizedStyles.pen;
  } else if (candidate.tool === "highlighter") {
    favorite.strokeStyle = sanitizedStyles.highlighter;
  } else if (candidate.tool === "eraser") {
    favorite.eraserSettings = sanitizedStyles.eraser;
  } else if (candidate.tool === "text" || candidate.tool === "callout") {
    favorite.strokeStyle = sanitizedStyles.text;
  } else if (candidate.tool === "place-node") {
    favorite.nodeTypeId =
      typeof candidate.nodeTypeId === "string" ? candidate.nodeTypeId : null;
  }
  return favorite;
}

function favoriteSignature(preset: FavoriteToolPreset): string {
  return JSON.stringify({
    tool: preset.tool,
    strokeStyle: preset.strokeStyle,
    eraserSettings: preset.eraserSettings,
    nodeTypeId: preset.nodeTypeId ?? null,
  });
}

function createFavoriteId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `favorite-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function createToolSetId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `tool-set-${crypto.randomUUID()}`;
  }
  return `tool-set-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * The dock's first placement on this device. On a phone the drawing is
 * under 300 px wide between the rails, so a side dock covers a sixth of it;
 * a bottom bar costs 49 px of height instead.
 */
export function defaultFavoriteToolsState(phone: boolean): FavoriteToolsState {
  return phone
    ? { ...DEFAULT_FAVORITE_TOOLS_STATE, placement: "bottom" }
    : DEFAULT_FAVORITE_TOOLS_STATE;
}

function loadState(): FavoriteToolsState {
  if (typeof window === "undefined") return DEFAULT_FAVORITE_TOOLS_STATE;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value
      ? sanitizeFavoriteToolsState(JSON.parse(value))
      : defaultFavoriteToolsState(isPhoneWidth());
  } catch {
    return DEFAULT_FAVORITE_TOOLS_STATE;
  }
}

function persistState(state: FavoriteToolsState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // A blocked local store must not block the viewer.
  }
}

let sharedStore: FavoriteToolsStore | null = null;

export function getFavoriteToolsStore(): FavoriteToolsStore {
  sharedStore ??= createFavoriteToolsStore(loadState(), persistState);
  return sharedStore;
}

export function useFavoriteTools(
  store: FavoriteToolsStore = getFavoriteToolsStore(),
): FavoriteToolsState {
  return useSyncExternalStore(
    store.subscribe,
    store.getState,
    () => DEFAULT_FAVORITE_TOOLS_STATE,
  );
}
