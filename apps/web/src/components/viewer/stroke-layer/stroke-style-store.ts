"use client";

import { annotationDefaults } from "@walkthrough/shared";

import { MIN_STROKE_OPACITY } from "../suite-opacity";
import { useSyncExternalStore } from "react";
import { ARROWHEAD_STYLES, type ArrowheadStyle } from "@/lib/annotation-mutation";
import { isHatchPattern, type HatchPattern } from "@/lib/markup-geometry/hatch";
import { type PenType } from "@/lib/markup-geometry/pen-types";
import { patchTextFormat, type TextFormat } from "@/lib/text-format";
import { TEXT_MARKUP_KINDS, type TextDragKind, type TextMarkupKind } from "@/lib/text-markup";
import { TEXT_MARKUP_DEFAULT_PAINT } from "@/vendor/survey-viewer/src/utils/pdfTextMarkup";

export type StrokeToolStyle = {
  color: string;
  widthPx: number;
  opacity: number;
  /** Pen tool: Basic (fixed), Pro (pressure/speed), Calligraphy (direction). */
  penType?: PenType;
  /** "cloud" applies to rectangles, ellipses, polygons and polylines. */
  lineStyle?: "solid" | "dashed" | "dotted" | "longDash" | "dashDot" | "cloud";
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
  /** What a drag over the sheet's words does: absent = highlight. */
  textMarkupKind?: Exclude<TextDragKind, "highlight">;
  /** Survey's Blend "Solid": highlights that cross stay one strength. */
  blendMode?: "uniform";
};
export type TextMarkPaint = { color: string; opacity: number };
/** The sheet-words tool's marks that draw a line instead of a band. */
export const TEXT_LINE_KINDS = ["underline", "strikeout", "squiggly"] as const;
export type TextLineKind = (typeof TEXT_LINE_KINDS)[number];
/** The kind when it draws a line of its own colour. */
export function textLineKind(kind: string | undefined): TextLineKind | undefined {
  return TEXT_LINE_KINDS.find((line) => line === kind);
}
export type EraserMode = "partial" | "entire";
/** `radiusPx` is half of Survey's Size: points on the paper, whatever the zoom. */
export type EraserSettings = { radiusPx: number; mode: EraserMode };
/** The Shapes group's tools. Each keeps its own style, as Survey's do. */
export const SHAPE_STYLE_TOOLS = [
  "shape-rect",
  "shape-ellipse",
  "shape-polygon",
  "shape-cloud",
  "shape-polyline",
  "shape-line",
  "shape-arrow",
  "measure-length",
  "measure-area",
  "measure-perimeter",
  "measure-angle",
  "measure-polylength",
  "measure-wall-area",
  "measure-volume",
] as const;
export type ShapeStyleTool = (typeof SHAPE_STYLE_TOOLS)[number];
export type StrokeStyleState = {
  pen: StrokeToolStyle;
  highlighter: StrokeToolStyle;
  /** The last colour and strength of each mark on the sheet's words. */
  textMarks: Record<TextMarkupKind, TextMarkPaint>;
  text: StrokeToolStyle;
  callout: StrokeToolStyle;
  shapes: Record<ShapeStyleTool, StrokeToolStyle>;
  eraser: EraserSettings;
};

export function isShapeStyleTool(tool: string): tool is ShapeStyleTool {
  return (SHAPE_STYLE_TOOLS as readonly string[]).includes(tool);
}

export const PEN_COLOR_PRESETS = ["#000000", "#ef4444", "#3b82f6", "#22c55e", "#f59e0b"] as const;
export const PEN_WIDTH_PRESETS = [2, 4, 8] as const;
export const HIGHLIGHTER_COLOR_PRESETS = ["#fde047", "#86efac", "#93c5fd", "#f9a8d4", "#fdba74"] as const;
export const HIGHLIGHTER_WIDTH_PRESETS = [8, 12, 20] as const;
export const ERASER_MIN_RADIUS_PX = 0.5;
export const ERASER_MAX_RADIUS_PX = 50;

