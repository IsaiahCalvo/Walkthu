"use client";
import {parseZoomPercentInput} from "./survey/utils/pageNavigationMath";

import { useEffect, useRef, useState } from "react";
import { SurveyIcon } from "./survey/SurveyIcon";
import { useTooltip } from "./survey/tabs/Tooltip";
import {
  clampZoomPercent,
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
  const tip = useTooltip();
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
    const parsed=parseZoomPercentInput(value);
    if(parsed===null){setIsEditingPercent(false);return;}
    const nextPercent=clampZoomPercent(parsed);
    setPercentInput(`${nextPercent}%`);
    setIsEditingPercent(false);
    onZoomPercentChange(nextPercent);
  }

  return (
    <div
      className={`flex ${railOpen ? "h-8 min-w-[92px] items-center justify-center gap-0.5 px-1" : "flex-col items-center gap-1"}`}
    >
      <button
        type="button"
        onClick={railOpen ? onZoomOut : onZoomIn}
        aria-label={railOpen ? "Zoom out" : "Zoom in"}
        {...tip(railOpen ? "Zoom out" : "Zoom in", railOpen ? "above" : "left")}
        className="flex h-6 w-6 items-center justify-center rounded text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
      >
        <SurveyIcon name={railOpen ? "minus" : "plus"} size={14} />
      </button>
      {isEditingPercent ? (
        <span className="inline-flex h-5 w-[6ch] items-center justify-center text-[10px] tabular-nums text-[var(--text-secondary)]">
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
              if (event.key.length === 1 && !/[\d.]/.test(event.key)) {
                event.preventDefault();
              }
            }}
            aria-label="Zoom percentage"
            inputMode="numeric"
            pattern="[0-9]*"
            className="h-5 w-[6ch] bg-transparent p-0 text-center text-[10px] tabular-nums text-[var(--text-secondary)] outline-none"
          />
        </span>
      ) : (
        <button
          type="button"
          aria-label="Edit zoom percentage"
          {...tip("Zoom percentage", railOpen ? "above" : "left")}
          onClick={beginPercentEdit}
          className="inline-flex h-5 w-[6ch] items-center justify-center text-[10px] tabular-nums text-[var(--text-secondary)]"
        >
          {percentLabel}
        </button>
      )}
      <button
        type="button"
        onClick={railOpen ? onZoomIn : onZoomOut}
        aria-label={railOpen ? "Zoom in" : "Zoom out"}
        {...tip(railOpen ? "Zoom in" : "Zoom out", railOpen ? "above" : "left")}
        className="flex h-6 w-6 items-center justify-center rounded text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
      >
        <SurveyIcon name={railOpen ? "plus" : "minus"} size={14} />
      </button>
    </div>
  );
}
