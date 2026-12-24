"use client";

import { usePhoneBackLayer } from "@/lib/back-layer";
import { useLightPopover } from "@/lib/dismiss-rules";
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
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { useViewerMode } from "./viewer-mode";
import { ViewCardBody } from "./view-card";
import { isValueMenuPress } from "./view-tool-menus";
import { leavingProps, useExitPresence } from "./use-exit-presence";
import { SIDE_STRIP_WIDTH } from "./side-rail-look";
import { VIEW_CARD_GAP, VIEW_CARD_VIEWPORT_INSET, viewCardWidth } from "./view-card-layout";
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

// Title, the Fit row, the divider and the tool row, with the card's padding.
const VIEW_CARD_BASE_HEIGHT = 128;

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
  // Nightly "view-strip": Page fit opens Survey's View card instead of the
  // plain fit list. Share links (not edit mode) keep the list.
  const { mode } = useViewerMode();
  const viewCard = useWebFeatureOn("view-strip") && mode === "edit";
  // Nightly "suite-match": match the Survey View card.
  const calmCard = useWebFeatureOn("suite-match") && viewCard;
  const cardWidth = viewCardWidth(calmCard);
  const fitButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [menuStyle, setMenuStyle] = useState<CSSProperties | null>(null);
  const desktopViewCard = placement === "rail" && viewCard;
  const [menuShown, menuLeaving] = useExitPresence(fitOpen);
  const viewMotion = menuLeaving
    ? "pointer-events-none [animation:wt-view-out_var(--motion-menu-exit)_var(--ease-in)_forwards]"
    : "[animation:wt-view-in_var(--motion-menu)_var(--ease-out)]";
  const menuMotion = railOpen
    ? menuLeaving
      ? "pointer-events-none [animation:wt-card-out-up_var(--motion-menu-exit)_var(--ease-in)_forwards]"
      : "[animation:wt-card-in-up_var(--motion-menu)_var(--ease-out)]"
    : menuLeaving
      ? "pointer-events-none [animation:wt-strip-out_var(--motion-menu-exit)_var(--ease-in)_forwards]"
      : "[animation:wt-strip-in_var(--motion-menu)_var(--ease-out)]";
  const activeMenuStyle = menuShown && placement === "rail" ? menuStyle : null;
  const selectedFitMode = getSelectedFitMode(zoomMode);
  const fitHandlers: Record<FitMode, () => void> = {
    "fit-page": onFitPage,
    "fit-width": onFitWidth,
    "fit-height": onFitHeight,
  };

  // The shared dismiss rules (lib/dismiss-rules.ts): a press outside closes
  // the card and still does its job; Escape closes a menu inside the card
  // (Page grid) first, then the card, and focus goes back to its button.
  useLightPopover(fitOpen, {
    refs: [menuRef],
    close: (reason, event) => {
      if (isValueMenuPress(event)) return;
      setFitOpen(false);
      if (reason === "escape") fitButtonRef.current?.focus();
    },
  });
  usePhoneBackLayer(fitOpen, () => setFitOpen(false));

  const updateRailMenuStyle = useCallback(() => {
    const buttonRect = fitButtonRef.current?.getBoundingClientRect();
    if (!buttonRect) return;
    const menuHeight = panelRef.current ? panelRef.current.scrollHeight + 2 : viewCard
        ? VIEW_CARD_BASE_HEIGHT + (spreadsEnabled ? 36 : 0)
        : spreadsEnabled
          ? FIT_MENU_BASE_HEIGHT + 5 + PAGE_SPREADS.length * 32
          : FIT_MENU_BASE_HEIGHT;
    const viewportHeight = window.innerHeight;
    const style = getRailFitMenuStyle({ buttonRect, railOpen, menuHeight, viewportHeight });
    // At a desk Survey's View card stands off the rail and the window's foot by the same gap.
    const strip = viewCard && !railOpen
      ? fitButtonRef.current?.closest('[data-testid="global-workspace-panel"]')?.getBoundingClientRect()
      : undefined;
    if (strip) style.top = Math.max(96, strip.bottom - VIEW_CARD_GAP - menuHeight);
    const availableHeight = viewportHeight - Number(style.top) - 8;
    if (availableHeight < menuHeight) {
      style.maxHeight = availableHeight;
      style.overflowY = "auto";
    }
    if (viewCard) {
      const width = Math.min(cardWidth, Math.max(1, window.innerWidth - VIEW_CARD_VIEWPORT_INSET));
      style.width = width;
      style.left = Math.max(8, Math.min(window.innerWidth - width - 8, railOpen ? buttonRect.left : strip ? strip.right - SIDE_STRIP_WIDTH - VIEW_CARD_GAP - width : buttonRect.left - width - 6));
    }
    setMenuStyle(style);
  }, [railOpen, spreadsEnabled, viewCard, cardWidth]);

  useLayoutEffect(() => {
    if (!fitOpen || placement !== "rail") return;
    updateRailMenuStyle();
    const content = panelRef.current?.firstElementChild;
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(updateRailMenuStyle) : null;
    if (content) observer?.observe(content);
    window.addEventListener("resize", updateRailMenuStyle);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateRailMenuStyle);
    };
  }, [fitOpen, placement, updateRailMenuStyle]);

  return (
    <div
      ref={menuRef}
      className={`relative ${railOpen ? "h-8 min-w-[104px]" : "flex h-6 items-center pointer-coarse:h-11"}`}
    >
      <button
        ref={fitButtonRef}
        type="button"
        onClick={() => {
          if (!fitOpen && placement === "rail") {
            updateRailMenuStyle();
          }
          setFitOpen((open) => !open);
        }}
        aria-label={viewCard ? "View" : "Fit options"}
        data-tip={viewCard && !fitOpen ? "View" : undefined}
        data-tip-side={viewCard ? "left" : undefined}
        aria-haspopup={viewCard ? "dialog" : undefined}
        aria-expanded={fitOpen}
        data-active={zoomMode !== "custom"}
        className={`${railOpen ? "h-8" : "h-6"} rounded-[6px] text-[11px] text-[var(--text-2)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)] active:bg-[var(--pressed)] active:transition-none ${railOpen ? "flex w-full items-center justify-between gap-1 px-1.5" : "relative w-9 pointer-coarse:h-11 pointer-coarse:w-11"}`}
      >
        {railOpen ? (
          <>
            <FitIcon mode={selectedFitMode} />
            <span>{viewCard ? "View" : getFitLabel(zoomMode)}</span>
          </>
        ) : null}
        <svg
          viewBox="0 0 12 12"
          aria-hidden="true"
          className={
            railOpen
              ? "h-3 w-3"
              : "absolute left-0.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2"
          }
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={railOpen ? 1.5 : 0.75}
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
      {/* The card comes after its button, so Tab from View goes into it (#951). */}
      {menuShown ? (
        <div
          ref={panelRef}
          data-testid="fit-menu"
          data-chrome-rail={viewCard ? "true" : undefined}
          {...(desktopViewCard ? leavingProps(menuLeaving) : { "data-leaving": menuLeaving ? "" : undefined })}
          role={viewCard ? "dialog" : undefined}
          aria-label={viewCard ? "View" : undefined}
          className={`absolute z-[200] rounded-[8px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] ${calmCard ? "" : "p-1"} ${viewCard ? "max-w-[calc(100vw-72px)]" : ""} shadow-[var(--shadow-popover)] ${desktopViewCard ? viewMotion : menuMotion}`}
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
                  width: viewCard ? cardWidth : 144,
                  marginRight: 4,
                })
          }
        >
          {viewCard ? (
            <ViewCardBody
              zoomMode={zoomMode}
              fitHandlers={fitHandlers}
              spreadsEnabled={spreadsEnabled}
              spread={spread}
            />
          ) : null}
          {!viewCard && FIT_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => {
                fitHandlers[option.id]();
                setFitOpen(false);
              }}
              data-active={zoomMode === option.id}
              className="flex h-8 w-full items-center gap-1.5 rounded px-2 text-left text-[11px] text-[var(--text-2)] hover:bg-[var(--bg-elev-2)]"
            >
              <FitIcon mode={option.id} />
              <span>{option.label}</span>
            </button>
          ))}
          {spreadsEnabled && !viewCard ? (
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
                  className="flex h-8 w-full items-center gap-1.5 rounded px-2 text-left text-[11px] text-[var(--text-2)] hover:bg-[var(--bg-elev-2)]"
                >
                  <SpreadIcon spread={option.id} />
                  <span>{option.label}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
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