export const DEFAULT_STROKE_STYLE_STATE: StrokeStyleState = {
  // Survey's first quick colours and widths, so a new pen draws the same in both apps.
  pen: { ...annotationDefaults.pen, lineStyle: "solid" },
  highlighter: { ...annotationDefaults.highlighter, lineStyle: "solid" },
  textMarks: Object.fromEntries(
    TEXT_MARKUP_KINDS.map((kind) => {
      const { color, opacity } = TEXT_MARKUP_DEFAULT_PAINT[kind];
      return [kind, { color, opacity: opacity / 100 }];
    }),
  ) as Record<TextMarkupKind, TextMarkPaint>,
  // Survey's text box: 16 pt words in a thin black box with no fill.
  text: {
    color: annotationDefaults.text.color,
    widthPx: annotationDefaults.text.fontSizePx,
    opacity: 1,
    lineStyle: "solid",
    textFormat: { borderColor: "#000000", borderWidth: 1.333 },
  },
  // Survey's callout: 14 pt slate words in the middle of a white box with a 2 pt red line.
  callout: {
    color: "#1e293b",
    widthPx: 18.667,
    opacity: 1,
    lineStyle: "solid",
    textFormat: {
      borderColor: "#ff0000", borderWidth: 2.667, fillColor: "#ffffff", fillOpacity: 0.9, verticalAlign: "middle",
    },
  },
  // Survey starts every shape at 2 pt red.
  // The Arrow ends in Survey's open arrow.
  shapes: Object.fromEntries(
    SHAPE_STYLE_TOOLS.map((tool) => [
      tool,
      {
        ...annotationDefaults.shape,
        lineStyle: "solid",
        ...(tool === "shape-arrow" ? { endArrowhead: "vShape" } : {}),
        // Survey's Cloud: 2.5 pt, bump 2.
        ...(tool === "shape-cloud" ? { ...annotationDefaults.cloud, lineStyle: "cloud", cloudIntensity: 2 } : {}),
      },
    ]),
  ) as Record<ShapeStyleTool, StrokeToolStyle>,
  // Survey's eraser is 20 across.
  eraser: { radiusPx: 10, mode: "partial" },
};

/**
 * The style a tool draws with: a shape tool's own, the highlighter's or the
 * text/callout tools', and the pen's for everything else.
 */
export function styleForTool(state: StrokeStyleState, tool: string): StrokeToolStyle {
  if (isShapeStyleTool(tool)) return state.shapes[tool];
  if (tool === "text-highlight") return textHighlightStyle(state);
  if (tool === "highlighter") return state.highlighter;
  if (tool === "callout") return state.callout;
  if (tool === "text") return state.text;
  return state.pen;
}

/** Each mark on the sheet's words wears its own paint, as in Survey. */
function textHighlightStyle(state: StrokeStyleState): StrokeToolStyle {
  return { ...state.highlighter, ...state.textMarks[textMarkOf(state.highlighter.textMarkupKind)] };
}

/** The mark whose paint a text tool shows: removing and redacting show Highlight's. */
export const textMarkOf = (kind: StrokeToolStyle["textMarkupKind"]): TextMarkupKind => textLineKind(kind) ?? "highlight";

const STORAGE_KEY = "walkthrough.viewer.strokeStyles.v1";

export type StrokeStyleStore = {
  getState: () => StrokeStyleState;
  subscribe: (listener: () => void) => () => void;
  setPenStyle: (patch: Partial<StrokeToolStyle>) => void;
  setHighlighterStyle: (patch: Partial<StrokeToolStyle>) => void;
  setTextStyle: (patch: Partial<StrokeToolStyle>) => void;
  setCalloutStyle: (patch: Partial<StrokeToolStyle>) => void;
  /** Sets the style of the tool styleForTool reads for it. */
  setToolStyle: (tool: string, patch: Partial<StrokeToolStyle>) => void;
  setTextMarkPaints: (paints: Partial<Record<TextMarkupKind, Partial<TextMarkPaint>>>) => void;
  previewToolOpacity: (tool: string, patch: Pick<Partial<StrokeToolStyle>, "opacity" | "fillOpacity"> | null) => void;
  setEraserSettings: (patch: Partial<EraserSettings>) => void;
};

