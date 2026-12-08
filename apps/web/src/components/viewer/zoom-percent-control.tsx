"use client";

import { useEffect, useRef, useState } from "react";
import {
  clampZoomPercent,
  MIN_ZOOM_PERCENT,
  normalizeZoomPercentInput,
} from "./zoom-controls-model";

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
    <button
      type="button"
      onClick={onZoomOut}
      aria-label="Zoom out"
      className="flex h-6 w-6 items-center justify-center rounded text-[13px] max-sm:h-11 max-sm:w-11 pointer-coarse:h-11 pointer-coarse:w-11 text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M5 12h14" /></svg>
    </button>
  );
  const zoomIn = (
    <button
      type="button"
      onClick={onZoomIn}
      aria-label="Zoom in"
      className="flex h-6 w-6 items-center justify-center rounded text-[13px] max-sm:h-11 max-sm:w-11 pointer-coarse:h-11 pointer-coarse:w-11 text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
    </button>
  );

  return (
    <div
      className={`flex ${railOpen ? "h-8 min-w-[92px] items-center justify-center gap-0.5 px-1" : "flex-col items-center gap-0.5"}`}
    >
      {/* Tab follows the screen (#953): on the closed rail the buttons
          stand in a column, Zoom in on top; in a row, Zoom out leads. */}
      {railOpen ? zoomOut : zoomIn}
      {isEditingPercent ? (
        <span className="inline-flex h-4 w-[6ch] items-center justify-center text-[10px] tabular-nums text-[var(--text-secondary)]">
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
            className="h-4 w-[6ch] bg-transparent p-0 text-center text-[10px] tabular-nums text-[var(--text-secondary)] outline-none"
          />
        </span>
      ) : (
        <span
          onDoubleClick={beginPercentEdit}
          className="inline-flex h-4 w-[6ch] items-center justify-center text-[10px] tabular-nums text-[var(--text-secondary)]"
        >
          {percentLabel}
        </span>
      )}
      {railOpen ? zoomIn : zoomOut}
    </div>
  );
}
