"use client";

import { useLayoutEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { SurveyMeasureMark } from "@/vendor/survey-viewer/src/utils/measure/measureScale";
import MeasureEditPopover from "@/vendor/survey-viewer/src/components/MeasureEditPopover";
import type { MeasureScale } from "@/lib/measure/measure-scale";
import "./measurement-card.css";

/** A picked measurement (or the first of several), as Survey's card reads it. */
export type PickedMeasure = { id: string; mark: SurveyMeasureMark; scale: MeasureScale | null };
/** What the card asks to change; Survey's applyMeasureEdit takes it. */
export type MeasureChanges = Record<string, unknown>;

const tip = (label: string, side: string) => ({ "data-tip": label, "data-tip-side": side });

/**
 * Survey's Measurement card on the quick bar. The card places itself against
 * its parent, and the bar scrolls what is too wide for it, so the parent here
 * is an empty box that lies over the bar.
 */
export function MeasurementCard({
  barRef,
  place,
  measure,
  onPatch,
  onClose,
}: {
  barRef: RefObject<HTMLElement | null>;
  place: { left: number; top: number; side: "above" | "below" };
  measure: PickedMeasure;
  onPatch: (changes: MeasureChanges) => void;
  onClose: () => void;
}) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const measureBar = () => setSize({ width: bar.offsetWidth, height: bar.offsetHeight });
    measureBar();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measureBar);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [barRef]);
  if (!size) return null;
  return createPortal(
    <div
      className="measurement-card-host"
      data-survey-part=""
      style={{ left: place.left, top: place.top, ...size }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <MeasureEditPopover
        key={measure.id}
        measure={measure}
        onPatch={onPatch}
        onClose={onClose}
        side={place.side}
        tip={tip}
        tipSide={place.side}
      />
    </div>,
    document.body,
  );
}
