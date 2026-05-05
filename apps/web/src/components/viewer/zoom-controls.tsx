"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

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
  activePageNumber: number;
  pageCount: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomPercentChange: (percent: number) => void;
  onPageNumberChange: (pageNumber: number) => void;
  onFitPage: () => void;
  onFitWidth: () => void;
  onFitHeight: () => void;
  placement?: "floating" | "rail";
  railOpen?: boolean;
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

function PageChevron({ direction }: { direction: "back" | "forward" }) {
  return (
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
      {direction === "back" ? <path d="M7.5 2.5 4 6l3.5 3.5" /> : <path d="M4.5 2.5 8 6 4.5 9.5" />}
    </svg>
  );
}

function RailDivider({ railOpen }: { railOpen: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={
        railOpen
          ? "h-8 w-px bg-[var(--border-2)]"
          : "h-px w-8 bg-[var(--border-2)]"
      }
    />
  );
}

export function normalizePageNumberInput(value: string, pageCount: number) {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  const numberValue = Number.parseInt(digits, 10);
  if (!Number.isFinite(numberValue) || numberValue < 1) return "";
  if (pageCount > 0 && numberValue > pageCount) return String(pageCount);
  return String(numberValue);
}

export function ZoomControls({
  scale,
  zoomMode,
  activePageNumber,
  pageCount,
  onZoomIn,
  onZoomOut,
  onZoomPercentChange,
  onPageNumberChange,
  onFitPage,
  onFitWidth,
  onFitHeight,
  placement = "floating",
  railOpen = true,
}: Props) {
  const [fitOpen, setFitOpen] = useState(false);
  const [isEditingPercent, setIsEditingPercent] = useState(false);
  const [percentInput, setPercentInput] = useState("");
  const [isEditingPage, setIsEditingPage] = useState(false);
  const [pageInput, setPageInput] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pageInputRef = useRef<HTMLInputElement | null>(null);
  const fitButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuStyle, setMenuStyle] = useState<CSSProperties | null>(null);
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

  useLayoutEffect(() => {
    if (!fitOpen || placement !== "rail") {
      setMenuStyle(null);
      return;
    }

    const buttonRect = fitButtonRef.current?.getBoundingClientRect();
    if (!buttonRect) return;

    const menuWidth = railOpen ? buttonRect.width : 144;
    const menuHeight = 102;
    const left = railOpen ? buttonRect.left : buttonRect.left - menuWidth - 6;
    const top = railOpen ? buttonRect.top - menuHeight - 6 : buttonRect.bottom - menuHeight;

    setMenuStyle({
      position: "fixed",
      left: Math.max(8, left),
      top: Math.max(96, top),
      width: menuWidth,
      zIndex: 1000,
    });
  }, [fitOpen, placement, railOpen]);

  useEffect(() => {
    if (!isEditingPercent) return;

    inputRef.current?.focus();
    inputRef.current?.select();
  }, [isEditingPercent]);

  useEffect(() => {
    if (!isEditingPage) return;

    pageInputRef.current?.focus();
    pageInputRef.current?.select();
  }, [isEditingPage]);

  const fitHandlers: Record<FitMode, () => void> = {
    "fit-page": onFitPage,
    "fit-width": onFitWidth,
    "fit-height": onFitHeight,
  };

  function beginPercentEdit() {
    setPercentInput(`${percentValue}%`);
    setIsEditingPercent(true);
  }

  function commitPercentEdit(value: string) {
    const digits = value.replace(/\D/g, "");
    const nextPercent = clampPercent(Number(digits || MIN_ZOOM_PERCENT));
    setPercentInput(`${nextPercent}%`);
    setIsEditingPercent(false);
    onZoomPercentChange(nextPercent);
  }

  function clampPercent(value: number) {
    if (value < MIN_ZOOM_PERCENT) return MIN_ZOOM_PERCENT;
    if (value > MAX_ZOOM_PERCENT) return MAX_ZOOM_PERCENT;
    return value;
  }

  function beginPageEdit() {
    setPageInput(String(activePageNumber));
    setIsEditingPage(true);
  }

  function commitPageEdit(value: string) {
    const nextValue = normalizePageNumberInput(value || "1", pageCount);
    const nextPage = Number.parseInt(nextValue || "1", 10);
    setPageInput(String(nextPage));
    setIsEditingPage(false);
    onPageNumberChange(nextPage);
  }

  return (
    <div
      data-testid="zoom-controls"
      data-placement={placement}
      data-open={railOpen}
      className={
        placement === "floating"
          ? "absolute bottom-4 right-[calc(max(var(--notes-rail-width,0px),var(--pin-sidebar-width,0px))+2rem)] z-20 flex items-center gap-0.5 rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-chrome)] p-0.5 shadow-[0_10px_24px_rgba(0,0,0,0.45)] transition-[right] duration-200 ease-out"
          : `flex ${railOpen ? "w-full items-center justify-center gap-1 rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-elev-1)] p-1" : "flex-col items-center gap-1"}`
      }
    >
      <div className={`flex ${railOpen ? "h-8 min-w-[92px] items-center justify-center gap-0.5 px-1" : "flex-col items-center gap-0.5"}`}>
      <button
        type="button"
        onClick={onZoomOut}
        aria-label="Zoom out"
        className="flex h-7 w-7 items-center justify-center rounded text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
      >
        <span aria-hidden="true">−</span>
      </button>
      {isEditingPercent ? (
        <span className="inline-flex h-4 w-[6ch] items-center justify-center text-[10px] tabular-nums text-[var(--text-secondary)]">
          <input
            ref={inputRef}
            value={percentInput}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, "");
              const nextValue =
                Number(digits) > MAX_ZOOM_PERCENT ? String(MAX_ZOOM_PERCENT) : digits;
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
      <button
        type="button"
        onClick={onZoomIn}
        aria-label="Zoom in"
        className="flex h-7 w-7 items-center justify-center rounded text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
      >
        <span aria-hidden="true">+</span>
      </button>
      </div>
      {pageCount > 0 ? (
        <>
        <RailDivider railOpen={railOpen} />
        <div className={`flex ${railOpen ? "h-8 min-w-[104px] items-center justify-center gap-0.5 px-1" : "flex-col items-center gap-0.5"}`}>
            <button
              type="button"
              onClick={() => onPageNumberChange(activePageNumber - 1)}
              disabled={activePageNumber <= 1}
              aria-label="Previous page"
              className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] disabled:pointer-events-none disabled:opacity-35"
            >
              <PageChevron direction="back" />
            </button>
            <div className={`flex ${railOpen ? "items-center gap-0.5" : "flex-col items-center gap-0"}`}>
              {isEditingPage ? (
                <input
                  ref={pageInputRef}
                  value={pageInput}
                  onChange={(event) =>
                    setPageInput(normalizePageNumberInput(event.target.value, pageCount))
                  }
                  onBlur={() => commitPageEdit(pageInput)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.currentTarget.blur();
                    }
                    if (event.key === "Escape") {
                      setIsEditingPage(false);
                    }
                    if (event.key.length === 1 && !/\d/.test(event.key)) {
                      event.preventDefault();
                    }
                  }}
                  aria-label="Page number"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  className={`${railOpen ? "h-4" : "h-[15px]"} w-[3ch] bg-transparent p-0 text-center text-[10px] tabular-nums text-[var(--accent)] outline-none`}
                />
              ) : (
                <button
                  type="button"
                  onClick={beginPageEdit}
                  className={`${railOpen ? "h-4" : "h-[15px]"} rounded px-0.5 text-[10px] leading-[15px] tabular-nums text-[var(--accent)] hover:bg-[var(--bg-elev-2)]`}
                  aria-label="Edit page number"
                >
                  {activePageNumber}
                </button>
              )}
              <span className={`${railOpen ? "h-4" : "h-3"} flex items-center justify-center text-[14px] leading-none tabular-nums text-[var(--text-muted)]`}>
                .
              </span>
              <span className={`${railOpen ? "h-4" : "h-[15px]"} text-[10px] leading-[15px] tabular-nums text-[var(--text-muted)]`}>
                {pageCount}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onPageNumberChange(activePageNumber + 1)}
              disabled={activePageNumber >= pageCount}
              aria-label="Next page"
              className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] disabled:pointer-events-none disabled:opacity-35"
            >
              <PageChevron direction="forward" />
            </button>
        </div>
        </>
      ) : null}
      <RailDivider railOpen={railOpen} />
      <div ref={menuRef} className={`relative ${railOpen ? "h-8 min-w-[104px]" : ""}`}>
        {fitOpen ? (
          <div
            data-testid="fit-menu"
            className="absolute z-[200] rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-chrome)] p-0.5 shadow-[0_10px_24px_rgba(0,0,0,0.45)]"
            style={
              menuStyle ??
              (railOpen
                ? {
                    bottom: "100%",
                    left: 0,
                    width: "100%",
                    marginBottom: 6,
                  }
                : {
                    bottom: 0,
                    right: "100%",
                    width: 144,
                    marginRight: 4,
                  }
              )
            }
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
                className="flex h-8 w-full items-center gap-1.5 rounded px-2 text-left text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:text-[var(--text-primary)]"
              >
                <FitIcon mode={option.id} />
                <span>{option.label}</span>
              </button>
            ))}
          </div>
        ) : null}
        <button
          ref={fitButtonRef}
          type="button"
          onClick={() => setFitOpen((open) => !open)}
          aria-label="Fit options"
          aria-expanded={fitOpen}
          data-active={zoomMode !== "custom"}
          className={`h-8 rounded-[2px] text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:text-[var(--text-primary)] ${railOpen ? "flex w-full items-center justify-between gap-1 px-1.5" : "relative w-9"}`}
        >
          {railOpen ? (
            <>
              <FitIcon mode={selectedFitMode} />
              <span>{getFitLabel(zoomMode)}</span>
            </>
          ) : null}
          <svg
            viewBox="0 0 12 12"
            aria-hidden="true"
            className={railOpen ? "h-3 w-3" : "absolute left-0.5 top-1/2 h-3 w-3 -translate-y-1/2"}
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.8"
          >
            {!railOpen ? (
              <path d="M7.5 2.5 4 6l3.5 3.5" />
            ) : fitOpen ? (
              <path d="M2.5 4.5 6 8 9.5 4.5" />
            ) : (
              <path d="M2.5 7.5 6 4 9.5 7.5" />
            )}
          </svg>
          {!railOpen ? (
            <span className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2">
              <FitIcon mode={selectedFitMode} />
            </span>
          ) : null}
        </button>
      </div>
    </div>
  );
}
