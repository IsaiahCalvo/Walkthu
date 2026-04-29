"use client";

import { useEffect, useRef, useState } from "react";

export type ZoomMode = "custom" | "fit-page" | "fit-width" | "fit-height";
type FitMode = Exclude<ZoomMode, "custom">;

export const FIT_OPTIONS: Array<{ id: FitMode; label: string }> = [
  { id: "fit-page", label: "Fit Page" },
  { id: "fit-width", label: "Fit Width" },
  { id: "fit-height", label: "Fit Height" },
];

type Props = {
  scale: number;
  zoomMode: ZoomMode;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomPercentChange: (percent: number) => void;
  onFitPage: () => void;
  onFitWidth: () => void;
  onFitHeight: () => void;
};

const MIN_ZOOM_PERCENT = 25;
const MAX_ZOOM_PERCENT = 1400;

function FitIcon({ mode }: { mode: FitMode }) {
  const stroke = {
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeWidth: 1.7,
  };

  if (mode === "fit-width") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
        <rect x="4" y="5" width="16" height="14" rx="1.5" {...stroke} />
        <path d="M7 12h10M7 12l3-3M7 12l3 3M17 12l-3-3M17 12l-3 3" {...stroke} />
      </svg>
    );
  }

  if (mode === "fit-height") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
        <rect x="5" y="4" width="14" height="16" rx="1.5" {...stroke} />
        <path d="M12 7v10M12 7l-3 3M12 7l3 3M12 17l-3-3M12 17l3-3" {...stroke} />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
      <rect x="6" y="3" width="12" height="18" rx="1.5" {...stroke} />
      <path d="M9 7h6M9 11h6M9 15h4" {...stroke} />
    </svg>
  );
}

function getFitLabel(zoomMode: ZoomMode) {
  return FIT_OPTIONS.find((option) => option.id === zoomMode)?.label ?? "Fit Page";
}

export function ZoomControls({
  scale,
  zoomMode,
  onZoomIn,
  onZoomOut,
  onZoomPercentChange,
  onFitPage,
  onFitWidth,
  onFitHeight,
}: Props) {
  const [fitOpen, setFitOpen] = useState(false);
  const [isEditingPercent, setIsEditingPercent] = useState(false);
  const [percentInput, setPercentInput] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const percentValue = Math.round(scale * 100);
  const percentLabel = `${percentValue}%`;
  const selectedFitMode: FitMode =
    zoomMode === "fit-width" || zoomMode === "fit-height" ? zoomMode : "fit-page";

  useEffect(() => {
    if (!fitOpen) return;

    function onPointerDown(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        setFitOpen(false);
      }
    }

    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [fitOpen]);

  useEffect(() => {
    if (!isEditingPercent) return;

    inputRef.current?.focus();
    inputRef.current?.select();
  }, [isEditingPercent]);

  const fitHandlers: Record<FitMode, () => void> = {
    "fit-page": onFitPage,
    "fit-width": onFitWidth,
    "fit-height": onFitHeight,
  };

  function beginPercentEdit() {
    setPercentInput(String(percentValue));
    setIsEditingPercent(true);
  }

  function commitPercentEdit(value: string) {
    const nextPercent = clampPercent(Number(value || MIN_ZOOM_PERCENT));
    setPercentInput(String(nextPercent));
    setIsEditingPercent(false);
    onZoomPercentChange(nextPercent);
  }

  function clampPercent(value: number) {
    if (value < MIN_ZOOM_PERCENT) return MIN_ZOOM_PERCENT;
    if (value > MAX_ZOOM_PERCENT) return MAX_ZOOM_PERCENT;
    return value;
  }

  return (
    <div
      data-testid="zoom-controls"
      className="absolute bottom-4 right-[calc(var(--notes-rail-width,0px)+2rem)] z-20 flex items-center gap-0.5 rounded-md border border-[var(--border-2)] bg-[var(--bg-chrome)] p-0.5 shadow-lg transition-[right] duration-200 ease-out"
    >
      <button
        type="button"
        onClick={onZoomOut}
        aria-label="Zoom out"
        className="flex h-7 w-7 items-center justify-center rounded text-[14px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
      >
        <span aria-hidden="true">−</span>
      </button>
      {isEditingPercent ? (
        <span className="flex items-center px-1.5 text-[11px] tabular-nums text-[var(--text-secondary)]">
          <input
            ref={inputRef}
            value={percentInput}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, "");
              const nextValue =
                Number(digits) > MAX_ZOOM_PERCENT ? String(MAX_ZOOM_PERCENT) : digits;
              setPercentInput(nextValue);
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
            className="w-[4ch] bg-transparent p-0 text-right text-[11px] tabular-nums text-[var(--text-secondary)] outline-none"
          />
          <span aria-hidden="true">%</span>
        </span>
      ) : (
        <span
          onDoubleClick={beginPercentEdit}
          className="px-1.5 text-[11px] tabular-nums text-[var(--text-secondary)]"
        >
          {percentLabel}
        </span>
      )}
      <button
        type="button"
        onClick={onZoomIn}
        aria-label="Zoom in"
        className="flex h-7 w-7 items-center justify-center rounded text-[14px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
      >
        <span aria-hidden="true">+</span>
      </button>
      <div className="mx-0.5 h-4 w-px bg-[var(--border-2)]" />
      <div ref={menuRef} className="relative">
        {fitOpen ? (
          <div
            data-testid="fit-menu"
            className="absolute bottom-full left-0 mb-1.5 w-full rounded-md border border-[var(--border-2)] bg-[var(--bg-chrome)] p-0.5 shadow-lg"
          >
            {FIT_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => {
                  fitHandlers[option.id]();
                  setFitOpen(false);
                }}
                data-active={zoomMode === option.id}
                className="flex h-7 w-full items-center gap-1.5 rounded px-1.5 text-left text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:bg-[var(--accent-bg)] data-[active=true]:text-[var(--text-primary)]"
              >
                <FitIcon mode={option.id} />
                <span>{option.label}</span>
              </button>
            ))}
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => setFitOpen((open) => !open)}
          aria-label="Fit options"
          aria-expanded={fitOpen}
          data-active={zoomMode !== "custom"}
          className="flex h-7 w-24 items-center justify-between gap-1 rounded px-1.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:bg-[var(--accent-bg)] data-[active=true]:text-[var(--text-primary)]"
        >
          <FitIcon mode={selectedFitMode} />
          <span>{getFitLabel(zoomMode)}</span>
          <svg
            viewBox="0 0 12 12"
            aria-hidden="true"
            className="h-3 w-3"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.8"
          >
            {fitOpen ? <path d="M2.5 4.5 6 8 9.5 4.5" /> : <path d="M2.5 7.5 6 4 9.5 7.5" />}
          </svg>
        </button>
      </div>
    </div>
  );
}
