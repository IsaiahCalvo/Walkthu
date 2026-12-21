"use client";

// The phone "<Tool>" settings sheet, as Survey's (src/mobile/
// MobilePdfViewerChrome.jsx MobileActiveToolProperties, the sheet the strip's
// "…" opens, and MobileToolSheetControls.jsx). One panel for every tool and
// for a picked mark: the title is the tool's name and nothing else (no close
// X: a tap outside or a swipe down closes it), a strip of paper shows what
// the tool will draw, then:
//   Shape side  Color (Fill / Border tabs on a shape that can be filled),
//               the colour circles and the custom cell, Opacity; Width with
//               its typed value, Style, Bump, Curve, Hatch; pen types; the
//               line's Start and End. Pen and Highlighter put Width above
//               Color, as Drawboard's phone sheets do.
//   Text side   Color, Font, Style (B / I / U / S), Size, Align, Vertical.
//   Eraser      Mode, Size.
// Nothing opens a list outside the sheet. Each row writes through the same
// store or event the desktop bar does, so what is saved does not change.

import { useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PhoneSheet } from "@/components/phone-sheet";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import { DEFAULT_CLOUD_INTENSITY } from "@/lib/markup-geometry/cloud";
import { HATCH_PATTERNS, type HatchPattern } from "@/lib/markup-geometry/hatch";
import { PEN_TYPES, type PenType } from "@/lib/markup-geometry/pen-types";
import {
  TEXT_BORDER_WIDTHS,
  TEXT_FONTS,
  TEXT_FONT_SIZE_PRESETS,
  patchTextFormat,
  textFont,
  type TextFormat,
  type TextFormatPatch,
} from "@/lib/text-format";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import {
  ENDING_GRID,
  ENDING_NAMES,
  LineEndsSample,
  ColourPickerSheet,
  MARKUP_WIDTHS,
  pagePxToPt,
  ptToPagePx,
  type ColourChange,
  type LineStyleOption,
} from "./markup-style-controls";
import { PenTypeSample } from "./pen-type-picker";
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
  setText: (patch: TextFormatPatch) => void;
  setEraser?: (patch: Partial<EraserSettings>) => void;
};

export type ToolSheetTab = "shape" | "text";

/** The sheet's layout family for a tool. */
export type ToolSheetKind = "eraser" | "text" | "text-highlight" | "stroke" | "line" | "polyline" | "shape";

const FILLABLE = new Set(["shape-rect", "shape-ellipse", "shape-polygon", "shape-cloud"]);
const CLOUDABLE = new Set(["shape-rect", "shape-ellipse", "shape-polygon", "shape-cloud", "shape-polyline"]);
const ENDS_TOOLS = new Set(["shape-line", "shape-arrow", "shape-polyline"]);
const ERASER_SIZES = [8, 12, 16, 20, 24, 32, 48, 64, 80, 100, 128] as const;
const CLOUD_BUMP_STOPS = Array.from({ length: 20 }, (_, index) => index + 1);
const FONT_SHORT_NAMES: Record<string, string> = { "Times New Roman": "Times", "Courier New": "Courier" };
const LINE_STYLE_LABELS: Record<LineStyleOption, string> = {
  solid: "Solid",
  dashed: "Dashed",
  dotted: "Dotted",
  longDash: "Long dash",
  dashDot: "Dash-dot",
  cloud: "Cloud",
};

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
  const base: LineStyleOption[] = ["solid", "dashed", "dotted", "longDash", "dashDot"];
  const cloud = !measure && (CLOUDABLE.has(tool) || tool === "text" || tool === "callout");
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
        fontFamily: textFont(format).css,
        fontSize: Math.min(28, Math.max(10, widthPt)),
        fontWeight: format?.bold ? 700 : 400,
        fontStyle: format?.italic ? "italic" : "normal",
        textDecoration: [format?.underline ? "underline" : "", format?.strike ? "line-through" : ""].filter(Boolean).join(" ") || "none",
      };
      return { kind: "text", text };
    }
    const fill = format?.fillColor && format.fillColor !== "transparent" ? format.fillColor : "none";
    const stroke = format?.borderColor && format.borderColor !== "none" ? format.borderColor : values.color;
    return { kind: "shape", shape: "rect", stroke, fill, width: format?.borderWidth ?? 1, lineStyle: format?.lineStyle };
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

