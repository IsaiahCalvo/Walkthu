"use client";
import {canvasLengthToPoints,pointsToCanvasLength} from "./viewer-zoom-units";
import {CloudBumpControl} from "./shape-style-controls";
import {ToolbarSettings} from "./survey/toolbar-settings";
import { useState, type ReactNode } from "react";
import type { AnnotationTextFormat } from "@/lib/annotation-text";
import type { StrokeToolStyle } from "./stroke-layer/stroke-style-store";
import {
  type SurveyColorChangeMeta,
  SurveyColorControl,
} from "./survey/survey-color-control";
import AnnotationDropdown from "./survey/components/AnnotationDropdown";
import AnnotationSizeControl from "./survey/components/AnnotationSizeControl";
import { buildArrowheadRenderSpec } from "./survey/utils/calloutArrowhead";
import {
  ARROWHEAD_MENU_ORDER,
  ARROWHEAD_SHORT_LABELS,
} from "./survey/components/Callout/types";

function preview(style: string) {
  const head = buildArrowheadRenderSpec(style, 22, 10, 0, "currentColor", 1.5);
  return (
    <svg width={26} height={20} viewBox="0 0 30 20" aria-hidden="true">
      <path d="M2 10H18" stroke="currentColor" strokeWidth={1.5} />
      {head.polygon ? (
        <polygon {...head.polygon} />
      ) : head.polyline ? (
        <polyline {...head.polyline} />
      ) : head.circle ? (
        <circle {...head.circle} />
      ) : head.line ? (
        <line {...head.line} />
      ) : null}
    </svg>
  );
}
export function CalloutStyleControls({
  style,
  onChange,
  lineStyleControl,
  showArrowhead = true,
  quick = false,
  trailingSlots = [],
}: {
  style: StrokeToolStyle;
  onChange: (
    patch: Partial<StrokeToolStyle>,
    meta?: SurveyColorChangeMeta,
  ) => void;
  lineStyleControl: ReactNode|((compact:boolean)=>ReactNode);
  showArrowhead?:boolean;
  quick?:boolean;
  trailingSlots?:{id:string;divider?:boolean;canCompact?:boolean;render:(compact:boolean)=>ReactNode}[];
}) {
  const [open, setOpen] = useState(false);
  const format = style.textFormat ?? {},
    update = (patch: AnnotationTextFormat, meta?: SurveyColorChangeMeta) =>
      onChange({ textFormat: { ...format, ...patch } }, meta);
  const head = format.arrowheadStyle ?? "solidTriangle";
  const choices: readonly string[] = ARROWHEAD_MENU_ORDER.includes(head)
    ? ARROWHEAD_MENU_ORDER
    : [head, ...ARROWHEAD_MENU_ORDER];
  return (
    <div
      className="flex items-center justify-center gap-2"
      role="group"
      aria-label={showArrowhead?"Callout appearance":"Text box appearance"}
      data-toolbar-settings-row="true"
    >
      <SurveyColorControl
        label="Border and fill color" quick={quick}
        color={format.borderColor ?? style.color} opacity={format.borderOpacity ?? style.opacity}
        paint={quick?{border:format.borderColor??style.color,fill:format.fillColor??"transparent",fillOpacity:format.fillOpacity??1,onFillChange:(fillColor,fillOpacity,meta)=>update({fillColor,fillOpacity},meta)}:undefined}
        allowTransparent onChange={(borderColor,borderOpacity,meta)=>update({borderColor,borderOpacity},meta)}
      />
      {!quick?<SurveyColorControl label="Fill color" color={format.fillColor??"transparent"} opacity={format.fillOpacity??1} allowTransparent onChange={(fillColor,fillOpacity,meta)=>update({fillColor,fillOpacity},meta)}/>:null}
      <span className="chrome-divider"/>
      <ToolbarSettings slots={[
        {id:"width",render:compact=><AnnotationSizeControl value={canvasLengthToPoints(format.borderWidth??2)} label={showArrowhead?"Leader width":"Width"} min={1} max={50} decimals={1} compact={compact} color={format.borderColor??style.color} onValueChange={value=>update({borderWidth:pointsToCanvasLength(Number(value))},{phase:"preview"})} onValueCommit={value=>update({borderWidth:pointsToCanvasLength(Number(value))})} variant="pill" unit="pt" width="var(--chrome-field-w)"/>},
        {id:"style",render:compact=>typeof lineStyleControl==="function"?lineStyleControl(compact):lineStyleControl},
        ...(style.lineStyle==="cloud"?[{id:"bump",canCompact:false,render:()=><CloudBumpControl value={format.cloudIntensity} onChange={cloudIntensity=>update({cloudIntensity})}/>}]:[]),
        ...(showArrowhead?[{id:"arrowhead",render:(compact:boolean)=><AnnotationDropdown
        open={open}
        compact={compact}
        onOpenChange={setOpen}
        label="Arrowhead"
        value={head}
        preview={preview(head)}
        width="92px"
        contentWidth="150px"
        options={choices.map((value) => ({
          value,
          label:
            ARROWHEAD_SHORT_LABELS[
              value as keyof typeof ARROWHEAD_SHORT_LABELS
            ],
        }))}
        renderOption={(option) => (
          <>
            {preview(String(option.value))}
            <span>{option.label}</span>
          </>
        )}
        onSelect={(value) =>
          update({
            arrowheadStyle: value as AnnotationTextFormat["arrowheadStyle"],
          })
        }
        preserveFocus
      />}]:[]),
        ...trailingSlots
      ]}/>
    </div>
  );
}
