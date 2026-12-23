"use client";

// The phone "<Tool>" settings sheet, as Survey's (src/mobile/
// MobilePdfViewerChrome.jsx MobileActiveToolProperties, the sheet the strip's
// "…" opens, and MobileToolSheetControls.jsx). One panel for every tool and
// for a picked mark: the title is the tool's name and nothing else (no close
// X: a tap outside or a swipe down closes it), a strip of paper shows what
// the tool will draw, then:
//   Shape side  The Pen's three pen tiles first; Color (Fill / Border tabs
//               on a shape that can be filled), the colour circles and the
//               custom cell, Opacity; Width with its typed value, Style,
//               Bump, Curve, Hatch; the line's Endings (Start / End).
//   Text side   Color with its Opacity, Font, Style (B / I / U / S), Size, Align, Vertical.
//   Eraser      Mode, Size.
// Nothing opens a list outside the sheet. Each row writes through the same
// store or event the desktop bar does, so what is saved does not change.

import { useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PhoneSheet } from "@/components/phone-sheet";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import { HATCH_PATTERNS, type HatchPattern } from "@/lib/markup-geometry/hatch";
import type { PenType } from "@/lib/markup-geometry/pen-types";
import {
  TEXT_FONTS,
  TEXT_FONT_SIZE_PRESETS,
  patchTextFormat,
  textBoxFrame,
  textFont,
  type TextFormat,
  type TextFormatPatch,
} from "@/lib/text-format";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import {
  ENDING_GRID,
  ENDING_NAMES,
  ENDING_QUICK_FIXED,
  LINE_STYLE_LABELS,
  LineEndsSample,
  ColourPickerSheet,
  MARKUP_WIDTHS,
  PillChevron,
  PillLineSample,
  pagePxToPt,
  ptToPagePx,
  type ColourChange,
  type LineStyleOption,
} from "./markup-style-controls";
import { MaskedToolIcon } from "./masked-tool-icon";
import { PenTypeTiles } from "./pen-type-picker";
import {
  SHEET_COLORS,
  SheetOpacitySlider,
  SheetPreview,
  SheetRow,
  SheetScaleSlider,
  SheetSection,
  SheetSegmented,
  SheetSizeField,
  SheetSwatchRow,
  type SheetPreviewProps,
  type SliderMeta,
} from "./phone-tool-sheet-controls";
import {
  ERASER_MAX_RADIUS_PX,
  ERASER_MIN_RADIUS_PX,
  getStrokeStyleStore,
  styleForTool,
  useStrokeStyles,
  type EraserSettings,
  type StrokeToolStyle,
} from "./stroke-layer/stroke-style-store";
import type { WalkthroughStrokeSelectionStyle, WalkthroughStrokeStylePatch } from "@/lib/walkthrough-events";
import { DEFAULT_FILL_OPACITY } from "./stroke-layer/shape-geometry";
import { MIN_STROKE_OPACITY } from "./suite-opacity";
import { ALIGNS, AlignGlyph, CALLOUT_LINE_STYLES, FLAGS, VERTICAL_ALIGNS } from "./text-tool-settings";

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
  textMarkupKind?: "underline" | "strikeout" | "squiggly";
  eraser?: EraserSettings;
  /** A picked mark that takes no opacity (a measurement) hides the row. */
  showOpacity?: boolean;
  /** A measurement draws no cloud. */
  measure?: boolean;
  /** Set on a pick of several: what the marks don't agree on (width says it with null). */
  mixed?: { paint?: boolean; lineStyle?: boolean };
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
  textMarkupKind?: "highlight" | "underline" | "strikeout" | "squiggly";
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
export type ToolSheetKind = "eraser" | "text" | "text-highlight" | "stroke" | "line" | "polyline" | "shape";

