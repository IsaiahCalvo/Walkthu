"use client";

// A tool's or a picked mark's settings on a phone: what the drawer shows and
// what each change does. The drawer itself is Survey's own (KAL-1064,
// survey-tool-drawer.tsx). Each row writes through the same store or event the
// desktop bar does, so what is saved does not change.

import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import type { HatchPattern } from "@/lib/markup-geometry/hatch";
import type { PenType } from "@/lib/markup-geometry/pen-types";
import { patchTextFormat, textBoxFrame, type TextFormat, type TextFormatPatch } from "@/lib/text-format";
import type { WalkthroughStrokeSelectionStyle, WalkthroughStrokeStylePatch } from "@/lib/walkthrough-events";
import { textAlignColumn, textAlignRowIsLive } from "@/vendor/survey-viewer/src/utils/textAlignGrid";
import { ptToPagePx, type ColourChange, type LineStyleOption } from "./markup-style-controls";
import { SheetRow, SheetSegmented, type SliderMeta } from "./phone-tool-sheet-controls";
import { takesEndings } from "./stroke-layer/shape-geometry";
import {
  getStrokeStyleStore,
  styleForTool,
  useStrokeStyles,
  type EraserSettings,
  type StrokeToolStyle,
} from "./stroke-layer/stroke-style-store";
import { SurveyToolSheet, useSurveyToolApi } from "./survey-tool-drawer";
import { ALIGNS, AlignGlyph, CALLOUT_LINE_STYLES, VERTICAL_ALIGNS } from "./text-tool-settings";
import { useTypedBoxRoom } from "./text-typing-store";

/** What the sheet shows for a tool or a picked mark. */
export type ToolSheetValues = {
  /** The tool id (pen, shape-rect, text, …), or the picked mark's tool. */
  tool: string;
  color: string;
  opacity: number;
  fillColor?: string;
  fillOpacity?: number;
  /** Stroke width, or a text tool's font size, in page px. Null = mixed. */
  widthPx: number | null;
  lineStyle?: LineStyleOption;
  cloudIntensity?: number;
  hatch?: HatchPattern;
  curved?: boolean;
  startArrowhead?: ArrowheadStyle;
  endArrowhead?: ArrowheadStyle;
  penType?: PenType | null;
  textFormat?: TextFormat;
  eraser?: EraserSettings;
  /** A picked mark that takes no opacity (a measurement) hides the row. */
  showOpacity?: boolean;
  /** A mark on the page's words has no line of its own to widen. */
  showWidth?: boolean;
  /** A measurement draws no cloud. */
  measure?: boolean;
  /** A picked measurement that takes endings (Polylength, Angle). */
  measureEnds?: boolean;
  /** Set on a pick of several: what the marks don't agree on (width says it with null). */
  mixed?: { paint?: boolean; lineStyle?: boolean; align?: boolean };
  /** False when a picked box is no taller than its words. */
  canMoveUpDown?: boolean;
};

export type ToolSheetPatch = {
  color?: string;
  opacity?: number;
  fillColor?: string;
  fillOpacity?: number;
  widthPx?: number;
  lineStyle?: LineStyleOption;
  cloudIntensity?: number;
  hatch?: HatchPattern | "none";
  curved?: boolean;
  startArrowhead?: ArrowheadStyle;
  endArrowhead?: ArrowheadStyle;
  penType?: PenType;
};

export type ToolSheetBinding = {
  values: ToolSheetValues;
  /** One change. A slider's drag sends `preview` per move and `commit` once. */
  set: (patch: ToolSheetPatch, meta?: SliderMeta) => void;
  setText: (patch: TextFormatPatch, meta?: SliderMeta) => void;
  setEraser?: (patch: Partial<EraserSettings>) => void;
};

export type ToolSheetTab = "shape" | "text";

/** The sheet's layout family for a tool. */
export type ToolSheetKind = "eraser" | "text" | "stroke" | "line" | "polyline" | "shape";

