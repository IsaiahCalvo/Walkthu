"use client";

// Shared drawing-style state for the viewer toolbar + StrokeLayer.
//
// Lives in a tiny external store (useSyncExternalStore) instead of React
// state lifted into walkthrough-viewer.tsx, so the toolbar pickers and the
// per-page stroke overlays can share pen/highlighter/eraser settings without
// threading new props through the viewer shell (a parallel-work hotspot).
// Persisted to localStorage so tool settings survive reloads.

import { useSyncExternalStore } from "react";

export type StrokeToolStyle = {
  color: string;
  widthPx: number;
};

export type EraserMode = "partial" | "entire";

export type EraserSettings = {
  radiusPx: number;
  mode: EraserMode;
};

export type StrokeStyleState = {
  pen: StrokeToolStyle;
  highlighter: StrokeToolStyle;
  eraser: EraserSettings;
};

// Presets — defaults keep the pre-picker look (pen #000 2px, highlighter
// #fde047 12px; see PEN_DEFAULT / HIGHLIGHTER_DEFAULT in stroke-layer-model).
export const PEN_COLOR_PRESETS = [
  "#000000",
  "#ef4444",
  "#3b82f6",
  "#22c55e",
  "#f59e0b",
] as const;
export const PEN_WIDTH_PRESETS = [2, 4, 8] as const;
export const HIGHLIGHTER_COLOR_PRESETS = [
  "#fde047",
  "#86efac",
  "#93c5fd",
  "#f9a8d4",
  "#fdba74",
] as const;
export const HIGHLIGHTER_WIDTH_PRESETS = [8, 12, 20] as const;
export const ERASER_MIN_RADIUS_PX = 4;
export const ERASER_MAX_RADIUS_PX = 64;

export const DEFAULT_STROKE_STYLE_STATE: StrokeStyleState = {
  pen: { color: "#000000", widthPx: 2 },
  highlighter: { color: "#fde047", widthPx: 12 },
  eraser: { radiusPx: 12, mode: "partial" },
};

const STORAGE_KEY = "walkthrough.viewer.strokeStyles.v1";

export type StrokeStyleStore = {
  getState: () => StrokeStyleState;
  subscribe: (listener: () => void) => () => void;
  setPenStyle: (patch: Partial<StrokeToolStyle>) => void;
  setHighlighterStyle: (patch: Partial<StrokeToolStyle>) => void;
  setEraserSettings: (patch: Partial<EraserSettings>) => void;
};

export function createStrokeStyleStore(
  initial: StrokeStyleState = DEFAULT_STROKE_STYLE_STATE,
  persist?: (state: StrokeStyleState) => void,
): StrokeStyleStore {
  let state = initial;
  const listeners = new Set<() => void>();

  function update(next: StrokeStyleState) {
    state = next;
    persist?.(state);
    for (const listener of listeners) listener();
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setPenStyle(patch) {
      update({ ...state, pen: sanitizeToolStyle({ ...state.pen, ...patch }, DEFAULT_STROKE_STYLE_STATE.pen) });
    },
    setHighlighterStyle(patch) {
      update({
        ...state,
        highlighter: sanitizeToolStyle(
          { ...state.highlighter, ...patch },
          DEFAULT_STROKE_STYLE_STATE.highlighter,
        ),
      });
    },
    setEraserSettings(patch) {
      update({
        ...state,
        eraser: sanitizeEraserSettings({ ...state.eraser, ...patch }),
      });
    },
  };
}

export function sanitizeStrokeStyleState(raw: unknown): StrokeStyleState {
  const defaults = DEFAULT_STROKE_STYLE_STATE;
  if (!raw || typeof raw !== "object") return defaults;
  const candidate = raw as Partial<StrokeStyleState>;
  return {
    pen: sanitizeToolStyle(candidate.pen, defaults.pen),
    highlighter: sanitizeToolStyle(candidate.highlighter, defaults.highlighter),
    eraser: sanitizeEraserSettings(candidate.eraser),
  };
}

function sanitizeToolStyle(
  raw: Partial<StrokeToolStyle> | undefined,
  fallback: StrokeToolStyle,
): StrokeToolStyle {
  const color =
    typeof raw?.color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(raw.color)
      ? raw.color
      : fallback.color;
  const widthPx =
    typeof raw?.widthPx === "number" &&
    Number.isFinite(raw.widthPx) &&
    raw.widthPx > 0 &&
    raw.widthPx <= 200
      ? raw.widthPx
      : fallback.widthPx;
  return { color, widthPx };
}

function sanitizeEraserSettings(
  raw: Partial<EraserSettings> | undefined,
): EraserSettings {
  const fallback = DEFAULT_STROKE_STYLE_STATE.eraser;
  const radiusPx =
    typeof raw?.radiusPx === "number" && Number.isFinite(raw.radiusPx)
      ? Math.min(ERASER_MAX_RADIUS_PX, Math.max(ERASER_MIN_RADIUS_PX, raw.radiusPx))
      : fallback.radiusPx;
  const mode = raw?.mode === "entire" ? "entire" : "partial";
  return { radiusPx, mode };
}

function loadPersistedState(): StrokeStyleState {
  if (typeof window === "undefined") return DEFAULT_STROKE_STYLE_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STROKE_STYLE_STATE;
    return sanitizeStrokeStyleState(JSON.parse(raw));
  } catch {
    return DEFAULT_STROKE_STYLE_STATE;
  }
}

function persistState(state: StrokeStyleState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* Storage may be unavailable (private mode, quota); style stays in-memory. */
  }
}

// Module singleton shared by ViewerToolbar and StrokeLayer. Lazy so the
// localStorage read happens on first client use, never during SSR module
// evaluation (typeof window guard above still applies as a belt-and-braces).
let sharedStore: StrokeStyleStore | null = null;
export function getStrokeStyleStore(): StrokeStyleStore {
  if (!sharedStore) {
    sharedStore = createStrokeStyleStore(loadPersistedState(), persistState);
  }
  return sharedStore;
}

export function useStrokeStyles(): StrokeStyleState {
  const store = getStrokeStyleStore();
  return useSyncExternalStore(
    store.subscribe,
    store.getState,
    () => DEFAULT_STROKE_STYLE_STATE,
  );
}
