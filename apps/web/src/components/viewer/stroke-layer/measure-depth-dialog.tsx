"use client";

import { useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { buttonClass } from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import {
  MEASURE_UNITS,
  type DepthMeasureKind,
  type MeasureScale,
} from "@/lib/measure/measure-scale";
import { usePhoneLayout } from "@/lib/phone-layout";
import MeasureDepthSheet from "@/vendor/survey-viewer/src/mobile/MeasureDepthSheet.jsx";
import { measureDepthText, readMeasureDepthText } from "@/vendor/survey-viewer/src/utils/measure/measureScale";
import { lengthHint } from "@/vendor/survey-viewer/src/utils/measure/realLength";
import "./measure-scale-dialog.css";

const WORDS: Record<DepthMeasureKind, { title: string; sum: string; field: string }> = {
  wallArea: { title: "Wall area", sum: "Outline length × height", field: "Wall height" },
  volume: { title: "Volume", sum: "Area × depth", field: "Depth" },
};

/**
 * Survey's card for a Wall area's height or a Volume's depth
 * (MeasureDepthDialog.jsx), asked when the tool is picked. The number is in
 * the page scale's unit, so 8 on a 1/4" = 1' page means 8 feet.
 * A phone asks in Survey's drawer (MeasureDepthSheet.jsx).
 */
export function MeasureDepthDialog({
  kind,
  initialDepth,
  scale,
  onApply,
  onCancel,
}: {
  kind: DepthMeasureKind;
  initialDepth: number;
  scale: MeasureScale | null;
  onApply: (depth: number) => void;
  onCancel: () => void;
}) {
  const phone = usePhoneLayout();
  const [value, setValue] = useState(measureDepthText(initialDepth));
  const fieldRef = useRef<HTMLInputElement | null>(null);
  const { title, sum, field } = WORDS[kind];
  const unit = scale?.unit ?? "in";
  const depth = readMeasureDepthText(value, scale, initialDepth);
  const hint = depth ? null : lengthHint(value, unit);

  if (phone) {
    return (
      <MeasureDepthSheet
        kind={kind}
        title={title}
        value={value}
        onType={setValue}
        unit={MEASURE_UNITS[unit].label}
        scale={scale}
        hint={hint}
        ready={Boolean(depth)}
        onUse={() => depth && onApply(depth)}
        onClose={onCancel}
      />
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (depth) onApply(depth);
  };

  return createPortal(
    <DialogScrim
      onClose={onCancel}
      className="z-[1000] py-4"
      // A press beside the card keeps it open: closing would draw with the old depth.
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        fieldRef.current?.focus();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={`${title} depth`}
        data-measure-depth-dialog=""
        className="measure-scale__card"
        onSubmit={submit}
      >
        <div className="measure-scale__head">
          <div className="min-w-0">
            <div className="measure-scale__title">{title}</div>
            <div className="measure-scale__sub">
              {sum}
              {scale ? ` · page scale ${scale.label}` : " · no page scale yet"}
            </div>
          </div>
          <DialogCloseButton onClick={onCancel} touchTarget />
        </div>
        <div className="measure-scale__body">
          <label className="measure-scale__label" htmlFor="measure-depth">
            {field} ({MEASURE_UNITS[unit].label})
          </label>
          <input
            ref={fieldRef}
            id="measure-depth"
            autoFocus
            // Text, not number: a number field turns 8,5 into 85.
            type="text"
            inputMode="decimal"
            autoComplete="off"
            className="measure-scale__field"
            aria-invalid={Boolean(hint)}
            aria-describedby="measure-depth-hint"
            placeholder="0"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <div id="measure-depth-hint" role="status" className="measure-scale__hint">
            {hint}
          </div>
        </div>
        <div className="measure-scale__foot">
          <button type="button" className={`${buttonClass("ghost")} measure-scale__btn`} onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className={`${buttonClass("primary")} measure-scale__btn`} disabled={!depth}>
            Use
          </button>
        </div>
      </form>
    </DialogScrim>,
    document.body,
  );
}
