"use client";
import {canvasLengthToPoints,pointsToCanvasLength} from "./viewer-zoom-units";

import {dispatchWalkthroughEvent} from "@/lib/walkthrough-events";
import {useViewerActiveState} from "./viewer-active-state";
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
import {ToolbarSettings} from "./survey/toolbar-settings";
import {ShapeColorControl,ShapeEndControl,ShapeHeadControl,CloudBumpControl,shapeStyleForKind} from "./shape-style-controls";
import { CalloutStyleControls } from "./callout-style-controls";

type AnnotationToolDockProps = {
  activeTool: Extract<ToolId, "pen" | "highlighter" | "eraser" | "text" | "callout"> | ShapeToolId;
  placement?: "floating" | "command-bar";
  styleOverride?: StrokeToolStyle;
  onStyleChange?: (patch: Partial<StrokeToolStyle>, meta?:SurveyColorChangeMeta) => void;
};

const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72];
const LINE_STYLES = ["solid", "dashed", "dotted", "cloud"] as const;
const lineSample = (style: typeof LINE_STYLES[number], size = 24) => <SurveyIcon name={`lineSample${style[0].toUpperCase()}${style.slice(1)}`} size={size} />;

function FontSizeControl({ value, onChange }: { value: number; onChange: (size: number) => void }) {
  const [open, setOpen] = useState(false);
  const sizes = FONT_SIZES.includes(value) ? FONT_SIZES : [value, ...FONT_SIZES];
  return <AnnotationDropdown open={open} onOpenChange={setOpen} label="Font size" value={value}
    options={sizes.map(size => ({ value: size, label: `${size} pt` }))}
    onSelect={size => onChange(Number(size))} width="var(--chrome-field-w-fontsize)"
    contentWidth="var(--chrome-field-w-fontsize)" dataMarker="data-font-size-menu" preserveFocus />;
}

function StyleControl({ value, mixed=false, onChange, compact=false,cloud=false }: { mixed?:boolean;cloud?:boolean;compact?:boolean; value: typeof LINE_STYLES[number]; onChange: (value: typeof LINE_STYLES[number]) => void }) {
  const [open, setOpen] = useState(false);
  return <AnnotationDropdown open={open} onOpenChange={setOpen} label="Style" value={mixed?undefined:value} triggerContent={mixed?"Mixed":undefined} compact={compact}
    options={LINE_STYLES.filter(style=>cloud||style!=="cloud").map(style => ({ value: style, label: style[0].toUpperCase() + style.slice(1) }))}
    onSelect={style => { if (LINE_STYLES.includes(style as typeof value)) onChange(style as typeof value); }}
    width="var(--chrome-field-w-style)" contentWidth="var(--chrome-field-w-style)" preview={lineSample(value, 18)}
    renderOption={option => <><span className="annotation-dropdown__sample">{lineSample(option.value as typeof value)}</span><span>{option.label}</span></>} />;
}

