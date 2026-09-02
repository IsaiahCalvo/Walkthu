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

export type FavoriteDockPlacement = "left" | "right" | "bottom" | "floating";

export type FavoriteDockPoint = {
  xPct: number;
  yPct: number;
};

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
  floatingPosition?: FavoriteDockPoint;
  favorites: FavoriteToolPreset[];
};

export type FavoriteToolsStore = {
  getState: () => FavoriteToolsState;
  subscribe: (listener: () => void) => () => void;
  addFavorite: (preset: FavoriteToolPreset) => void;
  removeFavorite: (id: string) => void;
  setPlacement: (
    placement: FavoriteDockPlacement,
    floatingPosition?: FavoriteDockPoint,
  ) => void;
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
  floatingPosition: { xPct: 0.82, yPct: 0.58 },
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
): FavoriteDockPlacement {
  const edge = Math.min(132, width * 0.16);
  if (y >= height * 0.72) return "bottom";
  if (x <= edge) return "left";
  if (x >= width - edge) return "right";
  return "floating";
}

export function sanitizeFavoriteToolsState(raw: unknown): FavoriteToolsState {
  if (!raw || typeof raw !== "object") return DEFAULT_FAVORITE_TOOLS_STATE;
  const candidate = raw as Partial<FavoriteToolsState>;
  const placement =
    candidate.placement === "left" ||
    candidate.placement === "right" ||
    candidate.placement === "bottom" ||
    candidate.placement === "floating"
      ? candidate.placement
      : DEFAULT_FAVORITE_TOOLS_STATE.placement;
  const floatingPosition = sanitizeDockPoint(candidate.floatingPosition);
  const favorites = Array.isArray(candidate.favorites)
    ? candidate.favorites
        .map(sanitizeFavorite)
        .filter((favorite): favorite is FavoriteToolPreset => favorite !== null)
        .slice(0, MAX_FAVORITES)
    : DEFAULT_FAVORITE_TOOLS_STATE.favorites;

  return {
    visible:
      typeof candidate.visible === "boolean"
        ? candidate.visible
        : DEFAULT_FAVORITE_TOOLS_STATE.visible,
    placement,
    floatingPosition,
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
      update({
        ...state,
        favorites: state.favorites.filter((favorite) => favorite.id !== id),
      });
    },
    setPlacement(placement, floatingPosition) {
      update({
        ...state,
        placement,
        floatingPosition: floatingPosition
          ? sanitizeDockPoint(floatingPosition)
          : state.floatingPosition,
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

function sanitizeDockPoint(raw: unknown): FavoriteDockPoint {
  const point = raw as Partial<FavoriteDockPoint> | undefined;
  const fallback = DEFAULT_FAVORITE_TOOLS_STATE.floatingPosition ?? {
    xPct: 0.82,
    yPct: 0.58,
  };
  const clamp = (value: unknown, fallback: number) =>
    Number.isFinite(value)
      ? Math.min(0.95, Math.max(0.05, Number(value)))
      : fallback;
  return {
    xPct: clamp(point?.xPct, fallback.xPct),
    yPct: clamp(point?.yPct, fallback.yPct),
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