const FILLABLE = new Set(["shape-rect", "shape-ellipse", "shape-polygon", "shape-cloud", "measure-area", "measure-perimeter", "measure-wall-area", "measure-volume"]);
const CLOUDABLE = new Set(["shape-rect", "shape-ellipse", "shape-polygon", "shape-cloud", "shape-polyline"]);
export const ERASER_SIZES = [1, 4, 8, 12, 16, 24, 32, 48, 64, 80, 100] as const;
export function toolSheetKind(tool: string): ToolSheetKind {
  if (tool === "eraser") return "eraser";
  if (tool === "text" || tool === "callout") return "text";
  if (tool === "pen" || tool === "highlighter") return "stroke";
  if (tool === "shape-polyline" || tool === "measure-perimeter" || tool === "measure-polylength") return "polyline";
  if (tool === "shape-line" || tool === "shape-arrow" || tool === "measure-length" || tool === "measure-angle") return "line";
  return "shape";
}

/** Whether a tool's sheet has Fill / Border tabs on its Color line. */
export function toolSheetHasFill(tool: string): boolean {
  return FILLABLE.has(tool) || tool === "text" || tool === "callout";
}

/** The line styles the Style row offers a tool. */
export function toolSheetLineStyles(tool: string, measure = false): LineStyleOption[] {
  if (tool === "callout") return [...CALLOUT_LINE_STYLES];
  const base: LineStyleOption[] = ["solid", "dashed", "dotted", "longDash", "dashDot"];
  const cloud = !measure && (CLOUDABLE.has(tool) || tool === "text");
  return cloud ? [...base, "cloud"] : base;
}

export const boxKind = (tool: string) => (tool === "callout" ? "callout" : "text");

/** A width on a box with no border asks for one, as on the desktop bar. */
export function boxBorderWidthPatch(values: ToolSheetValues, pt: number): TextFormatPatch {
  const format = values.textFormat;
  const { border } = textBoxFrame(boxKind(values.tool), values.color, format);
  return {
    borderWidth: ptToPagePx(pt),
    ...(border ? {} : { borderColor: format?.borderColor ?? values.color, borderOpacity: 1 }),
  };
}

/** The Align and Vertical rows, on the Text side and the typing strip's sheet. */
export function TextAlignRows({ binding }: { binding: ToolSheetBinding }) {
  const typedRoom = useTypedBoxRoom();
  const { values, setText } = binding;
  const format = values.textFormat;
  return (
    <>
      <SheetRow label="Align">
        <SheetSegmented
          ariaLabel="Text alignment"
          value={values.mixed?.align ? null : (textAlignColumn(format?.textAlign) as "left" | "center" | "right")}
          options={ALIGNS.map((option) => ({
            value: option.value,
            ariaLabel: option.label,
            preview: <AlignGlyph d={option.d} size={22} />,
          }))}
          onChange={(textAlign) => setText({ textAlign })}
        />
      </SheetRow>
      <SheetRow label="Vertical">
        <SheetSegmented
          ariaLabel="Vertical text alignment"
          value={values.mixed?.align ? null : (format?.verticalAlign ?? "top")}
          options={VERTICAL_ALIGNS.map((option) => ({
            value: option.value,
            ariaLabel: option.label,
            disabled: !textAlignRowIsLive(option.value, {
              verticalAlign: format?.verticalAlign,
              canMoveUpDown: typedRoom ?? values.canMoveUpDown,
            }),
            preview: <AlignGlyph d={option.d} size={22} />,
          }))}
          onChange={(verticalAlign) => setText({ verticalAlign })}
        />
      </SheetRow>
    </>
  );
}

/** A picked colour on a text box's or callout's own box. */
export function boxColourPatch(change: ColourChange): TextFormatPatch {
  const text: TextFormatPatch = {};
  if (change.color) text.borderColor = change.color.toLowerCase();
  if (change.opacity !== undefined) text.borderOpacity = change.opacity;
  if (change.fillColor !== undefined) text.fillColor = change.fillColor === "none" ? "transparent" : change.fillColor.toLowerCase();
  if (change.fillOpacity !== undefined) text.fillOpacity = change.fillOpacity;
  return text;
}

/** A tool's or a picked mark's whole drawer: Survey's own, on Walkthru's settings. */
export function PhoneToolSheet({
  binding,
  testId = "tool-settings-sheet",
  ...sheet
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  binding: ToolSheetBinding;
  tab: ToolSheetTab;
  onTab: (tab: ToolSheetTab) => void;
  testId?: string;
}) {
  return <SurveyToolSheet {...sheet} testId={testId} api={useSurveyToolApi(binding, sheet.title)} />;
}

