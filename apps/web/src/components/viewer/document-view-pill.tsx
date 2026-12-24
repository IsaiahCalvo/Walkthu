"use client";

import { usePhoneBackLayer } from "@/lib/back-layer";
import { useLightPopover } from "@/lib/dismiss-rules";
import { useExitCopyRef } from "@/lib/exit-copy";
import { useEffect, useMemo, useRef, useState } from "react";
import { isWebFeatureOn } from "@/lib/release-channel";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import type { SheetEntry } from "./floor-rail-model";
import {
  PAGE_SPREADS,
  setPageSpread,
  usePageSpreadSetting,
  type PageSpread,
} from "./page-spread";
import { useViewerMode } from "./viewer-mode";
import { ViewCardBody } from "./view-card";
import { viewCardWidth } from "./view-card-layout";
import { FitIcon } from "./zoom-control-primitives";
import {
  FIT_OPTIONS,
  getSelectedFitMode,
  type FitMode,
  type ZoomMode,
} from "./zoom-controls-model";
import { ClearSearch } from "@/components/clear-search";

type Props = {
  documentName: string;
  sheetEntries: SheetEntry[];
  activePageNumber: number;
  pageCount: number;
  zoomMode: ZoomMode;
  onPageNumberChange: (pageNumber: number) => void;
  onFitPage: () => void;
  onFitWidth: () => void;
  onFitHeight: () => void;
  /** suite-match: show only on phones; page and fit sit on the right rail. */
  phoneOnly?: boolean;
};

function SpreadGlyph({ spread }: { spread: PageSpread }) {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 16 16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinejoin="round"
    >
      {spread === "single" ? (
        <rect x="3.5" y="2" width="9" height="12" rx="1" />
      ) : null}
      {spread === "double" ? (
        <>
          <rect x="1.75" y="2.5" width="5.5" height="11" rx="1" />
          <rect x="8.75" y="2.5" width="5.5" height="11" rx="1" />
        </>
      ) : null}
      {spread === "cover" ? (
        <>
          <rect x="1.75" y="2.5" width="5.5" height="11" rx="1" strokeDasharray="2 1.5" />
          <rect x="8.75" y="2.5" width="5.5" height="11" rx="1" />
        </>
      ) : null}
    </svg>
  );
}