const FILLABLE = new Set(["shape-rect", "shape-ellipse", "shape-polygon", "shape-cloud", "measure-area", "measure-perimeter"]);
const CLOUDABLE = new Set(["shape-rect", "shape-ellipse", "shape-polygon", "shape-cloud", "shape-polyline"]);
const ENDS_TOOLS = new Set(["shape-line", "shape-arrow", "shape-polyline"]);
export const ERASER_SIZES = [1, 4, 8, 12, 16, 24, 32, 48, 64, 80, 100] as const;
const CLOUD_BUMP_STOPS = Array.from({ length: 20 }, (_, index) => index + 1);
const FONT_SHORT_NAMES: Record<string, string> = { "Times New Roman": "Times", "Courier New": "Courier" };
export function toolSheetKind(tool: string): ToolSheetKind {
  if (tool === "eraser") return "eraser";
  if (tool === "text" || tool === "callout") return "text";
  if (tool === "text-highlight") return "text-highlight";
  if (tool === "pen" || tool === "highlighter") return "stroke";
  if (tool === "shape-polyline" || tool === "measure-perimeter") return "polyline";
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

/** What the preview strip draws for these values, widths in points. */
export function sheetPreviewFor(values: ToolSheetValues, tab: ToolSheetTab): SheetPreviewProps {
  const kind = toolSheetKind(values.tool);
  const widthPt = values.widthPx === null ? 2 : pagePxToPt(values.widthPx);
  if (kind === "eraser") return { kind: "eraser", width: (values.eraser?.radiusPx ?? 10) * 2 };
  if (kind === "text") {
    const format = values.textFormat;
    if (tab === "text") {
      const text: CSSProperties = {
        color: values.color,
        opacity: values.opacity,
        fontFamily: textFont(format).css,
        fontSize: Math.min(28, Math.max(10, widthPt)),
        fontWeight: format?.bold ? 700 : 400,
        fontStyle: format?.italic ? "italic" : "normal",
        textDecoration: [format?.underline ? "underline" : "", format?.strike ? "line-through" : ""].filter(Boolean).join(" ") || "none",
      };
      return { kind: "text", text };
    }
    const frame = textBoxFrame(boxKind(values.tool), values.color, format);
    return {
      kind: "shape",
      shape: "rect",
      stroke: frame.border?.color ?? values.color,
      opacity: frame.border?.opacity ?? 0,
      fill: frame.fill?.color ?? "none",
      fillOpacity: frame.fill?.opacity ?? 0,
      width: pagePxToPt(frame.linePx),
      lineStyle: format?.lineStyle,
    };
  }
  if (kind === "text-highlight") {
    return { kind: "stroke", stroke: values.color, opacity: values.opacity, width: 14 };
  }
  if (kind === "shape") {
    const shape = values.tool === "shape-ellipse" ? "ellipse" : values.tool === "shape-polygon" || values.tool === "measure-area" ? "polygon" : "rect";
    const filled = values.fillColor && values.fillColor !== "none" && values.fillColor !== "transparent";
    return {
      kind: "shape",
      shape,
      stroke: values.color,
      opacity: values.opacity,
      fill: filled ? values.fillColor : "none",
      fillOpacity: values.fillOpacity ?? DEFAULT_FILL_OPACITY,
      width: widthPt,
      lineStyle: values.tool === "shape-cloud" ? "cloud" : values.lineStyle,
    };
  }
  return {
    kind,
    stroke: values.color,
    opacity: values.opacity,
    width: widthPt,
    lineStyle: values.lineStyle,
    arrowhead: kind === "line" && (values.tool === "shape-arrow" || (values.endArrowhead ?? "none") !== "none"),
  };
}

function HatchSample({ pattern }: { pattern: HatchPattern | "none" }) {
  const spec = HATCH_PATTERNS.find((p) => p.id === pattern);
  const clip = `sheet-hatch-${pattern}`;
  return (
    <svg viewBox="0 0 16 16" width={16} height={16} aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <rect x={2} y={2} width={12} height={12} />
        </clipPath>
      </defs>
      <rect x={2} y={2} width={12} height={12} fill="none" stroke="currentColor" strokeOpacity={0.6} />
      {spec ? (
        <g clipPath={`url(#${clip})`} stroke="currentColor" strokeWidth={1}>
          {spec.angles.flatMap((angle) =>
            [-9, -4.5, 0, 4.5, 9].map((offset) => {
              const rad = (angle * Math.PI) / 180;
              const dx = Math.cos(rad);
              const dy = Math.sin(rad);
              const cx = 8 - dy * offset;
              const cy = 8 + dx * offset;
              return <line key={`${angle}:${offset}`} x1={cx - dx * 12} y1={cy - dy * 12} x2={cx + dx * 12} y2={cy + dy * 12} />;
            }),
          )}
        </g>
      ) : (
        <line x1={3} y1={13} x2={13} y2={3} stroke="#ff3737" strokeWidth={1.2} />
      )}
    </svg>
  );
}

/** Which paint the colour picker is on: the ink (or a shape's border), a shape's fill, or a text box's own. */
type ColourTarget = "color" | "fill" | "text-fill" | "text-border";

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
  const { values, setText } = binding;
  const format = values.textFormat;
  return (
    <>
      <SheetRow label="Align">
        <SheetSegmented
          ariaLabel="Text alignment"
          value={(format?.textAlign === "center" || format?.textAlign === "right" ? format.textAlign : "left") as "left" | "center" | "right"}
          options={ALIGNS.map((option) => ({
            value: option.value,
            ariaLabel: option.label,
            preview: <AlignGlyph d={option.d} size={22} />,
          }))}
          onChange={(textAlign) => setText({ textAlign })}
        />
      </SheetRow>
      {/* A callout's words always sit in the middle of its box. */}
      {values.tool === "text" ? (
        <SheetRow label="Vertical">
          <SheetSegmented
            ariaLabel="Vertical text alignment"
            value={format?.verticalAlign ?? "top"}
            options={VERTICAL_ALIGNS.map((option) => ({
              value: option.value,
              ariaLabel: option.label,
              preview: <AlignGlyph d={option.d} size={22} />,
            }))}
            onChange={(verticalAlign) => setText({ verticalAlign })}
          />
        </SheetRow>
      ) : null}
    </>
  );
}