/** Split a sheet change into the opacity preview and the saved change. */
function savedPatch(patch: ToolSheetPatch): Partial<StrokeToolStyle> {
  const { hatch, ...rest } = patch;
  const next: Partial<StrokeToolStyle> = { ...rest };
  if (hatch !== undefined) next.hatch = hatch === "none" ? undefined : hatch;
  return next;
}

/** The armed tool's settings, read from and written to the tool style store. */
export function useArmedToolSheetBinding(tool: string): ToolSheetBinding {
  const styles = useStrokeStyles();
  const store = getStrokeStyleStore();
  if (tool === "eraser") {
    return {
      values: { tool, color: "#000000", opacity: 1, widthPx: null, eraser: styles.eraser },
      set: () => {},
      setText: () => {},
      setEraser: (patch) => store.setEraserSettings(patch),
    };
  }
  const style = styleForTool(styles, tool);
  return {
    values: {
      tool,
      color: style.color,
      opacity: style.opacity,
      fillColor: style.fillColor,
      fillOpacity: style.fillOpacity,
      widthPx: style.widthPx,
      lineStyle: style.lineStyle,
      cloudIntensity: style.cloudIntensity,
      hatch: style.hatch,
      curved: style.curved,
      startArrowhead: style.startArrowhead,
      endArrowhead: style.endArrowhead,
      penType: tool === "pen" || tool === "highlighter" ? style.penType ?? "basic" : undefined,
      textFormat: style.textFormat,
      measure: tool.startsWith("measure-"),
    },
    set: (patch, meta) => {
      if (meta?.phase === "preview" && patch.color === undefined && patch.fillColor === undefined) {
        const preview: Pick<Partial<StrokeToolStyle>, "opacity" | "fillOpacity"> = {};
        if (patch.opacity !== undefined) preview.opacity = patch.opacity;
        if (patch.fillOpacity !== undefined) preview.fillOpacity = patch.fillOpacity;
        store.previewToolOpacity(tool, preview);
        return;
      }
      if (meta?.phase === "commit") store.previewToolOpacity(tool, null);
      store.setToolStyle(tool, savedPatch(patch));
    },
    setText: (patch, meta) => {
      if (meta?.phase === "preview") return;
      store.setToolStyle(tool, { textFormat: patchTextFormat(style.textFormat, patch) });
    },
  };
}

/**
 * A picked mark's settings. Every change goes out as one style request (the
 * desktop bar's own event); a drag shows as it goes and saves once, on release.
 */
export function pickedToolSheetBinding(
  style: WalkthroughStrokeSelectionStyle,
  tool: string,
  apply: (patch: WalkthroughStrokeStylePatch, meta?: SliderMeta) => void,
  showOpacity: boolean,
): ToolSheetBinding {
  const isText = Boolean(style.textKind);
  return {
    values: {
      tool,
      color: style.color,
      opacity: style.opacity ?? 1,
      fillColor: style.fillColor,
      fillOpacity: style.fillOpacity,
      widthPx: isText ? style.fontSizePx ?? style.widthPx : style.widthPx,
      lineStyle: style.lineStyle,
      cloudIntensity: style.cloudIntensity,
      hatch: style.hatch === "none" ? undefined : style.hatch,
      curved: style.curved,
      startArrowhead: style.startArrowhead,
      endArrowhead: style.endArrowhead,
      penType: style.shapeKind || isText ? undefined : style.penType ?? undefined,
      textFormat: style.textFormat,
      canMoveUpDown: style.canMoveUpDown,
      ...(style.alignMixed ? { mixed: { align: true } } : {}),
      measure: style.measure,
      measureEnds: Boolean(style.measure) && takesEndings(style.shapeKind, style.measureKind),
      showOpacity,
    },
    set: (patch, meta) => {
      const { widthPx, ...rest } = patch;
      const next: WalkthroughStrokeStylePatch = { ...rest };
      if (widthPx !== undefined) {
        if (isText) next.fontSizePx = widthPx;
        else next.widthPx = widthPx;
      }
      apply(next, meta);
    },
    setText: (patch, meta) => apply({ textFormat: patch }, meta),
  };
}
