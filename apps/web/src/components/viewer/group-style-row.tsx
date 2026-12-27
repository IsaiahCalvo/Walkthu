"use client";

import { useRef } from "react";
import type { WalkthroughBrowserEventPayloads, WalkthroughStrokeStylePatch } from "@/lib/walkthrough-events";
import {
  CloudBumpControl,
  ColourCluster,
  EndsPill,
  LineStylePill,
  OpacityPill,
  WidthPill,
  type ColourChange,
  type ColourChangeMeta,
} from "./markup-style-controls";
import { PenTypeMenu } from "./pen-type-picker";
import { pickedToolSheetBinding, type ToolSheetBinding } from "./phone-tool-sheet";
import { groupPaintChange, type GroupStyle } from "./selection/group-style";
import type { QuickBarMark } from "./selection/selection-quick-bar";
import { TextToolSettings } from "./text-tool-settings";

type StyleMeta = Pick<WalkthroughBrowserEventPayloads["walkthrough.stroke.style.requested"], "phase" | "several">;

export type OnStyle = (patch: WalkthroughStrokeStylePatch, meta: StyleMeta) => void;

const paintsDiffer = ({ look: { mixed, fillable }, fillOpacity }: GroupStyle) =>
  Boolean(mixed?.color || (fillable && (mixed?.opacity || mixed?.fill || fillOpacity?.mixed)));

/** Colour and opacity writes that leave alone what the user did not change (groupPaintChange). */
export function useGroupPaint(look: QuickBarMark | undefined, onStyle: OnStyle) {
  // The marks show a drag as it goes, so what they looked like when it began is kept here.
  const before = useRef<QuickBarMark | null>(null);
  return (change: ColourChange, meta?: ColourChangeMeta) => {
    const start = before.current ?? look;
    if (!start) return;
    before.current = meta?.phase === "preview" ? start : null;
    const next = groupPaintChange(change, start, meta?.phase);
    if (next) onStyle(next, { phase: meta?.phase, several: "box" });
    else if (meta?.phase) onStyle({}, { phase: "cancel", several: "box" });
  };
}

/**
 * Several picked marks on the phone, as Survey's: its strip and its "…" sheet
 * go by the first mark, and one change goes to every mark that takes it.
 */
export function useGroupSheetBinding(group: GroupStyle | null, onStyle: OnStyle): ToolSheetBinding | null {
  const paint = useGroupPaint(group?.look, onStyle);
  if (!group) return null;
  const { look, words, ends } = group;
  if (words) {
    return pickedToolSheetBinding(
      { kind: "pen", color: words.color, opacity: words.opacity, widthPx: words.fontSizePx, fontSizePx: words.fontSizePx, textKind: words.kind, textFormat: words.format, alignMixed: words.alignMixed, canMoveUpDown: words.canMoveUpDown },
      words.kind,
      (patch, meta) => onStyle(patch, { phase: meta?.phase, several: "words" }),
      true,
    );
  }
  return {
    values: {
      // Marks that are not all text have no words to set: a box, then.
      tool: look.text ? "shape-rect" : look.colourOnly ? "highlighter" : look.tool,
      color: look.color,
      opacity: look.opacity,
      fillColor: look.fillColor,
      fillOpacity: look.fillOpacity,
      widthPx: look.mixed?.width ? null : look.widthPx,
      lineStyle: look.lineStyle,
      cloudIntensity: group.cloudIntensity ?? undefined,
      startArrowhead: ends?.start,
      endArrowhead: ends?.end,
      penType: group.penType ? group.penType.value : undefined,
      showOpacity: group.opacity !== null,
      showWidth: group.width,
      measure: !group.cloud && !ends,
      mixed: { paint: paintsDiffer(group), lineStyle: look.mixed?.lineStyle },
    },
    set: ({ color, opacity, fillColor, fillOpacity, ...rest }, meta) => {
      if (Object.keys(rest).length > 0) onStyle(rest, { phase: meta?.phase, several: "box" });
      else paint({ color, opacity, fillColor, fillOpacity }, meta);
    },
    setText: () => {},
  };
}

/** The settings row for several picked marks, as Survey's: one change goes to every mark that takes it. */
export function GroupStyleRow({ group, onStyle }: { group: GroupStyle; onStyle: OnStyle }) {
  const { look, words } = group;
  const { mixed } = look;
  const box = (patch: WalkthroughStrokeStylePatch, phase?: StyleMeta["phase"]) => onStyle(patch, { phase, several: "box" });
  const paint = useGroupPaint(look, onStyle);
  const slide = (channel: "opacity" | "fillOpacity") => (value: number | null) =>
    value === null ? box({}, "cancel") : box({ [channel]: value }, "preview");

  const pills = (
    <>
      <ColourCluster
        tool={look.tool}
        color={look.color}
        opacity={look.opacity}
        minOpacity={look.minOpacity}
        mixed={paintsDiffer(group)}
        fillColor={look.fillable ? look.fillColor : undefined}
        fillOpacity={look.fillable ? look.fillOpacity : undefined}
        hasFill={look.fillable}
        swatch={look.fillable}
        lineStyle={look.lineStyle}
        widthPx={look.widthPx}
        onChange={paint}
      />
      <span className="chrome-divider" aria-hidden="true" />
      {group.penType ? (
        <PenTypeMenu value={group.penType.value} onPick={(penType) => box({ penType })} />
      ) : null}
      {group.width ? (
        <WidthPill value={look.widthPx} mixed={mixed?.width} onChange={(widthPx) => box({ widthPx })} />
      ) : null}
      {group.opacity ? (
        <OpacityPill
          kind={group.opacity}
          value={look.opacity}
          color={look.color}
          mixed={mixed?.opacity}
          onPreview={slide("opacity")}
          onChange={(opacity) => box({ opacity })}
        />
      ) : null}
      {group.fillOpacity ? (
        <OpacityPill
          kind="fill"
          value={group.fillOpacity.value}
          color={look.fillColor && look.fillColor !== "none" ? look.fillColor : look.color}
          mixed={group.fillOpacity.mixed}
          onPreview={slide("fillOpacity")}
          onChange={(fillOpacity) => box({ fillOpacity })}
        />
      ) : null}
      {group.lineStyle ? (
        <LineStylePill
          value={look.lineStyle ?? "solid"}
          mixed={mixed?.lineStyle}
          allowCloud={group.cloud}
          onChange={(lineStyle) => box({ lineStyle })}
        />
      ) : null}
      {group.cloudIntensity !== null ? (
        <CloudBumpControl value={group.cloudIntensity} onChange={(cloudIntensity) => box({ cloudIntensity })} />
      ) : null}
      {group.ends ? (
        <EndsPill
          {...group.ends}
          onChange={(side, head) => box(side === "start" ? { startArrowhead: head } : { endArrowhead: head })}
        />
      ) : null}
    </>
  );

  return (
    <div data-testid="stroke-style-panel" data-panel-tool="select" className="flex items-center gap-1.5">
      {words ? (
        <TextToolSettings
          {...words}
          box={pills}
          onInk={(patch, meta) => onStyle(patch, { phase: meta?.phase, several: "words" })}
          onFontSize={(fontSizePx) => onStyle({ fontSizePx }, { several: "words" })}
          onFormat={(textFormat, meta) => onStyle({ textFormat }, { phase: meta?.phase, several: "words" })}
        />
      ) : pills}
    </div>
  );
}
