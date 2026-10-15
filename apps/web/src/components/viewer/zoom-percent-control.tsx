"use client";

import { useEffect, useRef, useState } from "react";
import {
  clampZoomPercent,
  MIN_ZOOM_PERCENT,
  normalizeZoomPercentInput,
} from "./zoom-controls-model";
import styles from "./zoom-controls.module.css";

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
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const cancelled = useRef(false);
  const restoreFocus = useRef(false);
  const percentLabel = `${percentValue}%`;

  useEffect(() => {
    if (!isEditingPercent) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [isEditingPercent]);

  function beginPercentEdit() {
    cancelled.current = false;
    restoreFocus.current = false;
    setPercentInput(percentLabel);
    setIsEditingPercent(true);
  }

  function commitPercentEdit(value: string) {
    const digits = value.replace(/\D/g, "");
    const nextPercent = clampZoomPercent(Number(digits || MIN_ZOOM_PERCENT));
    setPercentInput(`${nextPercent}%`);
    setIsEditingPercent(false);
    onZoomPercentChange(nextPercent);
    if (restoreFocus.current) requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }));
  }

  return (
    <div
      className={`flex ${railOpen ? "h-8 min-w-[92px] items-center justify-center gap-0.5 px-1" : "flex-col items-center gap-0.5"}`}
    >
      <button
        type="button"
        onClick={onZoomOut}
        aria-label="Zoom out"
        className="flex h-7 w-7 items-center justify-center rounded text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
      >
        <span aria-hidden="true">-</span>
      </button>
      {isEditingPercent ? (
        <span className={`${styles.percentField} inline-flex h-4 w-[6ch] items-center justify-center text-[10px] tabular-nums text-[var(--text-secondary)]`}>
          <input
            ref={inputRef}
            value={percentInput}
            onChange={(event) => {
              const nextValue = normalizeZoomPercentInput(event.target.value);
              setPercentInput(nextValue ? `${nextValue}%` : "");
            }}
            onBlur={() => { if (!cancelled.current) commitPercentEdit(percentInput); }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                restoreFocus.current = true;
                event.currentTarget.blur();
              }
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                cancelled.current = true;
                setIsEditingPercent(false);
                requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }));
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
        <button ref={buttonRef} type="button" aria-label="Edit zoom percentage"
          onClick={beginPercentEdit}
          className={`${styles.percentButton} ${styles.percentField} inline-flex h-4 w-[6ch] items-center justify-center rounded text-[10px] tabular-nums text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]`}
        >
          {percentLabel}
        </button>
      )}
      <button
        type="button"
        onClick={onZoomIn}
        aria-label="Zoom in"
        className="flex h-7 w-7 items-center justify-center rounded text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
      >
        <span aria-hidden="true">+</span>
      </button>
    </div>
  );
}
