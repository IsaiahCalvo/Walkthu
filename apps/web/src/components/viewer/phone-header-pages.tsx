"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { usePageScroll, usePageSpread, spreadIndex } from "./page-spread";
import { ViewCardBody } from "./view-card";
import { useDarkPages } from "./dark-pages";
import { setMarksHidden, useMarksHidden } from "./marks-hidden";
import { PAGE_GRID_SIZES, usePageGrid } from "./page-grid";
import { usePhoneWidth } from "./use-phone-width";
import { leavingProps } from "./use-exit-presence";
import { useViewerMode } from "./viewer-mode";
import {
  FIT_OPTIONS,
  MAX_ZOOM_PERCENT,
  MIN_ZOOM_PERCENT,
  normalizePageNumberInput,
  type FitMode,
  type ZoomMode,
} from "./zoom-controls-model";
import "./phone-header-pages.css";

// Nightly "suite-match": page and fit on a phone the way Survey has them
// (Survey: src/mobile/MobilePdfViewerChrome.jsx, MobilePdfViewerHeader, and
// mobilePdfViewer.css `.mobile-pdf-header__pages`). Survey's phone has no
// floating page pill at the foot of the page; the header carries the page:
// a back chevron, a pill with two tap zones (the "n / N" fraction opens a
// typed page jump, the chevron opens the zoom and fit menu), and a forward
// chevron. The menu holds zoom out, the live percent and zoom in, then the
// three fits (a pick closes it), then the page grid and dark pages, then
// Hide marks, which Survey's phone keeps in its menu.
// Rendered on phones only (under 640px); the right rail carries page and
// fit from 640px up.

type Props = {
  activePageNumber: number;
  pageCount: number;
  scale: number;
  zoomMode: ZoomMode;
  onPageNumberChange: (pageNumber: number, step?: boolean) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitPage: () => void;
  onFitWidth: () => void;
  onFitHeight: () => void;
};

