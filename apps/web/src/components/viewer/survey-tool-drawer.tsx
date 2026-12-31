"use client";

// A tool's settings drawer on a phone (KAL-1064): Survey's own
// (vendor/survey-viewer/src/mobile/ToolDrawer.jsx), run as it is. Survey's
// drawer reads and writes an `api`; this file turns Walkthru's binding into
// one, so what each row saves is Walkthru's own. A row is changed in Survey.

import { useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { PhoneSheet } from "@/components/phone-sheet";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import type { HatchPattern } from "@/lib/markup-geometry/hatch";
import type { PenType } from "@/lib/markup-geometry/pen-types";
import { textBoxFrame, textFont, type TextFormat, type TextFormatPatch } from "@/lib/text-format";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import ToolDrawer, {
  toolDrawerClass,
  toolSettings,
  useToolDrawer,
} from "@/vendor/survey-viewer/src/mobile/ToolDrawer.jsx";
import { useDockPress } from "@/vendor/survey-viewer/src/mobile/useDockPress.js";
import { composeTextColor, splitTextColor } from "@/vendor/survey-viewer/src/utils/textColorOpacity.js";
import "@/vendor/survey-viewer/src/mobile/phoneDrawers.css";
import { COUNTER_SIZE_MAX, COUNTER_SIZE_MIN } from "@/vendor/survey-viewer/src/utils/annotationSize";
import { useCounterSettings } from "./counter/counter-settings";
import { pagePxToPt, ptToPagePx, type ColourChange, type ColourChangeMeta, type LineStyleOption } from "./markup-style-controls";
import {
  boxBorderWidthPatch,
  boxKind,
  toolSheetHasFill,
  toolSheetKind,
  toolSheetLineStyles,
  type ToolSheetBinding,
  type ToolSheetPatch,
  type ToolSheetTab,
} from "./phone-tool-sheet";
import { DEFAULT_FILL_OPACITY } from "./stroke-layer/shape-geometry";
import { ERASER_MAX_RADIUS_PX, ERASER_MIN_RADIUS_PX } from "./stroke-layer/stroke-style-store";
import { MIN_STROKE_OPACITY } from "./suite-opacity";
import { useTypedBoxRoom } from "./text-typing-store";

/** Survey's name for the shape each of Walkthru's tools draws. */
const SURVEY_TOOL: Record<string, string> = {
  "shape-rect": "rect",
  "shape-cloud": "rect",
  "shape-ellipse": "ellipse",
  "shape-polygon": "polygon",
  "shape-polyline": "polyline",
  "shape-line": "line",
  "shape-arrow": "arrow",
  "measure-length": "line",
  "measure-angle": "line",
  "measure-polylength": "polyline",
  "measure-perimeter": "polygon",
  "measure-area": "polygon",
  "measure-wall-area": "polygon",
  "measure-volume": "polygon",
};

const MEASURES: Record<string, string> = {
  "measure-length": "length",
  "measure-angle": "angle",
  "measure-polylength": "polylength",
  "measure-perimeter": "perimeter",
  "measure-area": "area",
  "measure-wall-area": "wallArea",
  "measure-volume": "volume",
};

const ENDS_TOOLS = new Set(["shape-line", "shape-arrow", "shape-polyline"]);
const MAX_WIDTH_PT = 150;

/** Survey's phases: `settle` is the color of a drag whose opacity comes next. */
type SurveyMeta = { phase?: "preview" | "settle" | "commit" };
type Typed = { value: string };
type TextChange = Partial<{
  fontColor: string;
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  textAlign: TextFormat["textAlign"];
  verticalAlign: TextFormat["verticalAlign"];
}>;

const oneDecimal = (value: number) => Math.round(value * 10) / 10;
const isPaint = (color?: string) => Boolean(color && color !== "none" && color !== "transparent");

type Change = { patch?: ToolSheetPatch; text?: TextFormatPatch };

/**
 * A picked color is told in two calls, the color and then its opacity. They
 * go out as one change, so one press is one step to undo.
 */
function joinCalls<T extends object>() {
  let held: { change: T; base: T; meta?: SurveyMeta } | null = null;
  /** `base` is what the change needs beside it, unless another call of the same press has said it. */
  return (send: (change: T, meta?: ColourChangeMeta) => void, change: T, meta?: SurveyMeta, base?: T) => {
    const first = !held;
    held = { change: { ...held?.change, ...change }, base: { ...held?.base, ...base } as T, meta };
    if (!first) return;
    queueMicrotask(() => {
      const last = held!;
      held = null;
      const whole = { ...last.base, ...last.change };
      if (Object.keys(whole).length) send(whole, savedPhase(last.meta));
    });
  };
}

function joinedChanges() {
  const patches = joinCalls<ToolSheetPatch>();
  const texts = joinCalls<TextFormatPatch>();
  return (to: ToolSheetBinding, { patch, text }: Change, meta?: SurveyMeta, base: Change = {}) => {
    if (patch) patches(to.set, patch, meta, base.patch);
    if (text) texts(to.setText, text, meta, base.text);
  };
}

function savedPhase(meta?: SurveyMeta): ColourChangeMeta | undefined {
  return meta?.phase ? { phase: meta.phase === "preview" ? "preview" : "commit" } : undefined;
}

/** What Survey's drawer reads and writes, from Walkthru's own settings. */
export function useSurveyToolApi(binding: ToolSheetBinding, title: string) {
  const { values, set, setText, setEraser } = binding;
  const hatchOn = useWebFeatureOn("hatch-fill");
  const curveOn = useWebFeatureOn("spline-polyline");
  const typedRoom = useTypedBoxRoom();
  const [join] = useState(joinedChanges);
  // A size that is still sliding or being typed: shown at once, saved on release.
  const [draft, setDraft] = useState<string | null>(null);
  const [draftFor, setDraftFor] = useState(values.tool);
  if (draftFor !== values.tool) {
    setDraftFor(values.tool);
    setDraft(null);
  }

  const kind = toolSheetKind(values.tool);
  const isText = kind === "text";
  const isEraser = kind === "eraser";
  const format = values.textFormat;
  const frame = isText ? textBoxFrame(boxKind(values.tool), values.color, format) : null;
  const filled = isPaint(values.fillColor);
  const lineStyle: LineStyleOption = isText
    ? format?.lineStyle ?? "solid"
    : values.tool === "shape-cloud" ? "cloud" : values.lineStyle ?? "solid";
  const widthPt = isText
    ? pagePxToPt(format?.borderWidth ?? 1)
    : values.widthPx === null ? null : pagePxToPt(values.widthPx);
  const eraserSize = Math.round((values.eraser?.radiusPx ?? 10) * 2);

  const stroke = frame
    ? { color: frame.border?.color ?? format?.borderColor ?? values.color, opacity: frame.border?.opacity ?? 0 }
    : { color: values.color, opacity: values.opacity };
  const fill = frame
    ? { color: frame.fill?.color ?? "#ffffff", opacity: frame.fill?.opacity ?? 0 }
    : { color: filled ? values.fillColor! : "#ffffff", opacity: filled ? values.fillOpacity ?? DEFAULT_FILL_OPACITY : 0 };
  const strokeChange = (color?: string, opacity?: number): Change => frame
    ? { text: { ...(color ? { borderColor: color } : {}), ...(opacity === undefined ? {} : { borderOpacity: opacity }) } }
    : { patch: { ...(color ? { color } : {}), ...(opacity === undefined ? {} : { opacity }) } };
  const fillChange = (color?: string, opacity?: number): Change => frame
    ? { text: { ...(color ? { fillColor: color } : {}), ...(opacity === undefined ? {} : { fillOpacity: opacity }) } }
    : { patch: { ...(color ? { fillColor: color } : {}), ...(opacity === undefined ? {} : { fillOpacity: opacity }) } };
  // A paint at 0% shows nothing, so picking its color brings it back.
  const back = (opacity: number, meta?: SurveyMeta) => (!meta && !opacity ? 1 : undefined);

  const saveWidth = (typed: string) => {
    setDraft(null);
    const next = Number.parseFloat(typed);
    if (!Number.isFinite(next) || (widthPt !== null && oneDecimal(widthPt) === next)) return;
    const width = Math.min(MAX_WIDTH_PT, Math.max(1, next));
    if (isText) setText(boxBorderWidthPatch(values, width));
    else set({ widthPx: ptToPagePx(width) });
  };
  const saveEraser = (typed: string) => {
    setDraft(null);
    const next = Number.parseFloat(typed);
    if (!Number.isFinite(next)) return;
    setEraser?.({ radiusPx: Math.min(ERASER_MAX_RADIUS_PX, Math.max(ERASER_MIN_RADIUS_PX, next / 2)) });
  };

  const styles = toolSheetLineStyles(values.tool, values.measure);
  const hasEnds = (values.measure ? values.measureEnds : ENDS_TOOLS.has(values.tool)) && (!values.mixed || values.endArrowhead);
  const hasCurve = curveOn && !values.mixed && (values.tool === "shape-polyline" || values.tool === "measure-polylength");
  const hasHatch = hatchOn && !isText && toolSheetHasFill(values.tool) && !values.measure && !values.mixed;
  const alignMixed = Boolean(values.mixed?.align);
  const canMoveUpDown = typedRoom ?? values.canMoveUpDown;

  const api = {
    activeTool: SURVEY_TOOL[values.tool] ?? values.tool,
    selectionCount: 0,
    selectionCapabilities: { width: values.showWidth !== false, lineStyle: true },
    selectionMixed: { width: !isText && values.widthPx === null, lineStyle: Boolean(values.mixed?.lineStyle) },

    strokeColor: stroke.color,
    strokeOpacity: stroke.opacity * 100,
    handleStrokeColorChange: (color: string, meta?: SurveyMeta) =>
      join(binding, strokeChange(color.toLowerCase(), back(stroke.opacity, meta)), meta),
    // Taking marks off and redacting leave no mark to see through.
    ...(values.showOpacity === false && !isText ? {} : {
      handleStrokeOpacityChange: (percent: number, meta?: SurveyMeta) =>
        join(binding, strokeChange(undefined, percent / 100), meta, frame ? strokeChange(stroke.color) : {}),
    }),
    ...(toolSheetHasFill(values.tool) ? {
      fillColor: fill.color,
      fillOpacity: fill.opacity * 100,
      handleFillColorChange: (color: string, meta?: SurveyMeta) =>
        join(binding, fillChange(color.toLowerCase(), back(fill.opacity, meta)), meta),
      ...(values.showOpacity === false && !isText ? {} : {
        handleFillOpacityChange: (percent: number, meta?: SurveyMeta) =>
          join(binding, fillChange(undefined, percent / 100), meta, frame || !filled ? fillChange(fill.color) : {}),
      }),
    } : {}),

    strokeWidthInputValue: draft ?? (widthPt === null ? "" : String(oneDecimal(widthPt))),
    handleStrokeWidthInputChange: ({ target }: { target: Typed }) => setDraft(target.value),
    handleStrokeWidthInputBlur: ({ currentTarget }: { currentTarget: Typed }) => saveWidth(currentTarget.value),

    lineBorderStyle: lineStyle,
    supportsCloudStyle: styles.includes("cloud"),
    setLineBorderStyle: (next: LineStyleOption) => {
      if (!isText) set({ lineStyle: next });
      else setText({ lineStyle: next, ...(next === "cloud" && !format?.cloudIntensity ? { cloudIntensity: DEFAULT_CLOUD_INTENSITY } : {}) });
    },
    cloudIntensity: (isText ? format?.cloudIntensity : values.cloudIntensity) ?? DEFAULT_CLOUD_INTENSITY,
    setCloudIntensity: (cloudIntensity: number) => {
      if (isText) setText({ cloudIntensity });
      else set({ cloudIntensity });
    },

    ...(values.tool === "callout" ? {
      arrowheadStyle: format?.arrowheadStyle ?? "solidTriangle",
      setArrowheadStyle: (arrowheadStyle: ArrowheadStyle) => setText({ arrowheadStyle }),
    } : {}),

    ...(isEraser ? {
      eraserMode: values.eraser?.mode ?? "partial",
      setEraserMode: (mode: "partial" | "entire") => setEraser?.({ mode }),
      eraserSizeInputValue: draft ?? eraserSize,
      handleEraserSizeInputChange: ({ target }: { target: Typed }) => setDraft(target.value),
      handleEraserSizeInputBlur: ({ currentTarget }: { currentTarget: Typed }) => saveEraser(currentTarget.value),
    } : {}),

    ...(isText ? {
      textStyleDefaults: {
        fontColor: composeTextColor(values.color, values.opacity),
        fontFamily: textFont(format).value,
        fontSize: values.widthPx === null ? null : oneDecimal(pagePxToPt(values.widthPx)),
        bold: Boolean(format?.bold),
        italic: Boolean(format?.italic),
        underline: Boolean(format?.underline),
        strike: Boolean(format?.strike),
        textAlign: alignMixed ? null : format?.textAlign ?? "left",
        verticalAlign: alignMixed ? null : format?.verticalAlign ?? "top",
        canMoveUpDown,
      },
      onTextStyleDefaultsChange: (_next: unknown, meta: SurveyMeta | undefined, change: TextChange) => {
        const { fontColor, fontSize, ...words } = change;
        if (fontColor !== undefined) {
          const { hex, opacity } = splitTextColor(fontColor) as { hex: string; opacity: number };
          join(binding, {
            patch: {
              ...(hex.toLowerCase() === values.color.toLowerCase() ? {} : { color: hex.toLowerCase() }),
              ...(opacity === values.opacity ? {} : { opacity }),
            },
          }, meta);
        }
        if (fontSize !== undefined) set({ widthPx: ptToPagePx(fontSize) });
        if (Object.keys(words).length) setText(words as TextFormatPatch, savedPhase(meta));
      },
    } : {}),

    host: {
      title,
      measure: MEASURES[values.tool] ?? null,
      cloudOnly: values.tool === "shape-cloud",
      maxWidth: MAX_WIDTH_PT,
      minOpacity: isText ? 0 : MIN_STROKE_OPACITY,
      ...(values.penType === undefined ? {} : {
        penType: { value: values.penType, onPick: (penType: PenType) => set({ penType }) },
      }),
      ...(hasHatch ? {
        hatch: { value: values.hatch ?? "none", onPick: (hatch: HatchPattern | "none") => set({ hatch }) },
      } : {}),
      ...(hasCurve ? { curve: { on: Boolean(values.curved), set: (curved: boolean) => set({ curved }) } } : {}),
      ...(hasEnds ? {
        endings: {
          start: values.startArrowhead ?? "none",
          end: values.endArrowhead ?? "none",
          pick: (side: "start" | "end", style: ArrowheadStyle) => set(side === "start" ? { startArrowhead: style } : { endArrowhead: style }),
        },
      } : {}),
    },
  };
  return api;
}

/** The drawer in Walkthru's phone sheet, which owns the card, its slide, swipe, Back and focus. */
export function SurveyToolSheet({
  open,
  onClose,
  title,
  api,
  tab,
  onTab,
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  api: { activeTool: string } & Record<string, unknown>;
  tab?: ToolSheetTab;
  onTab?: (tab: ToolSheetTab) => void;
  testId?: string;
}): ReactNode {
  const own = useToolDrawer();
  const drawer = { ...own, tab: tab ?? own.tab, setTab: onTab ?? own.setTab };
  const { setColorSection, setColorPicker, setCountsOpen } = drawer;
  // It opens on the border, the paint the strip's swatch and width act on (a counter's on its pin).
  const [wasOpen, setWasOpen] = useState<boolean | null>(null);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setColorSection(api.activeTool === "counter" ? "fill" : "stroke");
      setColorPicker(null);
      setCountsOpen(false);
    }
  }
  useDockPress(open, onClose, false);
  const tool = api.activeTool;
  const settings = toolSettings(api, tool, drawer);
  // Escape in the color picker or the counts goes back to the drawer, as in Survey.
  const goBack = (event: ReactKeyboardEvent) => {
    if (event.key !== "Escape" || (!drawer.colorPicker && !drawer.countsOpen)) return;
    event.preventDefault();
    event.stopPropagation();
    setColorPicker(null);
    setCountsOpen(false);
  };
  return (
    <PhoneSheet
      open={open}
      onClose={onClose}
      label={`${title} settings`}
      card={toolDrawerClass(tool, drawer, settings)}
      cardProps={{ onKeyDownCapture: goBack }}
      testId={testId}
    >
      <ToolDrawer api={api} tool={tool} drawer={drawer} settings={settings} onClose={onClose} />
    </PhoneSheet>
  );
}