/** The sheet's body: the tabs (text tools), the preview and the sections. */
export function ToolSheetBody({
  binding,
  tab,
  onOpenColour,
  section,
  onSection,
}: {
  binding: ToolSheetBinding;
  tab: ToolSheetTab;
  onOpenColour: (target: ColourTarget) => void;
  section: "fill" | "border";
  onSection: (section: "fill" | "border") => void;
}) {
  const { values, set, setText, setEraser } = binding;
  const kind = toolSheetKind(values.tool);
  const hatchOn = useWebFeatureOn("hatch-fill");
  const curveOn = useWebFeatureOn("spline-polyline");
  const preview = <SheetPreview {...sheetPreviewFor(values, tab)} />;

  if (kind === "eraser") {
    const eraser = values.eraser ?? { radiusPx: 10, mode: "partial" as const };
    const size = Math.round(eraser.radiusPx * 2);
    return (
      <>
        {preview}
        <SheetSection>
          <SheetRow label="Mode">
            <SheetSegmented
              ariaLabel="Eraser mode"
              value={eraser.mode}
              options={[
                { value: "partial", label: "Partial", ariaLabel: "Partial Eraser" },
                { value: "entire", label: "Full", ariaLabel: "Full Eraser" },
              ]}
              onChange={(mode) => setEraser?.({ mode })}
            />
          </SheetRow>
          <SheetRow label="Size">
            <SheetScaleSlider
              ariaLabel="Eraser size"
              stops={ERASER_SIZES}
              value={size}
              onSlide={(next) => setEraser?.({ radiusPx: next / 2 })}
              onRelease={(next) => setEraser?.({ radiusPx: next / 2 })}
            />
            <SheetSizeField
              label="Size"
              value={size}
              min={ERASER_MIN_RADIUS_PX * 2}
              max={ERASER_MAX_RADIUS_PX * 2}
              onCommit={(next) => setEraser?.({ radiusPx: next / 2 })}
            />
          </SheetRow>
        </SheetSection>
      </>
    );
  }

  if (kind === "text" && tab === "text") {
    const format = values.textFormat;
    const sizePt = values.widthPx === null ? null : pagePxToPt(values.widthPx);
    const flags = (["bold", "italic", "underline", "strike"] as const).filter((flag) => Boolean(format?.[flag]));
    return (
      <>
        {preview}
        <SheetSection label="Color">
          <SheetSwatchRow
            colors={SHEET_COLORS}
            value={values.color}
            ariaLabel="Text color"
            swatchLabel={(color) => `Set Text color ${color}`}
            customLabel="Open Text color picker"
            onPick={(color) => set({ color: color.toLowerCase() })}
            onCustom={() => onOpenColour("color")}
          />
          <SheetOpacitySlider
            color={values.color}
            value={Math.round(values.opacity * 100)}
            min={MIN_STROKE_OPACITY}
            onChange={(percent, meta) => set({ opacity: percent / 100 }, meta)}
          />
        </SheetSection>
        <SheetSection>
          <SheetRow label="Font" className="is-tall">
            <SheetSegmented
              className="is-grid-3"
              ariaLabel="Font"
              value={textFont(format).value}
              options={TEXT_FONTS.map((font) => ({
                value: font.value,
                label: FONT_SHORT_NAMES[font.value] ?? font.label,
                ariaLabel: font.label,
                style: { fontFamily: font.css },
              }))}
              onChange={(fontFamily) => setText({ fontFamily })}
            />
          </SheetRow>
          <SheetRow label="Style">
            <SheetSegmented
              kind="toggle"
              ariaLabel="Text formatting"
              value={flags}
              options={FLAGS.map((flag) => ({
                value: flag.key,
                ariaLabel: flag.label,
                preview: <MaskedToolIcon src={`/survey-icons/tools/${flag.icon}.svg`} className="h-4 w-4" />,
              }))}
              onChange={(flag) => setText({ [flag]: !format?.[flag] })}
            />
          </SheetRow>
          <SheetRow label="Size">
            <SheetScaleSlider
              ariaLabel="Font size"
              stops={TEXT_FONT_SIZE_PRESETS}
              value={sizePt}
              unit="pt"
              onRelease={(next) => set({ widthPx: ptToPagePx(next) })}
            />
            <SheetSizeField
              label="Font size"
              value={sizePt}
              min={6}
              max={144}
              unit="pt"
              mixed={sizePt === null}
              onCommit={(next) => set({ widthPx: ptToPagePx(next) })}
            />
          </SheetRow>
        </SheetSection>
        <SheetSection>
          <TextAlignRows binding={binding} />
        </SheetSection>
      </>
    );
  }

  if (kind === "text") {
    // The text box's or callout's Shape side: the box behind the words.
    const format = values.textFormat;
    const onFill = section === "fill";
    const frame = textBoxFrame(boxKind(values.tool), values.color, format);
    const paint = onFill ? frame.fill : frame.border;
    const word = onFill ? "Fill" : "Border";
    const widthPt = pagePxToPt(format?.borderWidth ?? 1);
    const setWidth = (next: number) => setText(boxBorderWidthPatch(values, next));
    const styles = toolSheetLineStyles(values.tool);
    const lineStyle = format?.lineStyle ?? "solid";
    return (
      <>
        {preview}
        <SheetSection
          label="Color"
          aside={
            <SheetSegmented
              kind="tab"
              className="is-compact"
              ariaLabel="Box color section"
              value={section}
              options={[
                { value: "fill", label: "Fill", ariaLabel: "Fill color" },
                { value: "border", label: "Border", ariaLabel: "Border color" },
              ]}
              onChange={onSection}
            />
          }
        >
          <SheetSwatchRow
            colors={SHEET_COLORS}
            value={paint?.opacity ? paint.color : null}
            ariaLabel={`${word} color`}
            swatchLabel={(color) => `Set ${word} color ${color}`}
            customLabel={`Open ${word} color picker`}
            // A paint at 0% shows nothing, so picking its colour brings it back.
            onPick={(color) =>
              setText(onFill
                ? { fillColor: color.toLowerCase(), ...(paint?.opacity ? {} : { fillOpacity: 1 }) }
                : { borderColor: color.toLowerCase(), ...(paint?.opacity ? {} : { borderOpacity: 1 }) })
            }
            onCustom={() => onOpenColour(onFill ? "text-fill" : "text-border")}
          />
          <SheetOpacitySlider
            color={paint?.color ?? (onFill ? "#ffffff" : values.color)}
            value={Math.round((paint?.opacity ?? 0) * 100)}
            onChange={(percent, meta) =>
              setText(onFill
                ? { fillColor: paint?.color ?? "#ffffff", fillOpacity: percent / 100 }
                : { borderColor: paint?.color ?? format?.borderColor ?? values.color, borderOpacity: percent / 100 }, meta)
            }
          />
        </SheetSection>
        <SheetSection>
          <SheetRow label="Width">
            <SheetScaleSlider
              ariaLabel="Border width"
              stops={MARKUP_WIDTHS}
              value={widthPt}
              unit="pt"
              continuous={{ decimals: 1 }}
              onRelease={setWidth}
            />
            <SheetSizeField label="Border width" value={widthPt} min={1} max={150} decimals={1} unit="pt" onCommit={setWidth} />
          </SheetRow>
          <SheetRow label="Style">
            <SheetSegmented
              ariaLabel="Border style"
              value={lineStyle}
              options={styles.map((style) => ({ value: style, ariaLabel: LINE_STYLE_LABELS[style], preview: <PillLineSample style={style} size={26} /> }))}
              onChange={(next) =>
                setText({
                  lineStyle: next,
                  ...(next === "cloud" && !format?.cloudIntensity ? { cloudIntensity: DEFAULT_CLOUD_INTENSITY } : {}),
                })
              }
            />
          </SheetRow>
          {lineStyle === "cloud" ? (
            <BumpRow value={format?.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY} onChange={(cloudIntensity) => setText({ cloudIntensity })} />
          ) : null}
        </SheetSection>
        {values.tool === "callout" ? (
          <SheetSection>
            <SheetRow label="Head" className="is-tall">
              <SheetSegmented
                className="is-grid-5"
                ariaLabel="Callout arrowhead"
                value={((format?.arrowheadStyle as ArrowheadStyle | undefined) ?? "solidTriangle")}
                options={ENDING_GRID.map((style) => ({
                  value: style,
                  ariaLabel: ENDING_NAMES[style],
                  preview: <LineEndsSample end={style} width={30} height={16} strokeWidth={1.3} />,
                }))}
                onChange={(arrowheadStyle) => setText({ arrowheadStyle })}
              />
            </SheetRow>
          </SheetSection>
        ) : null}
      </>
    );
  }

  // Shape side of every other tool.
  const hasFill = FILLABLE.has(values.tool);
  const onFill = hasFill && section === "fill";
  const filled = Boolean(values.fillColor && values.fillColor !== "none" && values.fillColor !== "transparent");
  // No fill is a fill at 0%, as in Survey: its slider stays, and a colour
  // picked on it brings it to full.
  const fillOpacity = filled ? values.fillOpacity ?? DEFAULT_FILL_OPACITY : 0;
  const shownColor = onFill ? (fillOpacity > 0 ? values.fillColor! : null) : values.color;
  const word = hasFill ? (onFill ? "Fill" : "Border") : "";
  const showOpacity = values.showOpacity !== false && kind !== "text-highlight";
  const showWidth = kind !== "text-highlight";
  const showStyle = kind === "line" || kind === "polyline" || kind === "shape";
  const lineStyle = values.tool === "shape-cloud" ? "cloud" : values.lineStyle ?? "solid";
  const widthPt = values.widthPx === null ? null : pagePxToPt(values.widthPx);
  const styles = toolSheetLineStyles(values.tool, values.measure);
  return (
    <>
      {preview}
      {/* Drawboard's three pens (Basic / Pro / Calligraphy) as Survey's big
          tiles, first under the sample, as both phone Pen sheets have them
          (KAL-965, Survey MobilePdfViewerChrome 'pen-types'). */}
      {values.tool === "pen" && values.penType !== undefined ? (
        <SheetSection className="phone-tool-sheet__pens">
          <PenTypeTiles value={values.penType ?? null} onPick={(penType) => set({ penType })} />
        </SheetSection>
      ) : null}
      <SheetSection
        label="Color"
        aside={
          hasFill ? (
            <SheetSegmented
              kind="tab"
              className="is-compact"
              ariaLabel="Shape color section"
              value={section}
              options={[
                { value: "fill", label: "Fill", ariaLabel: "Fill color" },
                { value: "border", label: "Border", ariaLabel: "Border color" },
              ]}
              onChange={onSection}
            />
          ) : null
        }
      >
        <SheetSwatchRow
          colors={SHEET_COLORS}
          value={shownColor}
          ariaLabel={word ? `${word} color` : "Color"}
          swatchLabel={(color) => `Set ${word ? `${word} color` : "color"} ${color}`}
          customLabel={`Open ${word ? `${word} color` : "color"} picker`}
          onPick={(color) =>
            onFill
              ? set({ fillColor: color.toLowerCase(), fillOpacity: fillOpacity || 1 })
              : set({ color: color.toLowerCase(), opacity: Math.max(values.opacity, MIN_STROKE_OPACITY) })
          }
          onCustom={() => onOpenColour(onFill ? "fill" : "color")}
        />
        {showOpacity ? (
          <SheetOpacitySlider
            color={onFill ? (filled ? values.fillColor! : "#ffffff") : values.color}
            value={Math.round((onFill ? fillOpacity : values.opacity) * 100)}
            min={onFill ? 0 : MIN_STROKE_OPACITY}
            onChange={(percent, meta) =>
              set(onFill
                ? { ...(filled ? {} : { fillColor: "#ffffff" }), fillOpacity: percent / 100 }
                : { opacity: percent / 100 }, meta)
            }
          />
        ) : null}
      </SheetSection>

      {kind === "text-highlight" ? (
        <SheetSection>
          <SheetRow label="Mark">
            <SheetSegmented
              ariaLabel="Text mark"
              value={values.textMarkupKind ?? "highlight"}
              options={[
                { value: "highlight", label: "Highlight" },
                { value: "underline", label: "Underline" },
                { value: "strikeout", label: "Strike" , ariaLabel: "Strikeout" },
                { value: "squiggly", label: "Squiggly" },
              ]}
              onChange={(textMarkupKind) => set({ textMarkupKind })}
            />
          </SheetRow>
        </SheetSection>
      ) : null}

      {showWidth || showStyle ? (
        <SheetSection>
          {showWidth ? (
            <SheetRow label="Width">
              <SheetScaleSlider
                ariaLabel="Line width"
                stops={MARKUP_WIDTHS}
                value={widthPt}
                unit="pt"
                // Owner 2026-12-21: a line width slides to any size.
                continuous={{ decimals: 1 }}
                onRelease={(next) => set({ widthPx: ptToPagePx(next) })}
              />
              <SheetSizeField
                label="Width"
                value={widthPt}
                min={1}
                max={150}
                decimals={1}
                unit="pt"
                mixed={widthPt === null}
                onCommit={(next) => set({ widthPx: ptToPagePx(next) })}
              />
            </SheetRow>
          ) : null}
          {showStyle && values.tool !== "shape-cloud" ? (
            <SheetRow label="Style">
              <SheetSegmented
                ariaLabel="Stroke style"
                value={values.mixed?.lineStyle ? null : lineStyle === "cloud" && !styles.includes("cloud") ? "solid" : lineStyle}
                options={styles.map((style) => ({ value: style, ariaLabel: LINE_STYLE_LABELS[style], preview: <PillLineSample style={style} size={26} /> }))}
                onChange={(next) => set({ lineStyle: next })}
              />
            </SheetRow>
          ) : null}
          {showStyle && lineStyle === "cloud" && styles.includes("cloud") && !values.mixed?.lineStyle ? (
            <BumpRow value={values.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY} onChange={(cloudIntensity) => set({ cloudIntensity })} />
          ) : null}
          {values.tool === "shape-polyline" && curveOn && !values.mixed ? (
            <SheetRow label="Curve">
              <SheetSegmented
                ariaLabel="Polyline curve"
                value={values.curved ? "curved" : "straight"}
                options={[
                  { value: "straight", label: "Straight", ariaLabel: "Straight sides" },
                  { value: "curved", label: "Curved", ariaLabel: "Curved through corners" },
                ]}
                onChange={(next) => set({ curved: next === "curved" })}
              />
            </SheetRow>
          ) : null}
          {hasFill && hatchOn && !values.measure && !values.mixed ? (
            <SheetRow label="Hatch">
              <SheetSegmented
                ariaLabel="Hatch"
                value={values.hatch ?? "none"}
                options={[
                  { value: "none" as const, ariaLabel: "No hatch", preview: <HatchSample pattern="none" /> },
                  ...HATCH_PATTERNS.map((pattern) => ({ value: pattern.id, ariaLabel: pattern.label, preview: <HatchSample pattern={pattern.id} /> })),
                ]}
                onChange={(hatch) => set({ hatch })}
              />
            </SheetRow>
          ) : null}
        </SheetSection>
      ) : null}

      {ENDS_TOOLS.has(values.tool) && !values.measure && (!values.mixed || values.endArrowhead) ? (
        <EndingsSection
          start={values.startArrowhead ?? "none"}
          end={values.endArrowhead ?? "none"}
          onChange={(side, style) => set(side === "start" ? { startArrowhead: style } : { endArrowhead: style })}
        />
      ) : null}
    </>
  );
}

