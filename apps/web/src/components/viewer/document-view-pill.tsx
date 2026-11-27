"use client";

import { PAGE_SPREADS, setPageSpread, usePageSpreadSetting, type PageSpread } from "./page-spread";
import { usePageGrid } from "./page-grid";
import { ZoomPageControl } from "./zoom-page-control";
import { isWebFeatureOn } from "@/lib/release-channel";
import { useEffect, useState } from "react";

/**
 * Survey's bottom-center document pill: the file name, page n / m, and
 * view-mode buttons. Zoom stays on the right rail.
 */
export function DocumentViewPill({
  name,
  activePageNumber,
  pageCount,
  onPageNumberChange,
}: {
  name: string;
  activePageNumber: number;
  pageCount: number;
  onPageNumberChange: (pageNumber: number) => void;
}) {
  const spread = usePageSpreadSetting();
  const [spreadsEnabled, setSpreadsEnabled] = useState(false);
  const [gridEnabled, gridSize, setGrid] = usePageGrid();
  useEffect(() => {
    queueMicrotask(() => setSpreadsEnabled(isWebFeatureOn("page-spreads")));
  }, []);

  const viewModes: Array<{ id: string; label: string; pressed: boolean; onClick: () => void }> = [];
  if (spreadsEnabled) {
    for (const option of PAGE_SPREADS) {
      viewModes.push({
        id: option.id,
        label: option.label,
        pressed: spread === option.id && gridSize === "off",
        onClick: () => {
          if (gridSize !== "off") setGrid("off");
          setPageSpread(option.id as PageSpread);
        },
      });
    }
  }
  if (gridEnabled) {
    viewModes.push({
      id: "grid",
      label: "Grid",
      pressed: gridSize !== "off",
      onClick: () => setGrid(gridSize === "off" ? "normal" : "off"),
    });
  }

  return (
    <div
      data-testid="document-view-pill"
      className="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex max-w-[min(92%,640px)] -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-3 py-1 shadow-[var(--shadow-float)]"
    >
      <div className="min-w-0 max-w-[220px] truncate text-[12px] font-medium text-[var(--text-primary)]" title={name}>
        {name}
      </div>
      {pageCount > 0 ? (
        <>
          <span className="h-4 w-px shrink-0 bg-[var(--border-2)]" aria-hidden="true" />
          <ZoomPageControl
            activePageNumber={activePageNumber}
            pageCount={pageCount}
            railOpen
            onPageNumberChange={onPageNumberChange}
          />
        </>
      ) : null}
      {viewModes.length > 0 ? (
        <>
          <span className="h-4 w-px shrink-0 bg-[var(--border-2)]" aria-hidden="true" />
          <div className="flex items-center gap-0.5" role="group" aria-label="View">
            {viewModes.map((mode) => (
              <button
                key={mode.id}
                type="button"
                aria-pressed={mode.pressed}
                onClick={mode.onClick}
                className={`h-6 rounded-full px-2 text-[11px] font-medium ${
                  mode.pressed
                    ? "bg-[var(--bg-elev-3)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
