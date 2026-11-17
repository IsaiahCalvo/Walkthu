"use client";

import { useSyncExternalStore } from "react";
import { ARROWHEAD_STYLES, type ArrowheadStyle } from "@/lib/annotation-mutation";
import { isHatchPattern, type HatchPattern } from "@/lib/markup-geometry/hatch";
import { patchTextFormat, type TextFormat } from "@/lib/text-format";

export type StrokeToolStyle = {
  color: string;
  widthPx: number;
  opacity: number;
  /** "cloud" applies to rectangles, ellipses, polygons and polylines. */
  lineStyle?: "solid" | "dashed" | "dotted" | "cloud";
  /** Line and polyline endings. */
  startArrowhead?: ArrowheadStyle;
  endArrowhead?: ArrowheadStyle;
  /** Inside colour of rectangles, ellipses and polygons; absent = no fill. */
  fillColor?: string;
  fillOpacity?: number;
  /** Cloud bump size, 1–20 (Survey's scale). */
  cloudIntensity?: number;
  /** Line pattern inside rectangles, ellipses and polygons; absent = none. */
  hatch?: HatchPattern;
  /** Polylines bend smoothly through their corners. */
  curved?: boolean;
  /** Text tools: bold, italic, underline, strike and alignment. */
  textFormat?: TextFormat;
  /** Sheet-words tool: highlight (default), underline or strikeout. */
  textMarkupKind?: "underline" | "strikeout" | "squiggly";
};
export type EraserMode = "partial" | "entire";
export type EraserSettings = { radiusPx: number; mode: EraserMode };
export type StrokeStyleState = {
  pen: StrokeToolStyle;
  highlighter: StrokeToolStyle;
  text: StrokeToolStyle;
  eraser: EraserSettings;
};

export const PEN_COLOR_PRESETS = ["#000000", "#ef4444", "#3b82f6", "#22c55e", "#f59e0b"] as const;
export const PEN_WIDTH_PRESETS = [2, 4, 8] as const;
export const HIGHLIGHTER_COLOR_PRESETS = ["#fde047", "#86efac", "#93c5fd", "#f9a8d4", "#fdba74"] as const;
export const HIGHLIGHTER_WIDTH_PRESETS = [8, 12, 20] as const;
export const ERASER_MIN_RADIUS_PX = 4;
export const ERASER_MAX_RADIUS_PX = 64;

export const DEFAULT_STROKE_STYLE_STATE: StrokeStyleState = {
  // Survey's first quick colours and widths, so a new pen draws the same in both apps.
  pen: { color: "#ff0000", widthPx: 4, opacity: 1, lineStyle: "solid" },
  highlighter: { color: "#ffff00", widthPx: 26.667, opacity: 0.5, lineStyle: "solid" },
  text: { color: "#000000", widthPx: 16, opacity: 1, lineStyle: "solid" },
  eraser: { radiusPx: 12, mode: "partial" },
};

const STORAGE_KEY = "walkthrough.viewer.strokeStyles.v1";

export type StrokeStyleStore = {
  getState: () => StrokeStyleState;
  subscribe: (listener: () => void) => () => void;
  setPenStyle: (patch: Partial<StrokeToolStyle>) => void;
  setHighlighterStyle: (patch: Partial<StrokeToolStyle>) => void;
  setTextStyle: (patch: Partial<StrokeToolStyle>) => void;
  setEraserSettings: (patch: Partial<EraserSettings>) => void;
};

export function createStrokeStyleStore(
  initial: StrokeStyleState = DEFAULT_STROKE_STYLE_STATE,
  persist?: (state: StrokeStyleState) => void,
): StrokeStyleStore {
  let state = sanitizeStrokeStyleState(initial);
  const listeners = new Set<() => void>();
  const update = (next: StrokeStyleState) => {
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
    setPenStyle(patch) {
      update({ ...state, pen: sanitizeToolStyle({ ...state.pen, ...patch }, DEFAULT_STROKE_STYLE_STATE.pen) });
    },
    setHighlighterStyle(patch) {
      update({ ...state, highlighter: sanitizeToolStyle({ ...state.highlighter, ...patch }, DEFAULT_STROKE_STYLE_STATE.highlighter) });
    },
    setTextStyle(patch) {
      update({ ...state, text: sanitizeToolStyle({ ...state.text, ...patch }, DEFAULT_STROKE_STYLE_STATE.text) });
    },
    setEraserSettings(patch) {
      update({ ...state, eraser: sanitizeEraserSettings({ ...state.eraser, ...patch }) });
    },
  };
}

export function sanitizeStrokeStyleState(raw: unknown): StrokeStyleState {
  if (!raw || typeof raw !== "object") return DEFAULT_STROKE_STYLE_STATE;
  const state = raw as Partial<StrokeStyleState>;
  return {
    pen: sanitizeToolStyle(state.pen, DEFAULT_STROKE_STYLE_STATE.pen),
    highlighter: sanitizeToolStyle(state.highlighter, DEFAULT_STROKE_STYLE_STATE.highlighter),
    text: sanitizeToolStyle(state.text, DEFAULT_STROKE_STYLE_STATE.text),
    eraser: sanitizeEraserSettings(state.eraser),
  };
}