function BumpRow({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <SheetRow label="Bump">
      <SheetScaleSlider ariaLabel="Cloud bump" stops={CLOUD_BUMP_STOPS} value={value} onRelease={onChange} />
      <SheetSizeField label="Cloud bump size" value={value} min={1} max={20} onCommit={onChange} />
    </SheetRow>
  );
}

/**
 * The line's two ends, as Survey's Endings: a Start / End switch on the label
 * line, five heads and a chevron for all ten.
 */
function EndingsSection({
  start,
  end,
  onChange,
}: {
  start: ArrowheadStyle;
  end: ArrowheadStyle;
  onChange: (side: "start" | "end", style: ArrowheadStyle) => void;
}) {
  const [side, setSide] = useState<"start" | "end">("end");
  const [expanded, setExpanded] = useState(false);
  const current = side === "start" ? start : end;
  // The fifth is the head in use when it isn't one of the four fixed ones.
  const fifth = ENDING_QUICK_FIXED.includes(current) ? ENDING_GRID[4]! : current;
  const tile = (style: ArrowheadStyle) => (
    <button
      key={style}
      type="button"
      className={style === current ? "is-active" : ""}
      aria-label={ENDING_NAMES[style]}
      aria-pressed={style === current}
      onClick={() => onChange(side, style)}
    >
      <LineEndsSample {...(side === "start" ? { start: style } : { end: style })} />
    </button>
  );
  return (
    <SheetSection
      label="Endings"
      aside={
        <SheetSegmented
          kind="tab"
          className="is-compact"
          ariaLabel="Which end"
          value={side}
          options={[
            { value: "start", label: "Start" },
            { value: "end", label: "End" },
          ]}
          onChange={setSide}
        />
      }
    >
      <div className="phone-tool-sheet__ends" role="group" aria-label={side === "start" ? "Start ending" : "End ending"}>
        {[...ENDING_QUICK_FIXED, fifth].map(tile)}
        <button
          type="button"
          className="phone-tool-sheet__ends-more"
          aria-label={expanded ? "Fewer endings" : "All endings"}
          aria-expanded={expanded}
          onClick={() => setExpanded((shown) => !shown)}
        >
          <PillChevron />
        </button>
      </div>
      {expanded ? (
        <div className="phone-tool-sheet__ends is-all" role="group" aria-label="All endings">
          {ENDING_GRID.map(tile)}
        </div>
      ) : null}
    </SheetSection>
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

/** A picked colour from the shared picker, as the sheet's change. */
export function pickerChange(target: ColourTarget, change: ColourChange): { patch?: ToolSheetPatch; text?: TextFormatPatch } {
  if (target === "text-fill" || target === "text-border") return { text: boxColourPatch(change) };
  const patch: ToolSheetPatch = {};
  if (change.color) patch.color = change.color.toLowerCase();
  if (change.opacity !== undefined) patch.opacity = change.opacity;
  if (change.fillColor !== undefined) patch.fillColor = change.fillColor === "none" ? "none" : change.fillColor.toLowerCase();
  if (change.fillOpacity !== undefined) patch.fillOpacity = change.fillOpacity;
  return { patch };
}

/**
 * The whole sheet: the tool's name as its head (no X), the Shape / Text tabs
 * for the text box and callout, the body, and the shared colour picker over
 * it when the custom cell is tapped.
 */
export function PhoneToolSheet({
  open,
  onClose,
  title,
  binding,
  tab,
  onTab,
  testId = "tool-settings-sheet",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  binding: ToolSheetBinding;
  tab: ToolSheetTab;
  onTab: (tab: ToolSheetTab) => void;
  testId?: string;
}) {
  const kind = toolSheetKind(binding.values.tool);
  // It opens on the border, the paint the strip's swatch and width act on.
  const [section, setSection] = useState<"fill" | "border">("border");
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSection("border");
  }
  // The picker keeps its target while it slides away, so its tabs stay put.
  const [picker, setPicker] = useState<ColourTarget>("color");
  const [pickerOpen, setPickerOpen] = useState(false);
  const openPicker = (target: ColourTarget) => {
    setPicker(target);
    setPickerOpen(true);
  };
  const isText = kind === "text";
  const head: ReactNode = (
    <div className="phone-tool-sheet__top">
      <header className="phone-tool-sheet__header">
        <strong>{title}</strong>
      </header>
      {isText ? (
        <div className="phone-tool-sheet__tabs-row">
          <SheetSegmented
            kind="tab"
            className="phone-tool-sheet__tabs"
            ariaLabel="Annotation settings section"
            value={tab}
            options={[
              { value: "shape", label: "Shape", ariaLabel: "Shape settings" },
              { value: "text", label: "Text", ariaLabel: "Text settings" },
            ]}
            onChange={onTab}
          />
        </div>
      ) : null}
    </div>
  );
  const values = binding.values;
  const boxPicker = picker === "text-fill" || picker === "text-border";
  const shapePicker = !boxPicker && FILLABLE.has(values.tool);
  const frame = boxPicker ? textBoxFrame(boxKind(values.tool), values.color, values.textFormat) : null;
  const filled = Boolean(values.fillColor && values.fillColor !== "none" && values.fillColor !== "transparent");
  const pickerSheet =
    typeof document !== "undefined"
      ? createPortal(
          <ColourPickerSheet
            open={open && pickerOpen}
            onClose={() => setPickerOpen(false)}
            title={isText && !boxPicker ? "Text color" : "Color"}
            testId={`${testId}-color`}
            color={frame ? frame.border?.color ?? values.textFormat?.borderColor ?? values.color : values.color}
            opacity={frame ? frame.border?.opacity ?? 0 : values.opacity}
            fillColor={frame ? frame.fill?.color ?? "none" : shapePicker && filled ? values.fillColor : "none"}
            fillOpacity={frame ? frame.fill?.opacity ?? 0 : values.fillOpacity ?? DEFAULT_FILL_OPACITY}
            hasFill={boxPicker || shapePicker}
            startTab={picker === "fill" || picker === "text-fill" ? "fill" : "border"}
            minOpacity={boxPicker ? 0 : MIN_STROKE_OPACITY}
            onChange={(change, meta) => {
              const { patch, text } = pickerChange(picker, change);
              if (text) binding.setText(text, meta);
              if (patch) binding.set(patch, meta);
            }}
          />,
          document.body,
        )
      : null;
  return (
    <>
      <PhoneSheet
        open={open}
        onClose={() => {
          setPickerOpen(false);
          onClose();
        }}
        label={`${title} settings`}
        head={head}
        tall
        testId={testId}
      >
        <div className="phone-tool-sheet" data-sheet-kind={kind} data-sheet-tab={isText ? tab : undefined}>
          <ToolSheetBody
            binding={binding}
            tab={isText ? tab : "shape"}
            onOpenColour={openPicker}
            section={FILLABLE.has(values.tool) || isText ? section : "border"}
            onSection={setSection}
          />
        </div>
      </PhoneSheet>
      {pickerSheet}
    </>
  );
}

/** Split a sheet change into the opacity preview and the saved change. */
function savedPatch(patch: ToolSheetPatch): Partial<StrokeToolStyle> {
  const { hatch, textMarkupKind, ...rest } = patch;
  const next: Partial<StrokeToolStyle> = { ...rest };
  if (hatch !== undefined) next.hatch = hatch === "none" ? undefined : hatch;
  if (textMarkupKind !== undefined) next.textMarkupKind = textMarkupKind === "highlight" ? undefined : textMarkupKind;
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
      penType: tool === "pen" ? style.penType ?? "basic" : undefined,
      textFormat: style.textFormat,
      textMarkupKind: style.textMarkupKind,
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
      penType: style.kind === "pen" && !style.shapeKind && !isText ? style.penType ?? undefined : undefined,
      textFormat: style.textFormat,
      measure: style.measure,
      showOpacity,
    },
    set: (patch, meta) => {
      const { widthPx, textMarkupKind: _ignored, ...rest } = patch;
      void _ignored;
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
