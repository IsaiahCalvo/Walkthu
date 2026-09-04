"use client";

import { useSyncExternalStore } from "react";
import type { ToolId } from "./viewer-toolbar";
import {
  DEFAULT_STROKE_STYLE_STATE,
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

export type FavoriteToolsState = {
  visible: boolean;
  placement: FavoriteDockPlacement;
  favorites: FavoriteToolPreset[];
};

export type FavoriteToolsStore = {
  getState: () => FavoriteToolsState;
  subscribe: (listener: () => void) => () => void;
  addFavorite: (preset: FavoriteToolPreset) => void;
  removeFavorite: (id: string) => void;
  setPlacement: (placement: FavoriteDockPlacement) => void;
  setVisible: (visible: boolean) => void;
  toggleVisible: () => void;
};

const STORAGE_KEY = "walkthrough.viewer.favoriteTools.v1";
const MAX_FAVORITES = 10;
const TOOL_IDS: ReadonlySet<ToolId> = new Set([
  "select",
  "pan",
  "place-node",
  "pen",
  "highlighter",
  "eraser",
  "text",
  "callout",
  "shape-line",
  "shape-arrow",
  "shape-rect",
  "shape-ellipse",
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
  "shape-line": "Line",
  "shape-arrow": "Arrow",
  "shape-rect": "Rectangle",
  "shape-ellipse": "Ellipse",
};

export const DEFAULT_FAVORITE_TOOLS_STATE: FavoriteToolsState = {
  visible: true,
  placement: "right",
  favorites: [
    {
      id: "default-pen",
      tool: "pen",
      label: "Pen",
      strokeStyle: DEFAULT_STROKE_STYLE_STATE.pen,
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

  if (tool === "pen" || tool.startsWith("shape-")) {
    preset.strokeStyle = { ...strokeStyles.pen };
  } else if (tool === "highlighter") {
    preset.strokeStyle = { ...strokeStyles.highlighter };
  } else if (tool === "eraser") {
    preset.eraserSettings = { ...strokeStyles.eraser };
  } else if (tool === "text" || tool === "callout") {
    preset.strokeStyle = { ...strokeStyles.text };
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
  const rightEdge = Math.max(0, width - rightInset);
  const { side: sideSnapDistance, bottom: bottomSnapDistance } =
    getFavoriteDockSnapDistances(width, height, rightInset);

  if (bounds.bottom >= height - bottomSnapDistance) return "bottom";
  if (bounds.left <= sideSnapDistance) return "left";
  if (bounds.right >= rightEdge - sideSnapDistance) return "right";

  if (
    currentTarget === "bottom" &&
    bounds.bottom >= height - bottomSnapDistance - exitBuffer
  ) {
    return "bottom";
  }
  if (
    currentTarget === "left" &&
    bounds.left <= sideSnapDistance + exitBuffer
  ) {
    return "left";
  }
  if (
    currentTarget === "right" &&
    bounds.right >= rightEdge - sideSnapDistance - exitBuffer
  ) {
    return "right";
  }
  return null;
}

export function getFavoriteDockSnapDistances(
  width: number,
  height: number,
  rightInset = 0,
) {
  return {
    side: Math.max(0, width - rightInset) * 0.25,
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
  const favorites = Array.isArray(candidate.favorites)
    ? candidate.favorites
        .map(sanitizeFavorite)
        .filter((favorite): favorite is FavoriteToolPreset => favorite !== null)
        .slice(0, MAX_FAVORITES)
    : DEFAULT_FAVORITE_TOOLS_STATE.favorites;

  const visible =
    typeof candidate.visible === "boolean"
      ? candidate.visible
      : DEFAULT_FAVORITE_TOOLS_STATE.visible;

  return {
    visible: visible && favorites.length > 0,
    placement,
    favorites,
  };
}

export function createFavoriteToolsStore(
  initial: FavoriteToolsState = DEFAULT_FAVORITE_TOOLS_STATE,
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
      update({
        ...state,
        visible: true,
        favorites: [...state.favorites, favorite].slice(-MAX_FAVORITES),
      });
    },
    removeFavorite(id) {
      const favorites = state.favorites.filter(
        (favorite) => favorite.id !== id,
      );
      update({
        ...state,
        visible: favorites.length > 0,
        favorites,
      });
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
  };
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

  if (candidate.tool === "pen" || candidate.tool.startsWith("shape-")) {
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

function loadState(): FavoriteToolsState {
  if (typeof window === "undefined") return DEFAULT_FAVORITE_TOOLS_STATE;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value
      ? sanitizeFavoriteToolsState(JSON.parse(value))
      : DEFAULT_FAVORITE_TOOLS_STATE;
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