function Chevron({ direction }: { direction: "back" | "forward" | "down" }) {
  const path =
    direction === "back" ? "M10 3.5 5.5 8 10 12.5" : direction === "forward" ? "M6 3.5 10.5 8 6 12.5" : "M3 4.5 6 7.5 9 4.5";
  const box = direction === "down" ? 12 : 16;
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${box} ${box}`}
      width={direction === "down" ? 11 : 18}
      height={direction === "down" ? 11 : 18}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

function Check() {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" width={14} height={14} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.25 6.25 4.75 8.75 9.75 3.5" />
    </svg>
  );
}

export function PhoneHeaderPages(props: Props) {
  // Phones only: from 640px the right rail has page and fit, and a second
  // set of page buttons would only repeat it.
  const isPhone = usePhoneWidth();
  if (!isPhone) return null;
  return <PhoneHeaderPagesBody {...props} />;
}

function PhoneHeaderPagesBody({
  activePageNumber,
  pageCount,
  scale,
  zoomMode,
  onPageNumberChange,
  onZoomIn,
  onZoomOut,
  onFitPage,
  onFitWidth,
  onFitHeight,
}: Props) {
  const count = Math.max(pageCount, 1);
  const page = Math.min(Math.max(activePageNumber, 1), count);
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // The menu drops 8px from the bar and back, on the menu times (#653). It
  // stays for its exit only while that animation runs: none runs under
  // Reduce motion, so it goes at once.
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuWasOpen, setMenuWasOpen] = useState(menuOpen);
  const [menuLeaving, setMenuLeaving] = useState(false);
  if (menuOpen !== menuWasOpen) {
    setMenuWasOpen(menuOpen);
    setMenuLeaving(!menuOpen);
  }
  const menuShown = menuOpen || menuLeaving;
  useLayoutEffect(() => {
    if (!menuLeaving) return;
    const menu = menuRef.current;
    const running = typeof menu?.getAnimations === "function" && menu.getAnimations().length > 0;
    if (!running) {
      setMenuLeaving(false);
      return;
    }
    // In case animationend never comes (the tab hidden mid-exit).
    const timer = window.setTimeout(() => setMenuLeaving(false), 250);
    return () => window.clearTimeout(timer);
  }, [menuLeaving]);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  // Enter commits and closes the field; the blur that may follow must not
  // commit a second time.
  const committedRef = useRef(false);
  const { mode } = useViewerMode();
  // The view tools, as on the View card: edit mode only, as there.
  const [darkPagesEnabled, darkPagesOn, toggleDarkPages] = useDarkPages();
  const [pageGridEnabled, pageGridSize, choosePageGrid] = usePageGrid();
  const showViewTools = mode === "edit";
  const viewStrip = useWebFeatureOn("view-strip");
  const spreadsEnabled = useWebFeatureOn("page-spreads");
  const showViewCard = showViewTools && viewStrip;
  const paged = usePageScroll() === "paged";
  const spread = usePageSpread();
  const step = (delta: number) => paged ? onPageNumberChange(page + delta, true) : onPageNumberChange(page + delta);
  // Survey's phone keeps Hide marks in its menu (the phone has no right
  // rail); the "Marks hidden · Show" note over the page brings them back.
  const allMarksHidden = useMarksHidden();
  const percent = Math.round(scale * 100);
  const fitHandlers: Record<FitMode, () => void> = {
    "fit-page": onFitPage,
    "fit-width": onFitWidth,
    "fit-height": onFitHeight,
  };

  useEffect(() => {
    if (!editing) return;
    committedRef.current = false;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      if (menuRef.current?.contains(document.activeElement)) {
        menuButtonRef.current?.focus();
      }
      setMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  function commit(value: string) {
    if (committedRef.current) return;
    committedRef.current = true;
    setEditing(false);
    const next = normalizePageNumberInput(value, count);
    if (!next) return;
    const target = Number.parseInt(next, 10);
    if (target !== page) onPageNumberChange(target);
  }

  return (
    <div ref={rootRef} data-testid="phone-header-pages" className="phone-header-pages">
      <button
        type="button"
        className="phone-header-pages__nav"
        aria-label="Previous page"
        disabled={paged ? spreadIndex(spread, page - 1) === 0 : page <= 1}
        onClick={() => step(-1)}
      >
        <Chevron direction="back" />
      </button>

      <div className="phone-header-pages__pill" data-open={editing || menuOpen ? "true" : undefined}>
        {editing ? (
          <span className="phone-header-pages__frac">
            <input
              ref={inputRef}
              className="phone-header-pages__input"
              aria-label="Page number"
              inputMode="numeric"
              maxLength={4}
              defaultValue={String(page)}
              onChange={(event) => {
                const clean = event.target.value.replace(/\D/g, "");
                if (clean !== event.target.value) event.target.value = clean;
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") commit(event.currentTarget.value);
                else if (event.key === "Escape") {
                  event.stopPropagation();
                  committedRef.current = true;
                  setEditing(false);
                }
              }}
              onBlur={(event) => commit(event.currentTarget.value)}
            />
            <span className="phone-header-pages__total">/ {count}</span>
          </span>
        ) : (
          <button
            type="button"
            className="phone-header-pages__frac"
            aria-label="Jump to page"
            onClick={() => {
              setMenuOpen(false);
              setEditing(true);
            }}
          >
            {page}
            <span className="phone-header-pages__total">/ {count}</span>
          </button>
        )}
        <button
          type="button"
          ref={menuButtonRef}
          className="phone-header-pages__chevron"
          aria-label={showViewCard ? "View" : "Zoom and fit options"}
          data-tip={showViewCard ? "View" : undefined}
          aria-haspopup={showViewCard ? "dialog" : true}
          aria-expanded={menuOpen}
          onClick={() => {
            setEditing(false);
            setMenuOpen((open) => !open);
          }}
        >
          <Chevron direction="down" />
        </button>

        {menuShown ? (
          <div
            data-testid="phone-header-zoom-menu"
            className="phone-header-pages__menu"
            data-view={showViewCard || undefined}
            style={showViewCard ? { "--phone-header-view-top": `${(rootRef.current?.getBoundingClientRect().bottom ?? 40) + 8}px` } as CSSProperties : undefined}
            role={showViewCard && !menuLeaving ? "dialog" : undefined}
            aria-label={showViewCard ? "View" : undefined}
            ref={menuRef}
            {...leavingProps(menuLeaving)}
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget && menuLeaving) setMenuLeaving(false);
            }}
          >
            <div role="group" aria-label="Zoom level" className="phone-header-pages__steppers">
              <button type="button" aria-label="Zoom out" disabled={percent <= MIN_ZOOM_PERCENT} onClick={onZoomOut}>
                <svg aria-hidden="true" viewBox="0 0 16 16" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round">
                  <path d="M3.5 8h9" />
                </svg>
              </button>
              <span className="phone-header-pages__percent" aria-live="polite">{`${percent}%`}</span>
              <button type="button" aria-label="Zoom in" disabled={percent >= MAX_ZOOM_PERCENT} onClick={onZoomIn}>
                <svg aria-hidden="true" viewBox="0 0 16 16" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round">
                  <path d="M3.5 8h9M8 3.5v9" />
                </svg>
              </button>
            </div>
            {showViewCard ? (
              <ViewCardBody zoomMode={zoomMode} fitHandlers={fitHandlers} spreadsEnabled={spreadsEnabled} spread="single" phone />
            ) : <>
            <div role="listbox" aria-label="Zoom and fit mode" className="phone-header-pages__rows">
              {FIT_OPTIONS.map((option) => {
                const on = zoomMode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="option"
                    aria-selected={on}
                    data-active={on ? "true" : undefined}
                    onClick={() => {
                      fitHandlers[option.id]();
                      setMenuOpen(false);
                    }}
                  >
                    <span>{option.label}</span>
                    {on ? <Check /> : null}
                  </button>
                );
              })}
            </div>
            {showViewTools && pageGridEnabled ? (
              <div className="phone-header-pages__rows">
                <button
                  type="button"
                  aria-pressed={pageGridSize !== "off"}
                  data-active={pageGridSize !== "off" ? "true" : undefined}
                  onClick={() => choosePageGrid(pageGridSize === "off" ? "normal" : "off")}
                >
                  <span>Page grid</span>
                  {pageGridSize !== "off" ? <Check /> : null}
                </button>
                {pageGridSize !== "off" ? (
                  <div role="radiogroup" aria-label="Grid size" className="phone-header-pages__sizes">
                    {PAGE_GRID_SIZES.map((size) => (
                      <button
                        key={size.id}
                        type="button"
                        role="radio"
                        aria-checked={pageGridSize === size.id}
                        onClick={() => choosePageGrid(size.id)}
                      >
                        {size.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
            {showViewTools && darkPagesEnabled ? (
              <div className="phone-header-pages__rows">
                <button
                  type="button"
                  aria-pressed={darkPagesOn}
                  data-active={darkPagesOn ? "true" : undefined}
                  onClick={toggleDarkPages}
                >
                  <span>Dark pages</span>
                  {darkPagesOn ? <Check /> : null}
                </button>
              </div>
            ) : null}
            <div className="phone-header-pages__rows">
              <button
                type="button"
                data-phone-hide-marks=""
                aria-pressed={allMarksHidden}
                data-active={allMarksHidden ? "true" : undefined}
                onClick={() => {
                  setMarksHidden(!allMarksHidden);
                  setMenuOpen(false);
                }}
              >
                <span>{allMarksHidden ? "Show marks" : "Hide marks"}</span>
              </button>
            </div>
            </>}
          </div>
        ) : null}
      </div>

      <button
        type="button"
        className="phone-header-pages__nav"
        aria-label="Next page"
        disabled={paged ? spreadIndex(spread, page - 1) === spreadIndex(spread, count - 1) : page >= count}
        onClick={() => step(1)}
      >
        <Chevron direction="forward" />
      </button>
    </div>
  );
}
