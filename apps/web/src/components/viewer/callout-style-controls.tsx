"use client";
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
}: {
  style: StrokeToolStyle;
  onChange: (
    patch: Partial<StrokeToolStyle>,
    meta?: SurveyColorChangeMeta,
  ) => void;
  lineStyleControl: ReactNode;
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
      aria-label="Callout appearance"
    >
      <SurveyColorControl
        label="Border color"
        color={format.borderColor ?? style.color}
        opacity={format.borderOpacity ?? style.opacity}
        allowTransparent
        onChange={(borderColor, borderOpacity, meta) =>
          update({ borderColor, borderOpacity }, meta)
        }
      />
      <SurveyColorControl
        label="Fill color"
        color={format.fillColor ?? "#ffffff"}
        opacity={
          format.fillColor === undefined || format.fillColor === "transparent"
            ? 0
            : (format.fillOpacity ?? 1)
        }
        allowTransparent
        onChange={(fillColor, fillOpacity, meta) =>
          update({ fillColor, fillOpacity }, meta)
        }
      />
      <AnnotationSizeControl
        value={format.borderWidth ?? 2}
        label="Leader width"
        min={1}
        max={200}
        decimals={1}
        onValueCommit={(value) => update({ borderWidth: Number(value) })}
        variant="pill"
        unit="pt"
        width="var(--chrome-field-w)"
      />
      {lineStyleControl}
      <AnnotationDropdown
        open={open}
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
      />
    </div>
  );
}
