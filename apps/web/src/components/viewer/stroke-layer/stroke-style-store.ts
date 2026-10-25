"use client";

import {validShapeStyle} from "@/lib/annotation-shape";
import { useSyncExternalStore } from "react";
import {defaultCalloutStyle} from "../survey/components/Callout/types";
import { validTextFormat, type AnnotationTextFormat } from "@/lib/annotation-text";

export type StrokeToolStyle = {
  paintSwatch?:boolean;
  mixed?:import("@/lib/walkthrough-events").WalkthroughStrokeSelectionStyle["mixed"];
  color: string;
  widthPx: number;
  opacity: number;
  lineStyle?: "solid" | "dashed" | "dotted" | "cloud";
  shapeStyle?: import("@/lib/annotation-shape").ShapeStyle;
  textFormat?: AnnotationTextFormat;
};
export type EraserMode = "partial" | "entire";
export type EraserSettings = { radiusPx: number; mode: EraserMode };
export type StrokeStyleState = {
  pen: StrokeToolStyle;
  highlighter: StrokeToolStyle;
  text: StrokeToolStyle;
  callout: StrokeToolStyle;
  eraser: EraserSettings;
};

export const PEN_COLOR_PRESETS = ["#000000", "#ef4444", "#3b82f6", "#22c55e", "#f59e0b"] as const;
export const PEN_WIDTH_PRESETS = [2, 4, 8] as const;
export const HIGHLIGHTER_COLOR_PRESETS = ["#fde047", "#86efac", "#93c5fd", "#f9a8d4", "#fdba74"] as const;
export const HIGHLIGHTER_WIDTH_PRESETS = [8, 12, 20] as const;
export const ERASER_MIN_RADIUS_PX = 2/3;
export const ERASER_MAX_RADIUS_PX = 200/3;

export const DEFAULT_STROKE_STYLE_STATE: StrokeStyleState = {
  pen: { color: "#000000", widthPx: 2, opacity: 1, lineStyle: "solid" },
  highlighter: { color: "#fde047", widthPx: 12, opacity: 0.4, lineStyle: "solid" },
  text: { color: "#000000", widthPx: 16, opacity: 1, lineStyle: "solid" },
  callout: { color: defaultCalloutStyle.fontColor, widthPx: defaultCalloutStyle.fontSize, opacity: 1, lineStyle: "solid", textFormat: {borderColor:defaultCalloutStyle.borderColor,fillColor:defaultCalloutStyle.fillColor,fontFamily:defaultCalloutStyle.fontFamily} },
  eraser: { radiusPx: 12, mode: "partial" },
};

const STORAGE_KEY = "walkthrough.viewer.strokeStyles.v1";

export type StrokeStyleStore = {
  getState: () => StrokeStyleState;
  subscribe: (listener: () => void) => () => void;
  setPenStyle: (patch: Partial<StrokeToolStyle>) => void;
  setHighlighterStyle: (patch: Partial<StrokeToolStyle>) => void;
  setTextStyle: (patch: Partial<StrokeToolStyle>) => void;
  setCalloutStyle: (patch: Partial<StrokeToolStyle>) => void;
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
    setCalloutStyle(patch) {
      update({ ...state, callout: sanitizeToolStyle({ ...state.callout, ...patch }, DEFAULT_STROKE_STYLE_STATE.callout) });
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
    callout: sanitizeToolStyle(state.callout, DEFAULT_STROKE_STYLE_STATE.callout),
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
      Number.isFinite(raw?.opacity) && Number(raw?.opacity) >= 0 && Number(raw?.opacity) <= 1
        ? Number(raw?.opacity)
        : fallback.opacity,
    lineStyle:
      raw?.lineStyle === "dashed" || raw?.lineStyle === "dotted" || raw?.lineStyle === "cloud"
        ? raw.lineStyle
        : "solid",
    ...(validShapeStyle(raw?.shapeStyle)?{shapeStyle:{...raw.shapeStyle}}:{}),
    ...(validTextFormat(raw?.textFormat) ? { textFormat: { ...raw.textFormat } } : fallback.textFormat ? {textFormat: {...fallback.textFormat}} : {}),
  };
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