function LineStyleSample({ style }: { style: LineStyleOption }) {
  if (style === "cloud") {
    return (
      <svg width="26" height="10" viewBox="0 0 16 8" aria-hidden="true">
        <path d="M1 6.5 Q3 1 5 6.5 Q7 1 9 6.5 Q11 1 13 6.5 Q14 4 15 6.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  const dash = style === "dashed" ? "4 2.5" : style === "dotted" ? "0.01 3" : style === "longDash" ? "7 3.2" : style === "dashDot" ? "6 2.2 1 2.2" : undefined;
  return (
    <svg width="26" height="4" viewBox="0 0 26 4" aria-hidden="true">
      <line x1="1" y1="2" x2="25" y2="2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeDasharray={dash} />
    </svg>
  );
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

const ALIGN_LINES = {
  left: [[2, 12], [2, 9], [2, 12], [2, 7]],
  center: [[2, 12], [4, 8], [2, 12], [5, 6]],
  right: [[2, 12], [5, 9], [2, 12], [7, 7]],
} as const;

function AlignSample({ align }: { align: keyof typeof ALIGN_LINES }) {
  return (
    <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true">
      {ALIGN_LINES[align].map(([x, w], index) => (
        <line key={index} x1={x} x2={x + w} y1={2.5 + index * 3} y2={2.5 + index * 3} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      ))}
    </svg>
  );
}

function VerticalSample({ y }: { y: number }) {
  return (
    <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true">
      <rect x="1.5" y="1.5" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" strokeOpacity="0.45" />
      <line x1="4" x2="10" y1={y} y2={y} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function FormatGlyph({ flag }: { flag: "bold" | "italic" | "underline" | "strike" }) {
  const style: CSSProperties =
    flag === "bold"
      ? { fontWeight: 800 }
      : flag === "italic"
        ? { fontStyle: "italic", fontFamily: "Georgia, serif" }
        : flag === "underline"
          ? { textDecoration: "underline" }
          : { textDecoration: "line-through" };
  return (
    <span aria-hidden="true" style={{ ...style, fontSize: 14, lineHeight: 1 }}>
      {flag === "bold" ? "B" : flag === "italic" ? "I" : flag === "underline" ? "U" : "S"}
    </span>
  );
}

type ColourTarget = "color" | "fill" | "text-fill" | "text-border";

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
              options={[
                { value: "bold", ariaLabel: "Bold", preview: <FormatGlyph flag="bold" /> },
                { value: "italic", ariaLabel: "Italic", preview: <FormatGlyph flag="italic" /> },
                { value: "underline", ariaLabel: "Underline", preview: <FormatGlyph flag="underline" /> },
                { value: "strike", ariaLabel: "Strikethrough", preview: <FormatGlyph flag="strike" /> },
              ]}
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
          <SheetRow label="Align">
            <SheetSegmented
              ariaLabel="Text alignment"
              value={(format?.textAlign === "center" || format?.textAlign === "right" ? format.textAlign : "left") as "left" | "center" | "right"}
              options={(["left", "center", "right"] as const).map((align) => ({
                value: align,
                ariaLabel: `Align ${align}`,
                preview: <AlignSample align={align} />,
              }))}
              onChange={(textAlign) => setText({ textAlign })}
            />
          </SheetRow>
          <SheetRow label="Vertical">
            <SheetSegmented
              ariaLabel="Vertical text alignment"
              value={format?.verticalAlign ?? "top"}
              options={[
                { value: "top", ariaLabel: "Words at top", preview: <VerticalSample y={3} /> },
                { value: "middle", ariaLabel: "Words in middle", preview: <VerticalSample y={6.5} /> },
                { value: "bottom", ariaLabel: "Words at bottom", preview: <VerticalSample y={10} /> },
              ]}
              onChange={(verticalAlign) => setText({ verticalAlign })}
            />
          </SheetRow>
        </SheetSection>
      </>
    );
  }

  if (kind === "text") {
    // The text box's or callout's Shape side: the box behind the words.
    const format = values.textFormat;
    const onFill = section === "fill";
    const boxValue = onFill
      ? format?.fillColor && format.fillColor !== "transparent" ? format.fillColor : null
      : format?.borderOpacity === 0 || format?.borderColor === "none" ? null : format?.borderColor ?? values.color;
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
            value={boxValue}
            ariaLabel={onFill ? "Fill color" : "Border color"}
            swatchLabel={(color) => `Set ${onFill ? "Fill" : "Border"} color ${color}`}
            customLabel={`Open ${onFill ? "Fill" : "Border"} color picker`}
            onPick={(color) => setText(onFill ? { fillColor: color.toLowerCase() } : { borderColor: color.toLowerCase() })}
            onCustom={() => onOpenColour(onFill ? "text-fill" : "text-border")}
          />
        </SheetSection>
        <SheetSection>
          <SheetRow label="Width">
            <SheetSegmented
              ariaLabel="Border width"
              value={String(format?.borderWidth ?? 1)}
              options={TEXT_BORDER_WIDTHS.map((width) => ({
                value: String(width),
                ariaLabel: `Border width ${width}`,
                preview: <span aria-hidden="true" style={{ width: 22, height: width, borderRadius: 99, background: "currentColor" }} />,
              }))}
              onChange={(width) => setText({ borderWidth: Number(width) })}
            />
          </SheetRow>
          <SheetRow label="Style">
            <SheetSegmented
              ariaLabel="Border style"
              value={lineStyle}
              options={styles.map((style) => ({ value: style, ariaLabel: LINE_STYLE_LABELS[style], preview: <LineStyleSample style={style} /> }))}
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
  const hasFill = FILLABLE.has(values.tool) && !values.measure;
  const onFill = hasFill && section === "fill";
  const filled = Boolean(values.fillColor && values.fillColor !== "none" && values.fillColor !== "transparent");
  const shownColor = onFill ? (filled ? values.fillColor! : null) : values.color;
  const word = hasFill ? (onFill ? "Fill" : "Border") : "";
  const showOpacity = values.showOpacity !== false && kind !== "text-highlight";
  const showWidth = kind !== "text-highlight";
  const showStyle = kind === "line" || kind === "polyline" || kind === "shape";
  const lineStyle = values.tool === "shape-cloud" ? "cloud" : values.lineStyle ?? "solid";
  const widthPt = values.widthPx === null ? null : pagePxToPt(values.widthPx);
  const styles = toolSheetLineStyles(values.tool, values.measure);
  // Drawboard's phone Pen and Highlighter sheets put Width first, then
  // Colour and Opacity (KAL-969). Every other tool keeps Colour first.
  const widthFirst = kind === "stroke";
  const colorSection = (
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
            ? set({ fillColor: color.toLowerCase(), fillOpacity: filled ? values.fillOpacity ?? DEFAULT_FILL_OPACITY : DEFAULT_FILL_OPACITY })
            : set({ color: color.toLowerCase(), opacity: Math.max(values.opacity, MIN_STROKE_OPACITY) })
        }
        onCustom={() => onOpenColour(onFill ? "fill" : "color")}
      />
      {showOpacity && (!onFill || filled) ? (
        <SheetOpacitySlider
          color={onFill ? values.fillColor! : values.color}
          value={Math.round((onFill ? values.fillOpacity ?? DEFAULT_FILL_OPACITY : values.opacity) * 100)}
          min={onFill ? 0 : MIN_STROKE_OPACITY}
          onChange={(percent, meta) => set(onFill ? { fillOpacity: percent / 100 } : { opacity: percent / 100 }, meta)}
        />
      ) : null}
    </SheetSection>
  );
  return (
    <>
      {preview}
      {widthFirst ? null : colorSection}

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
                value={lineStyle === "cloud" && !styles.includes("cloud") ? "solid" : lineStyle}
                options={styles.map((style) => ({ value: style, ariaLabel: LINE_STYLE_LABELS[style], preview: <LineStyleSample style={style} /> }))}
                onChange={(next) => set({ lineStyle: next })}
              />
            </SheetRow>
          ) : null}
          {showStyle && lineStyle === "cloud" && styles.includes("cloud") ? (
            <BumpRow value={values.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY} onChange={(cloudIntensity) => set({ cloudIntensity })} />
          ) : null}
          {values.tool === "shape-polyline" && curveOn ? (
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
          {hasFill && hatchOn ? (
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

      {widthFirst ? colorSection : null}

      {values.tool === "pen" && values.penType !== undefined ? (
        <SheetSection>
          <SheetRow label="Pen">
            <SheetSegmented
              ariaLabel="Pen type"
              value={values.penType ?? null}
              options={PEN_TYPES.map((type) => ({
                value: type.id,
                label: type.label,
                ariaLabel: `${type.label} pen`,
                preview: <PenTypeSample type={type.id} width={2} />,
              }))}
              onChange={(penType) => set({ penType })}
            />
          </SheetRow>
        </SheetSection>
      ) : null}

      {ENDS_TOOLS.has(values.tool) ? (
        <SheetSection>
          <EndRow label="Start" side="start" value={values.startArrowhead ?? "none"} onChange={(startArrowhead) => set({ startArrowhead })} />
          <EndRow label="End" side="end" value={values.endArrowhead ?? "none"} onChange={(endArrowhead) => set({ endArrowhead })} />
        </SheetSection>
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

function EndRow({
  label,
  side,
  value,
  onChange,
}: {
  label: string;
  side: "start" | "end";
  value: ArrowheadStyle;
  onChange: (value: ArrowheadStyle) => void;
}) {
  return (
    <SheetRow label={label} className="is-tall">
      <SheetSegmented
        className="is-grid-5"
        ariaLabel={`${label} ending`}
        value={value}
        options={ENDING_GRID.map((style) => ({
          value: style,
          ariaLabel: `${label}: ${ENDING_NAMES[style]}`,
          preview: side === "start"
            ? <LineEndsSample start={style} width={30} height={16} strokeWidth={1.3} />
            : <LineEndsSample end={style} width={30} height={16} strokeWidth={1.3} />,
        }))}
        onChange={onChange}
      />
    </SheetRow>
  );
}

/** A picked colour from the shared picker, as the sheet's change. */
export function pickerChange(target: ColourTarget, change: ColourChange): { patch?: ToolSheetPatch; text?: TextFormatPatch } {
  if (target === "text-fill") {
    if (change.fillColor !== undefined) return { text: { fillColor: change.fillColor === "none" ? "transparent" : change.fillColor.toLowerCase() } };
    return {};
  }
  if (target === "text-border") {
    if (change.color !== undefined) return { text: { borderColor: change.color.toLowerCase() } };
    return {};
  }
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
  const [section, setSection] = useState<"fill" | "border">("fill");
  const [picker, setPicker] = useState<ColourTarget | null>(null);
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
  const pickerTitle =
    picker === "text-fill" ? "Fill color" : picker === "text-border" ? "Border color" : picker === "fill" ? "Fill and border" : isText ? "Text color" : "Color";
  const pickerSheet =
    typeof document !== "undefined"
      ? createPortal(
          picker === "text-fill" || picker === "text-border" ? (
            <ColourPickerSheet
              open={open}
              onClose={() => setPicker(null)}
              title={pickerTitle}
              testId={`${testId}-color`}
              color={values.textFormat?.borderColor && values.textFormat.borderColor !== "none" ? values.textFormat.borderColor : values.color}
              opacity={1}
              fillColor={values.textFormat?.fillColor && values.textFormat.fillColor !== "transparent" ? values.textFormat.fillColor : "none"}
              fillOpacity={1}
              hasFill={picker === "text-fill"}
              onChange={(change) => {
                const { text } = pickerChange(picker, change);
                if (text) binding.setText(text);
              }}
            />
          ) : (
            <ColourPickerSheet
              open={open && picker !== null}
              onClose={() => setPicker(null)}
              title={pickerTitle}
              testId={`${testId}-color`}
              color={values.color}
              opacity={values.opacity}
              fillColor={picker === "fill" ? values.fillColor ?? "none" : undefined}
              fillOpacity={picker === "fill" ? values.fillOpacity ?? DEFAULT_FILL_OPACITY : undefined}
              hasFill={picker === "fill"}
              minOpacity={MIN_STROKE_OPACITY}
              onChange={(change) => {
                const { patch } = pickerChange(picker ?? "color", change);
                if (patch) binding.set(patch);
              }}
            />
          ),
          document.body,
        )
      : null;
  return (
    <>
      <PhoneSheet
        open={open}
        onClose={() => {
          setPicker(null);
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
            onOpenColour={setPicker}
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
  const style = tool === "text-highlight" ? styles.highlighter : styleForTool(styles, tool);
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
      if (meta?.phase === "preview") {
        const preview: Pick<Partial<StrokeToolStyle>, "opacity" | "fillOpacity"> = {};
        if (patch.opacity !== undefined) preview.opacity = patch.opacity;
        if (patch.fillOpacity !== undefined) preview.fillOpacity = patch.fillOpacity;
        store.previewToolOpacity(tool, preview);
        return;
      }
      if (meta?.phase === "commit") store.previewToolOpacity(tool, null);
      store.setToolStyle(tool, savedPatch(patch));
    },
    setText: (patch) => store.setToolStyle(tool, { textFormat: patchTextFormat(style.textFormat, patch) }),
  };
}

/**
 * A picked mark's settings. Every change goes out as one style request (the
 * desktop bar's own event), so a slider's drag saves once, on release.
 */
export function pickedToolSheetBinding(
  style: WalkthroughStrokeSelectionStyle,
  tool: string,
  apply: (patch: WalkthroughStrokeStylePatch) => void,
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
      if (meta?.phase === "preview") return;
      const { widthPx, textMarkupKind: _ignored, ...rest } = patch;
      void _ignored;
      const next: WalkthroughStrokeStylePatch = { ...rest };
      if (widthPx !== undefined) {
        if (isText) next.fontSizePx = widthPx;
        else next.widthPx = widthPx;
      }
      apply(next);
    },
    setText: (patch) => apply({ textFormat: patch }),
  };
}