export function DocumentViewPill({
  documentName,
  sheetEntries,
  activePageNumber,
  pageCount,
  zoomMode,
  onPageNumberChange,
  onFitPage,
  onFitWidth,
  onFitHeight,
  phoneOnly = false,
}: Props) {
  const effectivePageCount = Math.max(pageCount, sheetEntries.length, 1);
  const clampedPage = Math.min(Math.max(activePageNumber, 1), effectivePageCount);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [spreadsEnabled, setSpreadsEnabled] = useState(() =>
    isWebFeatureOn("page-spreads"),
  );
  const spread = usePageSpreadSetting();
  const { mode } = useViewerMode();
  const viewCard = useWebFeatureOn("view-strip") && mode === "edit";
  // Nightly "suite-match": Survey's calm View card, 320px wide.
  const calmCard = useWebFeatureOn("suite-match") && viewCard;

  const pillRef = useRef<HTMLDivElement | null>(null);
  const pickerButtonRef = useRef<HTMLButtonElement | null>(null);
  const viewButtonRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    queueMicrotask(() => setSpreadsEnabled(isWebFeatureOn("page-spreads")));
  }, []);

  // The shared dismiss rules (lib/dismiss-rules.ts): a press outside closes
  // the open card and still does its job, a press on the bare page only
  // closes it, and Escape closes only the topmost thing (a menu inside the
  // View card first), giving focus back to the card's button.
  useLightPopover(pickerOpen || viewOpen, {
    refs: [pillRef],
    close: (reason) => {
      const wasPicker = pickerOpen;
      setPickerOpen(false);
      setViewOpen(false);
      if (reason !== "escape") return;
      (wasPicker ? pickerButtonRef : viewButtonRef).current?.focus();
    },
  });
  usePhoneBackLayer(pickerOpen || viewOpen, () => {
    setPickerOpen(false);
    setViewOpen(false);
  });
  // Each card rises 8px out of the pill as it comes and sinks back as it goes.
  const pickerExitRef = useExitCopyRef<HTMLDivElement>("menu");
  const viewExitRef = useExitCopyRef<HTMLDivElement>("menu");

  useEffect(() => {
    if (pickerOpen) {
      searchInputRef.current?.focus();
    } else {
      setQuery("");
    }
  }, [pickerOpen]);

  const filteredEntries = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return sheetEntries;
    return sheetEntries.filter((entry) => {
      const label = `page ${entry.sheetNumber} ${entry.title ?? ""}`.toLowerCase();
      return label.includes(trimmed);
    });
  }, [query, sheetEntries]);

  const selectedFitMode = getSelectedFitMode(zoomMode);
  const fitHandlers: Record<FitMode, () => void> = {
    "fit-page": onFitPage,
    "fit-width": onFitWidth,
    "fit-height": onFitHeight,
  };

  return (
    <div className="document-view-pill-wrap" data-phone-only={phoneOnly ? "true" : undefined}>
      <div
        ref={pillRef}
        data-testid="document-view-pill"
        data-panel-glide="move"
        role="toolbar"
        aria-label="Document and view"
        className="document-view-pill"
      >
        <button
          type="button"
          className="document-view-pill__btn document-view-pill__step"
          aria-label="Previous page"
          disabled={clampedPage <= 1}
          onClick={() => onPageNumberChange(clampedPage - 1)}
          data-tip="Previous page"
          data-tip-side="top"
        >
          <svg
            width={14}
            height={14}
            viewBox="0 0 16 16"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M10 3.5 5.5 8 10 12.5" />
          </svg>
        </button>

        <button
          ref={pickerButtonRef}
          type="button"
          data-testid="document-view-pill-picker"
          className="document-view-pill__picker"
          aria-haspopup="listbox"
          aria-expanded={pickerOpen}
          aria-label={`Page ${clampedPage} of ${effectivePageCount}: ${documentName}`}
          onClick={() => {
            setViewOpen(false);
            setPickerOpen((open) => !open);
          }}
        >
          <span className="document-view-pill__name">{documentName}</span>
          <span
            className="document-view-pill__count"
            data-testid="document-view-pill-count"
          >
            {clampedPage} / {effectivePageCount}
          </span>
          <svg
            width={12}
            height={12}
            viewBox="0 0 12 12"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="shrink-0 opacity-75"
          >
            <path d="M3 4.5 6 7.5 9 4.5" />
          </svg>
        </button>

        <button
          type="button"
          className="document-view-pill__btn document-view-pill__step"
          aria-label="Next page"
          disabled={clampedPage >= effectivePageCount}
          onClick={() => onPageNumberChange(clampedPage + 1)}
          data-tip="Next page"
          data-tip-side="top"
        >
          <svg
            width={14}
            height={14}
            viewBox="0 0 16 16"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 3.5 10.5 8 6 12.5" />
          </svg>
        </button>

        <span className="document-view-pill__rule" aria-hidden="true" />

        {spreadsEnabled ? (
          <div
            role="radiogroup"
            aria-label="Page view"
            className="document-view-pill__views"
          >
            {PAGE_SPREADS.map((option) => {
              const active = spread === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={`${option.label} page view`}
                  data-spread-option={option.id}
                  data-active={active}
                  className={`document-view-pill__btn${active ? " is-picked" : ""}`}
                  onClick={() => setPageSpread(option.id)}
                  data-tip={`${option.label} pages`}
                  data-tip-side="top"
                >
                  <SpreadGlyph spread={option.id} />
                </button>
              );
            })}
          </div>
        ) : null}

        <button
          ref={viewButtonRef}
          type="button"
          data-testid="document-view-pill-view-button"
          className={`document-view-pill__btn${viewOpen ? " is-picked" : ""}`}
          aria-label={viewCard ? "View" : "Fit options"}
          aria-expanded={viewOpen}
          data-active={zoomMode !== "custom"}
          data-tip={viewCard && !viewOpen ? "View" : !viewOpen ? "Fit options" : undefined}
          data-tip-side="top"
          onClick={() => {
            setPickerOpen(false);
            setViewOpen((open) => !open);
          }}
        >
          <FitIcon mode={selectedFitMode} />
        </button>

        {pickerOpen ? (
          <div
            ref={pickerExitRef}
            data-testid="document-view-pill-picker-menu"
            data-menu-motion="up"
            className="document-view-pill__popover document-view-pill__picker-popover"
          >
            {sheetEntries.length > 1 ? (
              <input
                ref={searchInputRef}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search pages"
                aria-label="Search pages"
                className="document-view-pill__search"
              />
            ) : null}
            <div
              role="listbox"
              aria-label="Pages"
              className="document-view-pill__list"
            >
              {filteredEntries.length === 0 ? (
                <div className="px-2 py-2 text-[12px] text-[var(--text-muted)]">
                  No pages match.
                  <ClearSearch query={query} onClear={() => setQuery("")} />
                </div>
              ) : (
                filteredEntries.map((entry) => {
                  const selected = entry.sheetNumber === clampedPage;
                  const cleanTitle = entry.title?.trim();
                  const fallbackLabel = `Page ${entry.sheetNumber}`;
                  const showSubtitle =
                    Boolean(cleanTitle) &&
                    cleanTitle.toLowerCase() !== fallbackLabel.toLowerCase();
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`document-view-pill__row${selected ? " is-picked" : ""}`}
                      onClick={() => {
                        setPickerOpen(false);
                        onPageNumberChange(entry.sheetNumber);
                      }}
                    >
                      <span className="flex min-w-0 flex-1 flex-col text-left">
                        <span className="truncate font-semibold text-[var(--text-primary)]">
                          {fallbackLabel}
                        </span>
                        {showSubtitle ? (
                          <span className="truncate text-[11px] text-[var(--text-muted)]">
                            {cleanTitle}
                          </span>
                        ) : null}
                      </span>
                      {selected ? (
                        <svg
                          width={12}
                          height={12}
                          viewBox="0 0 12 12"
                          aria-hidden="true"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={1.8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="shrink-0"
                        >
                          <path d="M2.25 6.25 4.75 8.75 9.75 3.5" />
                        </svg>
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        ) : null}

        {viewOpen ? (
          <div
            ref={viewExitRef}
            data-testid="fit-menu"
            data-menu-motion="up"
            role={viewCard ? "dialog" : undefined}
            aria-label={viewCard ? "View" : undefined}
            className="document-view-pill__popover document-view-pill__view-popover"
            style={{ width: viewCard ? viewCardWidth(calmCard) : 164 }}
          >
            {viewCard ? (
              <ViewCardBody
                zoomMode={zoomMode}
                fitHandlers={fitHandlers}
                spreadsEnabled={spreadsEnabled}
                spread={spread}
              />
            ) : (
              FIT_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => {
                    fitHandlers[option.id]();
                    setViewOpen(false);
                  }}
                  data-active={zoomMode === option.id}
                  className="flex h-8 w-full items-center gap-1.5 rounded px-2 text-left text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:text-[var(--text-primary)]"
                >
                  <FitIcon mode={option.id} />
                  <span>{option.label}</span>
                </button>
              ))
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