export function createStrokeStyleStore(
  initial: StrokeStyleState = DEFAULT_STROKE_STYLE_STATE,
  persist?: (state: StrokeStyleState) => void,
): StrokeStyleStore {
  let state = sanitizeStrokeStyleState(initial);
  let snapshot = state;
  let preview: { tool: string; patch: Pick<Partial<StrokeToolStyle>, "opacity" | "fillOpacity"> } | null = null;
  const listeners = new Set<() => void>();
  const publish = () => {
    snapshot = state;
    if (preview) {
      const { tool, patch } = preview;
      if (isShapeStyleTool(tool)) {
        snapshot = { ...state, shapes: { ...state.shapes, [tool]: { ...state.shapes[tool], ...patch } } };
      } else if (tool === "text-highlight") {
        const kind = textMarkOf(state.highlighter.textMarkupKind);
        const opacity = patch.opacity ?? state.textMarks[kind].opacity;
        snapshot = { ...state, textMarks: { ...state.textMarks, [kind]: { ...state.textMarks[kind], opacity } } };
      } else {
        const key = tool === "highlighter" ? "highlighter" : "pen";
        snapshot = { ...state, [key]: { ...state[key], ...patch } };
      }
    }
    listeners.forEach((listener) => listener());
  };
  const update = (next: StrokeStyleState) => {
    state = next;
    persist?.(state);
    publish();
  };
  const store: StrokeStyleStore = {
    getState: () => snapshot,
    previewToolOpacity(tool, patch) {
      preview = patch ? { tool, patch } : null;
      publish();
    },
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
    setToolStyle(tool, patch) {
      if (isShapeStyleTool(tool)) {
        update({
          ...state,
          shapes: {
            ...state.shapes,
            [tool]: sanitizeToolStyle({ ...state.shapes[tool], ...patch }, DEFAULT_STROKE_STYLE_STATE.shapes[tool]),
          },
        });
      } else if (tool === "text-highlight") {
        const { color, opacity, ...rest } = patch;
        const kind = textMarkOf("textMarkupKind" in patch ? patch.textMarkupKind : state.highlighter.textMarkupKind);
        update({
          ...state,
          highlighter: sanitizeToolStyle({ ...state.highlighter, ...rest }, DEFAULT_STROKE_STYLE_STATE.highlighter),
          textMarks: withTextMarkPaints(state.textMarks, { [kind]: { color, opacity } }),
        });
      } else if (tool === "highlighter") {
        store.setHighlighterStyle(patch);
      } else if (tool === "callout") {
        store.setCalloutStyle(patch);
      } else if (tool === "text") {
        store.setTextStyle(patch);
      } else {
        store.setPenStyle(patch);
      }
    },
    setTextMarkPaints(paints) {
      update({ ...state, textMarks: withTextMarkPaints(state.textMarks, paints) });
    },
    setEraserSettings(patch) {
      update({ ...state, eraser: sanitizeEraserSettings({ ...state.eraser, ...patch }) });
    },
  };
  return store;
}

export function sanitizeStrokeStyleState(raw: unknown): StrokeStyleState {
  if (!raw || typeof raw !== "object") return DEFAULT_STROKE_STYLE_STATE;
  const state = raw as Partial<StrokeStyleState>;
  return {
    pen: sanitizeToolStyle(state.pen, DEFAULT_STROKE_STYLE_STATE.pen),
    highlighter: sanitizeToolStyle(state.highlighter, DEFAULT_STROKE_STYLE_STATE.highlighter),
    textMarks: sanitizeTextMarks(state),
    text: withBoxPaint(sanitizeToolStyle(state.text, DEFAULT_STROKE_STYLE_STATE.text), DEFAULT_STROKE_STYLE_STATE.text),
    callout: savedCalloutStyle(state.callout),
    shapes: Object.fromEntries(
      SHAPE_STYLE_TOOLS.map((tool) => [
        tool,
        state.shapes && typeof state.shapes === "object" && state.shapes[tool]
          ? sanitizeToolStyle(state.shapes[tool], DEFAULT_STROKE_STYLE_STATE.shapes[tool])
          : DEFAULT_STROKE_STYLE_STATE.shapes[tool],
      ]),
    ) as Record<ShapeStyleTool, StrokeToolStyle>,
    eraser: sanitizeEraserSettings(state.eraser),
  };
}

/** Styles saved before text boxes had a box of their own start with today's. */
function withBoxPaint(style: StrokeToolStyle, fallback: StrokeToolStyle): StrokeToolStyle {
  const { borderColor, borderOpacity, borderWidth, fillColor } = style.textFormat ?? {};
  if ([borderColor, borderOpacity, borderWidth, fillColor].some((value) => value !== undefined)) return style;
  return { ...style, textFormat: { ...fallback.textFormat, ...style.textFormat } };
}

function savedCalloutStyle(raw: Partial<StrokeToolStyle> | undefined): StrokeToolStyle {
  const fallback = DEFAULT_STROKE_STYLE_STATE.callout;
  const { color, fontSizePx } = annotationDefaults.text;
  // The old starting callout, never touched.
  if (!raw || (!raw.textFormat && raw.color === color && raw.widthPx === fontSizePx)) return fallback;
  return withBoxPaint(sanitizeToolStyle(raw, fallback), fallback);
}

const HEX_COLOR = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i;