function sanitizeToolStyle(
  raw: Partial<StrokeToolStyle> | undefined,
  fallback: StrokeToolStyle,
): StrokeToolStyle {
  return {
    color:
      typeof raw?.color === "string" && /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(raw.color)
        ? raw.color
        : fallback.color,
    widthPx:
      Number.isFinite(raw?.widthPx) && Number(raw?.widthPx) > 0 && Number(raw?.widthPx) <= 200
        ? Number(raw?.widthPx)
        : fallback.widthPx,
    opacity:
      Number.isFinite(raw?.opacity) && Number(raw?.opacity) >= 0.1 && Number(raw?.opacity) <= 1
        ? Number(raw?.opacity)
        : fallback.opacity,
    lineStyle:
      raw?.lineStyle === "dashed" || raw?.lineStyle === "dotted" || raw?.lineStyle === "cloud"
        ? raw.lineStyle
        : "solid",
    ...(isHead(raw?.startArrowhead) && raw.startArrowhead !== "none"
      ? { startArrowhead: raw.startArrowhead }
      : {}),
    ...(isHead(raw?.endArrowhead) && raw.endArrowhead !== "none"
      ? { endArrowhead: raw.endArrowhead }
      : {}),
    ...(typeof raw?.fillColor === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw.fillColor)
      ? { fillColor: raw.fillColor }
      : {}),
    ...(Number.isFinite(raw?.fillOpacity) && Number(raw?.fillOpacity) >= 0.05 && Number(raw?.fillOpacity) <= 1
      ? { fillOpacity: Number(raw?.fillOpacity) }
      : {}),
    ...(Number.isInteger(raw?.cloudIntensity) && Number(raw?.cloudIntensity) >= 1 && Number(raw?.cloudIntensity) <= 20
      ? { cloudIntensity: Number(raw?.cloudIntensity) }
      : {}),
    ...(isHatchPattern(raw?.hatch) ? { hatch: raw.hatch } : {}),
    ...(raw?.curved === true ? { curved: true } : {}),
    ...sanitizeTextFormat(raw?.textFormat),
    ...(raw?.textMarkupKind === "underline" || raw?.textMarkupKind === "strikeout" || raw?.textMarkupKind === "squiggly"
      ? { textMarkupKind: raw.textMarkupKind }
      : {}),
  };
}

function sanitizeTextFormat(raw: unknown): { textFormat?: TextFormat } {
  if (!raw || typeof raw !== "object") return {};
  const value = raw as Record<string, unknown>;
  const flag = (key: string) => (value[key] === true ? true : undefined);
  const format = patchTextFormat(undefined, {
    bold: flag("bold"),
    italic: flag("italic"),
    underline: flag("underline"),
    strike: flag("strike"),
    textAlign:
      value.textAlign === "center" || value.textAlign === "right" || value.textAlign === "justify"
        ? value.textAlign
        : undefined,
    verticalAlign:
      value.verticalAlign === "middle" || value.verticalAlign === "bottom" ? value.verticalAlign : undefined,
    fontFamily: typeof value.fontFamily === "string" ? value.fontFamily : undefined,
    fillColor: typeof value.fillColor === "string" ? value.fillColor : undefined,
    borderColor:
      value.borderOpacity === 0
        ? "none"
        : typeof value.borderColor === "string"
          ? value.borderColor
          : undefined,
    borderWidth: typeof value.borderWidth === "number" ? value.borderWidth : undefined,
  });
  return format ? { textFormat: format } : {};
}

function isHead(value: unknown): value is ArrowheadStyle {
  return typeof value === "string" && (ARROWHEAD_STYLES as readonly string[]).includes(value);
}

function sanitizeEraserSettings(raw: Partial<EraserSettings> | undefined): EraserSettings {
  const radius = Number.isFinite(raw?.radiusPx)
    ? Number(raw?.radiusPx)
    : DEFAULT_STROKE_STYLE_STATE.eraser.radiusPx;
  return {
    radiusPx: Math.max(ERASER_MIN_RADIUS_PX, Math.min(ERASER_MAX_RADIUS_PX, radius)),
    mode: raw?.mode === "entire" ? "entire" : "partial",
  };
}

function loadState(): StrokeStyleState {
  if (typeof window === "undefined") return DEFAULT_STROKE_STYLE_STATE;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value ? sanitizeStrokeStyleState(JSON.parse(value)) : DEFAULT_STROKE_STYLE_STATE;
  } catch {
    return DEFAULT_STROKE_STYLE_STATE;
  }
}

function persistState(state: StrokeStyleState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage failure does not block the current drawing session.
  }
}

let sharedStore: StrokeStyleStore | null = null;
export function getStrokeStyleStore(): StrokeStyleStore {
  sharedStore ??= createStrokeStyleStore(loadState(), persistState);
  return sharedStore;
}

export function useStrokeStyles(): StrokeStyleState {
  const store = getStrokeStyleStore();
  return useSyncExternalStore(store.subscribe, store.getState, () => DEFAULT_STROKE_STYLE_STATE);
}
