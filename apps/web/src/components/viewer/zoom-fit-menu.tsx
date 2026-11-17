"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { FitIcon } from "./zoom-control-primitives";
import { isWebFeatureOn } from "@/lib/release-channel";
import { PAGE_SPREADS, setPageSpread, usePageSpreadSetting } from "./page-spread";
import {
  FIT_MENU_BASE_HEIGHT,
  FIT_OPTIONS,
  getFitLabel,
  getRailFitMenuStyle,
  getSelectedFitMode,
  type FitMode,
  type ZoomMode,
} from "./zoom-controls-model";

export function ZoomFitMenu({
  zoomMode,
  placement,
  railOpen,
  onFitPage,
  onFitWidth,
  onFitHeight,
}: {
  zoomMode: ZoomMode;
  placement: "floating" | "rail";
  railOpen: boolean;
  onFitPage: () => void;
  onFitWidth: () => void;
  onFitHeight: () => void;
}) {
  const [fitOpen, setFitOpen] = useState(false);
  const [spreadsEnabled, setSpreadsEnabled] = useState(false);
  const spread = usePageSpreadSetting();
  useEffect(() => {
    queueMicrotask(() => setSpreadsEnabled(isWebFeatureOn("page-spreads")));
  }, []);
  const fitButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuStyle, setMenuStyle] = useState<CSSProperties | null>(null);
  const activeMenuStyle = fitOpen && placement === "rail" ? menuStyle : null;
  const selectedFitMode = getSelectedFitMode(zoomMode);
  const fitHandlers: Record<FitMode, () => void> = {
    "fit-page": onFitPage,
    "fit-width": onFitWidth,
    "fit-height": onFitHeight,
  };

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

  const updateRailMenuStyle = useCallback(() => {
    const buttonRect = fitButtonRef.current?.getBoundingClientRect();
    if (!buttonRect) return;
    setMenuStyle(
      getRailFitMenuStyle({
        buttonRect,
        railOpen,
        // The page view rows: a 5px divider gap, then 32px a row.
        menuHeight: spreadsEnabled
          ? FIT_MENU_BASE_HEIGHT + 5 + PAGE_SPREADS.length * 32
          : FIT_MENU_BASE_HEIGHT,
        viewportHeight: window.innerHeight,
      }),
    );
  }, [railOpen, spreadsEnabled]);

  useLayoutEffect(() => {
    if (!fitOpen || placement !== "rail") return;
    const frame = window.requestAnimationFrame(updateRailMenuStyle);
    return () => window.cancelAnimationFrame(frame);
  }, [fitOpen, placement, updateRailMenuStyle]);

  return (
    <div
      ref={menuRef}
      className={`relative ${railOpen ? "h-8 min-w-[104px]" : "flex h-9 items-center"}`}
    >
      {fitOpen ? (
        <div
          data-testid="fit-menu"
          className="absolute z-[200] rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-chrome)] p-0.5 shadow-[0_10px_24px_rgba(0,0,0,0.45)]"
          style={
            activeMenuStyle ??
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
                })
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
          {spreadsEnabled ? (
            <div role="group" aria-label="Page view" className="mt-0.5 border-t border-[var(--border-2)] pt-0.5">
              {PAGE_SPREADS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={spread === option.id}
                  data-active={spread === option.id}
                  onClick={() => {
                    setPageSpread(option.id);
                    setFitOpen(false);
                  }}
                  className="flex h-8 w-full items-center gap-1.5 rounded px-2 text-left text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:text-[var(--text-primary)]"
                >
                  <SpreadIcon spread={option.id} />
                  <span>{option.label}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      <button
        ref={fitButtonRef}
        type="button"
        onClick={() => {
          if (!fitOpen && placement === "rail") {
            updateRailMenuStyle();
          }
          setFitOpen((open) => !open);
        }}
        aria-label="Fit options"
        aria-expanded={fitOpen}
        data-active={zoomMode !== "custom"}
        className={`${railOpen ? "h-8" : "h-6"} rounded-[2px] text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:text-[var(--text-primary)] ${railOpen ? "flex w-full items-center justify-between gap-1 px-1.5" : "relative w-9"}`}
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
          className={
            railOpen
              ? "h-3 w-3"
              : "absolute left-0.5 top-1/2 h-3 w-3 -translate-y-1/2"
          }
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
  );
}

function SpreadIcon({ spread }: { spread: "single" | "double" | "cover" }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.3">
      {spread === "single" ? <rect x="5" y="2.5" width="6" height="11" rx="0.5" /> : null}
      {spread === "double" ? (
        <>
          <rect x="1.5" y="2.5" width="6" height="11" rx="0.5" />
          <rect x="8.5" y="2.5" width="6" height="11" rx="0.5" />
        </>
      ) : null}
      {spread === "cover" ? (
        <>
          <rect x="8.5" y="2.5" width="6" height="11" rx="0.5" />
          <path d="M1.5 2.5h6v11h-6" strokeDasharray="1.5 1.5" />
        </>
      ) : null}
    </svg>
  );
}