export function AnnotationToolDock({ activeTool, placement = "floating", styleOverride, onStyleChange }: AnnotationToolDockProps) {
  const viewer=useViewerActiveState();
  const [showTextFormat,setShowTextFormat]=useState(true);
  const styles = useStrokeStyles();
  const store = getStrokeStyleStore();
  const rootClass = `survey-controls ${placement === "command-bar"
    ? "flex min-w-max items-center gap-2"
    : "absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 shadow-[0_6px_18px_rgba(0,0,0,0.55)]"}`;

  if (activeTool === "eraser") return <div data-rich-text-toolbar="" data-toolbar-settings-row="true" data-testid="annotation-tool-dock" className={rootClass}>
    <button type="button" aria-label="Partial erase" aria-pressed={styles.eraser.mode === "partial"} onClick={() => store.setEraserSettings({ mode: "partial" })} className="h-5 rounded px-2 text-[11px] text-[var(--text-secondary)] aria-pressed:bg-[var(--surface-hover)] aria-pressed:text-[var(--accent)]">Partial</button>
    <button type="button" aria-label="Whole erase" aria-pressed={styles.eraser.mode === "entire"} onClick={() => store.setEraserSettings({ mode: "entire" })} className="h-5 rounded px-2 text-[11px] text-[var(--text-secondary)] aria-pressed:bg-[var(--surface-hover)] aria-pressed:text-[var(--accent)]">Whole</button>
    <AnnotationSizeControl value={canvasLengthToPoints(styles.eraser.radiusPx*2)} label="Eraser size" min={canvasLengthToPoints(ERASER_MIN_RADIUS_PX*2)} max={canvasLengthToPoints(ERASER_MAX_RADIUS_PX*2)}
      presets={ANNOTATION_SIZE_PRESETS.eraser} onValueChange={size=>store.setEraserSettings({radiusPx:pointsToCanvasLength(Number(size))/2})} onValueCommit={size => store.setEraserSettings({ radiusPx: pointsToCanvasLength(Number(size))/2 })}
      variant="pill" unit="pt" previewShape="dot" width="var(--chrome-field-w)" preview={<span className="h-2 w-2 rounded-full bg-current" />} />
  </div>;

  const kind = activeTool === "highlighter" ? "highlighter" : activeTool === "text" || activeTool === "callout" ? "text" : "pen";
  const baseStyle = styleOverride ?? styles[activeTool === "callout" ? "callout" : kind];
  const shapeKind=isShapeTool(activeTool)?activeTool.slice(6) as import("@/lib/annotation-shape").ShapeKind:null;
  const style=shapeKind?{...baseStyle,lineStyle:!["rect","ellipse","polygon","polyline"].includes(shapeKind)&&baseStyle.lineStyle==="cloud"?"solid" as const:baseStyle.lineStyle,shapeStyle:shapeStyleForKind(shapeKind,baseStyle.shapeStyle)}:baseStyle;
  const closed=!!shapeKind&&["rect","ellipse","polygon"].includes(shapeKind);
  const change = onStyleChange ?? (kind === "highlighter" ? store.setHighlighterStyle : activeTool === "callout" ? store.setCalloutStyle : kind === "text" ? store.setTextStyle : store.setPenStyle);
  if (kind === "text") return <div data-rich-text-toolbar="" data-toolbar-settings-row="true" data-testid="annotation-tool-dock" className={rootClass}>
    {showTextFormat ? <div className="relative flex items-center gap-2" data-text-format-controls="true">
      <span className="absolute right-full mr-2 text-[11px] font-semibold text-[var(--text-3)]">Text</span>
      <SurveyColorControl color={style.color} mixed={style.mixed?.color} opacity={style.opacity} quick={placement==="command-bar"} onChange={(color,opacity,meta)=>change({color,opacity},meta)} above={placement!=="command-bar"}/>
      <span className="chrome-divider"/>
      <AnnotationTextControls format={style.textFormat} onChange={textFormat=>change({textFormat})} callout={activeTool==="callout"} fontSizeControl={<FontSizeControl value={canvasLengthToPoints(style.widthPx)} onChange={points=>change({widthPx:pointsToCanvasLength(points)})}/>}/>
    </div>:null}
    <CalloutStyleControls style={style} onChange={change} showArrowhead={activeTool==="callout"} quick={placement==="command-bar"} lineStyleControl={compact=><StyleControl cloud compact={compact} value={style.lineStyle??"solid"} mixed={style.mixed?.lineStyle} onChange={lineStyle=>change({lineStyle,...(activeTool==="text"?{textFormat:{...style.textFormat,borderWidth:style.textFormat?.borderWidth??2}}:{})})}/>}/>
    <ToolbarSettings slots={[{id:"aa",divider:true,canCompact:false,render:()=> <button type="button" aria-label="Edit text" title={showTextFormat?"Hide text formatting":"Text formatting"} aria-pressed={showTextFormat} data-rich-text-toolbar="true" onPointerDown={event=>event.preventDefault()} onClick={()=>{const show=!showTextFormat;setShowTextFormat(show);if(viewer.isActive&&viewer.walkthroughId)dispatchWalkthroughEvent("walkthrough.text.edit.requested",{walkthroughId:viewer.walkthroughId,show});}} className="chrome-text-toggle h-5 px-[7px] text-xs font-extrabold" style={{color:showTextFormat?"var(--accent)":"var(--text-2)"}}>Aa</button>}]}/>
  </div>;
  return <div data-rich-text-toolbar="" data-toolbar-settings-row="true" data-testid="annotation-tool-dock" className={rootClass}>
    {shapeKind||style.paintSwatch?<ShapeColorControl style={style} closed={closed||Boolean(style.paintSwatch)} onChange={change} quick={placement==="command-bar"}/>:<SurveyColorControl color={style.color} mixed={style.mixed?.color} opacity={style.opacity} onChange={(color, opacity, meta) => change({ color, opacity },meta)} quick={placement==="command-bar"} above={placement !== "command-bar"} />}
    <span className="chrome-divider"/>
    <ToolbarSettings slots={[
      {id:"width",render:compact=><AnnotationSizeControl value={canvasLengthToPoints(style.widthPx)} label="Width" mixed={style.mixed?.width} min={1} max={50} decimals={1} compact={compact}
        onValueChange={size=>change({widthPx:pointsToCanvasLength(Number(size))},{phase:"preview"})} onValueCommit={size=>change({widthPx:pointsToCanvasLength(Number(size))})} variant="pill" unit="pt" color={style.color} width="var(--chrome-field-w)"/>},
      ...(isShapeTool(activeTool)||style.paintSwatch?[{id:"style",render:(compact:boolean)=><StyleControl cloud={closed||shapeKind==="polyline"} compact={compact} value={style.lineStyle??"solid"} mixed={style.mixed?.lineStyle} onChange={lineStyle=>change({lineStyle})}/>}]:[]),
      ...((closed||shapeKind==="polyline")&&style.lineStyle==="cloud"?[{id:"bump",canCompact:false,render:()=><CloudBumpControl value={style.shapeStyle?.cloudIntensity} onChange={cloudIntensity=>change({shapeStyle:{...style.shapeStyle,cloudIntensity}})}/>}]:[]),
      ...(shapeKind==="arrow"?[{id:"arrowhead",render:(compact:boolean)=><ShapeHeadControl style={style} onChange={change} compact={compact}/>},{id:"ends",render:(compact:boolean)=><ShapeEndControl style={style} onChange={change} compact={compact}/>}]:[])
    ]}/>

  </div>;
}