/** The Counter's drawer: the pin and number colors, the size, and every count. */
export function CounterToolSheet({
  open,
  onClose,
  ...counter
}: { open: boolean; onClose: () => void } & Parameters<typeof useCounterSettings>[0]) {
  const { pinColor, pinOpacity, numberColor, recolour, sizePt, setSize, series, dialog } = useCounterSettings(counter);
  const [draft, setDraft] = useState<string | null>(null);
  const [join] = useState(() => joinCalls<ColourChange>());
  const api = {
    ...series,
    activeTool: "counter",
    selectionCount: 0,
    fillColor: pinColor,
    fillOpacity: pinOpacity * 100,
    strokeColor: numberColor,
    strokeOpacity: 100,
    handleFillColorChange: (color: string, meta?: SurveyMeta) =>
      join(recolour, { fillColor: color.toLowerCase(), ...(!meta && !pinOpacity ? { fillOpacity: 1 } : {}) }, meta),
    handleFillOpacityChange: (percent: number, meta?: SurveyMeta) => join(recolour, { fillOpacity: percent / 100 }, meta),
    // The number is always solid.
    handleStrokeColorChange: (color: string, meta?: SurveyMeta) => join(recolour, { color: color.toLowerCase() }, meta),
    strokeWidthInputValue: draft ?? String(sizePt),
    handleStrokeWidthInputChange: ({ target }: { target: Typed }) => setDraft(target.value),
    handleStrokeWidthInputBlur: ({ currentTarget }: { currentTarget: Typed }) => {
      setDraft(null);
      const next = Math.round(Number.parseFloat(currentTarget.value));
      if (Number.isFinite(next) && next !== sizePt) setSize(Math.min(COUNTER_SIZE_MAX, Math.max(COUNTER_SIZE_MIN, next)));
    },
    host: { title: "Counter" },
  };
  return (
    <>
      <SurveyToolSheet open={open} onClose={onClose} title="Counter" api={api} testId="tool-settings-sheet" />
      {dialog}
    </>
  );
}