function sanitizeToolStyle(
  raw: Partial<StrokeToolStyle> | undefined,
  fallback: StrokeToolStyle,
): StrokeToolStyle {
  return {
    color:
      typeof raw?.color === "string" && HEX_COLOR.test(raw.color)
        ? raw.color
        : fallback.color,
    widthPx:
      Number.isFinite(raw?.widthPx) && Number(raw?.widthPx) > 0 && Number(raw?.widthPx) <= 200
        ? Number(raw?.widthPx)
        : fallback.widthPx,
    opacity:
      Number.isFinite(raw?.opacity) && Number(raw?.opacity) >= MIN_STROKE_OPACITY && Number(raw?.opacity) <= 1
        ? Number(raw?.opacity)
        : fallback.opacity,
    // Calligraphy is no longer offered: a device that had it picked draws Basic.
    ...(raw?.penType === "pro" ? { penType: raw.penType } : {}),
    lineStyle:
      raw?.lineStyle === "dashed" ||
      raw?.lineStyle === "dotted" ||
      raw?.lineStyle === "longDash" ||
      raw?.lineStyle === "dashDot" ||
      raw?.lineStyle === "cloud"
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
    ...(Number.isFinite(raw?.fillOpacity) && Number(raw?.fillOpacity) >= 0 && Number(raw?.fillOpacity) <= 1
      ? { fillOpacity: Number(raw?.fillOpacity) }
      : {}),
    ...(Number.isInteger(raw?.cloudIntensity) && Number(raw?.cloudIntensity) >= 1 && Number(raw?.cloudIntensity) <= 20
      ? { cloudIntensity: Number(raw?.cloudIntensity) }
      : {}),
    ...(isHatchPattern(raw?.hatch) ? { hatch: raw.hatch } : {}),
    ...(raw?.curved === true ? { curved: true } : {}),
    ...sanitizeTextFormat(raw?.textFormat),
    ...(raw?.textMarkupKind === "redact" || raw?.textMarkupKind === "remove" || textLineKind(raw?.textMarkupKind)
      ? { textMarkupKind: raw?.textMarkupKind }
      : {}),
    ...(raw?.blendMode === "uniform" ? { blendMode: "uniform" as const } : {}),
  };
}

function sanitizeTextMarks(raw: Partial<StrokeStyleState> & { textLineColors?: Partial<Record<TextLineKind, unknown>> }) {
  return Object.fromEntries(
    TEXT_MARKUP_KINDS.map((kind) => {
      // Styles saved before Dec 2026 hold only the lines' colours, red until picked.
      const before = kind === "highlight" ? undefined : raw.textLineColors?.[kind];
      const saved = raw.textMarks?.[kind] ?? (before === "#ff0000" ? undefined : { color: before });
      return [kind, sanitizeTextMarkPaint(saved, kind)];
    }),
  ) as Record<TextMarkupKind, TextMarkPaint>;
}

function withTextMarkPaints(
  textMarks: StrokeStyleState["textMarks"],
  paints: Partial<Record<TextMarkupKind, Partial<TextMarkPaint>>>,
) {
  const next = { ...textMarks };
  for (const kind of TEXT_MARKUP_KINDS) {
    const { color = next[kind].color, opacity = next[kind].opacity } = paints[kind] ?? {};
    next[kind] = sanitizeTextMarkPaint({ color, opacity }, kind);
  }
  return next;
}

function sanitizeTextMarkPaint(raw: { color?: unknown; opacity?: unknown } | undefined, kind: TextMarkupKind): TextMarkPaint {
  const fallback = DEFAULT_STROKE_STYLE_STATE.textMarks[kind];
  const opacity = Number(raw?.opacity ?? Number.NaN);
  return {
    color: typeof raw?.color === "string" && HEX_COLOR.test(raw.color) ? raw.color : fallback.color,
    opacity: opacity >= MIN_STROKE_OPACITY && opacity <= 1 ? opacity : fallback.opacity,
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
      value.verticalAlign === "top" || value.verticalAlign === "middle" || value.verticalAlign === "bottom"
        ? value.verticalAlign
        : undefined,
    fontFamily: typeof value.fontFamily === "string" ? value.fontFamily : undefined,
    fillColor: typeof value.fillColor === "string" ? value.fillColor : undefined,
    borderColor:
      value.borderOpacity === 0
        ? "none"
        : typeof value.borderColor === "string"
          ? value.borderColor
          : undefined,
    borderWidth: typeof value.borderWidth === "number" ? value.borderWidth : undefined,
    fillOpacity: typeof value.fillOpacity === "number" ? value.fillOpacity : undefined,
    borderOpacity: typeof value.borderOpacity === "number" && value.borderOpacity > 0 ? value.borderOpacity : undefined,
    arrowheadStyle: typeof value.arrowheadStyle === "string" ? value.arrowheadStyle : undefined,
    lineStyle:
      value.lineStyle === "solid" ||
      value.lineStyle === "dashed" ||
      value.lineStyle === "dotted" ||
      value.lineStyle === "longDash" ||
      value.lineStyle === "dashDot" ||
      value.lineStyle === "cloud"
        ? value.lineStyle
        : undefined,
    cloudIntensity: typeof value.cloudIntensity === "number" ? value.cloudIntensity : undefined,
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
