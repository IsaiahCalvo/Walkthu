"use client";

import { useState } from "react";
import {
  ERASER_MAX_RADIUS_PX,
  ERASER_MIN_RADIUS_PX,
  getStrokeStyleStore,
  useStrokeStyles,
  type StrokeToolStyle,
} from "./stroke-layer/stroke-style-store";
import { isShapeTool, type ShapeToolId } from "./stroke-layer/shape-geometry";
import { type SurveyColorChangeMeta, SurveyColorControl } from "./survey/survey-color-control";
import AnnotationDropdown from "./survey/components/AnnotationDropdown";
import AnnotationSizeControl, { ANNOTATION_SIZE_PRESETS } from "./survey/components/AnnotationSizeControl";
import { SurveyIcon } from "./survey/SurveyIcon";
import "./survey/survey-dropdown-controls.css";
import type { ToolId } from "./viewer-toolbar";
import { AnnotationTextControls } from "./annotation-text-controls";
import { CalloutStyleControls } from "./callout-style-controls";

type AnnotationToolDockProps = {
  activeTool: Extract<ToolId, "pen" | "highlighter" | "eraser" | "text" | "callout"> | ShapeToolId;
  placement?: "floating" | "command-bar";
  styleOverride?: StrokeToolStyle;
  onStyleChange?: (patch: Partial<StrokeToolStyle>, meta?:SurveyColorChangeMeta) => void;
};

const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72];
const LINE_STYLES = ["solid", "dashed", "dotted"] as const;
const lineSample = (style: typeof LINE_STYLES[number], size = 24) => <SurveyIcon name={`lineSample${style[0].toUpperCase()}${style.slice(1)}`} size={size} />;

function FontSizeControl({ value, onChange }: { value: number; onChange: (size: number) => void }) {
  const [open, setOpen] = useState(false);
  const sizes = FONT_SIZES.includes(value) ? FONT_SIZES : [value, ...FONT_SIZES];
  return <AnnotationDropdown open={open} onOpenChange={setOpen} label="Font size" value={value}
    options={sizes.map(size => ({ value: size, label: `${size} pt` }))}
    onSelect={size => onChange(Number(size))} width="var(--chrome-field-w-fontsize)"
    contentWidth="var(--chrome-field-w-fontsize)" dataMarker="data-font-size-menu" preserveFocus />;
}

function StyleControl({ value, onChange }: { value: typeof LINE_STYLES[number]; onChange: (value: typeof LINE_STYLES[number]) => void }) {
  const [open, setOpen] = useState(false);
  return <AnnotationDropdown open={open} onOpenChange={setOpen} label="Style" value={value}
    options={LINE_STYLES.map(style => ({ value: style, label: style[0].toUpperCase() + style.slice(1) }))}
    onSelect={style => { if (LINE_STYLES.includes(style as typeof value)) onChange(style as typeof value); }}
    width="var(--chrome-field-w-style)" contentWidth="var(--chrome-field-w-style)" preview={lineSample(value, 18)}
    renderOption={option => <><span className="annotation-dropdown__sample">{lineSample(option.value as typeof value)}</span><span>{option.label}</span></>} />;
}

export function AnnotationToolDock({ activeTool, placement = "floating", styleOverride, onStyleChange }: AnnotationToolDockProps) {
  const styles = useStrokeStyles();
  const store = getStrokeStyleStore();
  const rootClass = `survey-controls ${placement === "command-bar"
    ? "flex min-w-max items-center gap-2"
    : "absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 shadow-[0_6px_18px_rgba(0,0,0,0.55)]"}`;

  if (activeTool === "eraser") return <div data-rich-text-toolbar="" data-testid="annotation-tool-dock" className={rootClass}>
    <button type="button" aria-label="Partial erase" aria-pressed={styles.eraser.mode === "partial"} onClick={() => store.setEraserSettings({ mode: "partial" })} className="h-5 rounded px-2 text-[11px] text-[var(--text-secondary)] aria-pressed:bg-[var(--surface-hover)] aria-pressed:text-[var(--accent)]">Partial</button>
    <button type="button" aria-label="Whole erase" aria-pressed={styles.eraser.mode === "entire"} onClick={() => store.setEraserSettings({ mode: "entire" })} className="h-5 rounded px-2 text-[11px] text-[var(--text-secondary)] aria-pressed:bg-[var(--surface-hover)] aria-pressed:text-[var(--accent)]">Whole</button>
    <AnnotationSizeControl value={styles.eraser.radiusPx} label="Eraser size" min={ERASER_MIN_RADIUS_PX} max={ERASER_MAX_RADIUS_PX}
      presets={ANNOTATION_SIZE_PRESETS.eraser} onValueCommit={size => store.setEraserSettings({ radiusPx: Number(size) })}
      variant="pill" unit="pt" width="var(--chrome-field-w)" preview={<span className="h-2 w-2 rounded-full bg-current" />} />
  </div>;

  const kind = activeTool === "highlighter" ? "highlighter" : activeTool === "text" || activeTool === "callout" ? "text" : "pen";
  const style = styleOverride ?? styles[activeTool === "callout" ? "callout" : kind];
  const change = onStyleChange ?? (kind === "highlighter" ? store.setHighlighterStyle : activeTool === "callout" ? store.setCalloutStyle : kind === "text" ? store.setTextStyle : store.setPenStyle);
  if (kind === "text") return <div data-rich-text-toolbar="" data-testid="annotation-tool-dock" className={`${rootClass.replace("min-w-max", "min-w-0").replace("items-center", "items-stretch")} flex-col`}>
    {activeTool === "callout" ? <CalloutStyleControls style={style} onChange={change} lineStyleControl={<StyleControl value={style.lineStyle??"solid"} onChange={lineStyle=>change({lineStyle})}/>}/> : null}
    <div className="flex items-center justify-center gap-2">
      <SurveyColorControl color={style.color} opacity={style.opacity} onChange={(color,opacity,meta)=>change({color,opacity},meta)} above={placement!=="command-bar"}/>
      <AnnotationTextControls format={style.textFormat} onChange={textFormat=>change({textFormat})} callout={activeTool==="callout"} fontSizeControl={<FontSizeControl value={style.widthPx} onChange={widthPx=>change({widthPx})}/>}/>
    </div>
  </div>;
  return <div data-rich-text-toolbar="" data-testid="annotation-tool-dock" className={rootClass}>
    <SurveyColorControl color={style.color} opacity={style.opacity} onChange={(color, opacity, meta) => change({ color, opacity },meta)} above={placement !== "command-bar"} />
    <AnnotationSizeControl value={style.widthPx} label="Width" min={1} max={200} decimals={1}
        onValueCommit={size => change({ widthPx: Number(size) })} variant="pill" unit="pt" width="var(--chrome-field-w)"
        preview={<span style={{ display: "block", width: 12, height: 0, borderTop: `${Math.max(1, Math.min(6, Math.round(style.widthPx)))}px solid currentColor`, borderRadius: 1 }} />} />
    {isShapeTool(activeTool) || activeTool === "callout" ? <StyleControl value={style.lineStyle ?? "solid"} onChange={lineStyle => change({ lineStyle })} /> : null}
  </div>;
}
