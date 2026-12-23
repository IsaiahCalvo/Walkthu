"use client";

import { useEffect, useRef, useState } from "react";
import {
  clampZoomPercent,
  MAX_ZOOM_PERCENT,
  MIN_ZOOM_PERCENT,
  normalizeZoomPercentInput,
} from "./zoom-controls-model";
import { FooterSlot, RAIL_BUTTON, RAIL_VALUE, RailGlyph } from "./zoom-control-primitives";

export function ZoomPercentControl({
  percentValue,
  railOpen,
  onZoomIn,
  onZoomOut,
  onZoomPercentChange,
}: {
  percentValue: number;
  railOpen: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomPercentChange: (percent: number) => void;
}) {
  const [isEditingPercent, setIsEditingPercent] = useState(false);
  const [percentInput, setPercentInput] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const percentLabel = `${percentValue}%`;

  useEffect(() => {
    if (!isEditingPercent) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [isEditingPercent]);

  function beginPercentEdit() {
    setPercentInput(percentLabel);
    setIsEditingPercent(true);
  }

  function commitPercentEdit(value: string) {
    const digits = value.replace(/\D/g, "");
    const nextPercent = clampZoomPercent(Number(digits || MIN_ZOOM_PERCENT));
    setPercentInput(`${nextPercent}%`);
    setIsEditingPercent(false);
    onZoomPercentChange(nextPercent);
  }

  const zoomOut = (
    <button type="button" onClick={onZoomOut} aria-label="Zoom out" data-tip-side="left" className={RAIL_BUTTON}>
      <RailGlyph name="minus" />
    </button>
  );
  const zoomIn = (
    <button type="button" onClick={onZoomIn} aria-label="Zoom in" data-tip-side="left" className={RAIL_BUTTON}>
      <RailGlyph name="plus" />
    </button>
  );

  return (
    <div className={`flex items-center ${railOpen ? "h-8 min-w-[92px] justify-center gap-0.5 px-1" : "flex-col gap-1"}`}>
      {/* Tab follows the screen (#953): on the closed rail the buttons
          stand in a column, Zoom in on top; in a row, Zoom out leads. */}
      {railOpen ? zoomOut : zoomIn}
      {isEditingPercent ? (
        <span className={`${RAIL_VALUE} text-[10px] font-medium text-[var(--text-2)]`}>
          <FooterSlot widest={`${MAX_ZOOM_PERCENT}%`}>
            <input
              ref={inputRef}
              value={percentInput}
              onChange={(event) => {
                const nextValue = normalizeZoomPercentInput(event.target.value);
                setPercentInput(nextValue ? `${nextValue}%` : "");
              }}
              onBlur={() => commitPercentEdit(percentInput)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.currentTarget.blur();
                }
                if (event.key === "Escape") {
                  setIsEditingPercent(false);
                }
                if (event.key.length === 1 && !/\d/.test(event.key)) {
                  event.preventDefault();
                }
              }}
              aria-label="Zoom percentage"
              inputMode="numeric"
              pattern="[0-9]*"
              className="absolute inset-0 w-full bg-transparent p-0 text-center tabular-nums outline-none"
            />
          </FooterSlot>
        </span>
      ) : (
        <button
          type="button"
          onClick={beginPercentEdit}
          aria-label={`Zoom ${percentLabel}`}
          data-tip="Zoom level: click to type a percentage"
          data-tip-side="left"
          className={`${RAIL_VALUE} text-[10px] font-medium text-[var(--text-2)] hover:bg-[var(--hover)] active:bg-[var(--pressed)]`}
        >
          <FooterSlot widest={`${MAX_ZOOM_PERCENT}%`}>
            <span className="justify-self-center [grid-area:1/1]">{percentLabel}</span>
          </FooterSlot>
        </button>
      )}
      {railOpen ? zoomIn : zoomOut}
    </div>
  );
}
