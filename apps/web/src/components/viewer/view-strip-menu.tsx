"use client";

import { useSyncExternalStore } from "react";
import { readMarkSnapping, subscribeMarkSnapping, writeMarkSnapping } from "./selection/mark-snapping";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { useDarkPages } from "./dark-pages";
import { setMarksHidden, useMarksHidden } from "./marks-hidden";
import { usePageGrid } from "./page-grid";
import { DarkPagesButton, HideMarksButton, PageGridButton } from "./view-tool-buttons";
import { PaperButton, ThinLinesButton } from "./view-tool-menus";

// Nightly "view-strip": the view tools (Page grid, Dark pages) sit in the
// Page fit View card (view-card.tsx), as in Survey's View card off Page fit.
// Each one works and shows on and off as it does on the left rail.

/** The view tool buttons, for the Page fit View card. `calm` (Nightly
 * "suite-match"): Survey's foot, five equal cells, each an icon over one
 * short word (view-card-layout.ts). */
export function ViewToolButtons({ calm = false, phone = false }: { calm?: boolean; phone?: boolean } = {}) {
  const snapping = useSyncExternalStore(subscribeMarkSnapping, readMarkSnapping, () => true);
  const [darkPagesEnabled, darkPagesOn, toggleDarkPages] = useDarkPages();
  const [pageGridEnabled, pageGridSize, choosePageGrid] = usePageGrid();
  // Nightly "suite-match": Survey's Paper and Thin lines first and Hide
  // marks last, in Survey's order (view-card-layout.ts).
  const suiteMatch = useWebFeatureOn("suite-match");
  const allMarksHidden = useMarksHidden();
  const toggleMarks = () => setMarksHidden(!allMarksHidden);
  if (!darkPagesEnabled && !pageGridEnabled && !suiteMatch) return null;
  if (calm) {
    return (
      <div role="group" aria-label="View tools" className="view-card-calm__tools" data-phone={phone || undefined}>
        {suiteMatch ? <PaperButton calm /> : null}
        {suiteMatch ? <ThinLinesButton calm /> : null}
        {pageGridEnabled ? (
          <PageGridButton size={pageGridSize} onChoose={choosePageGrid} placement="strip" calm />
        ) : null}
        {darkPagesEnabled ? (
          <DarkPagesButton on={darkPagesOn} onToggle={toggleDarkPages} placement="strip" calm />
        ) : null}
        {phone ? (
          <div className="view-card-calm__cell-wrap">
          <button type="button" role="switch" aria-label="Snapping" aria-checked={snapping}
            className="view-card-calm__tool" data-on={snapping} data-tip="Snapping" onClick={() => writeMarkSnapping(!snapping)}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M3 3v5a5 5 0 0 0 10 0V3h-3v5a2 2 0 0 1-4 0V3zM3 6h3m4 0h3" />
            </svg>
            <span className="view-card-calm__word">Snap</span>
          </button>
          </div>
        ) : null}
        {suiteMatch ? (
          <HideMarksButton hidden={allMarksHidden} onToggle={toggleMarks} calm />
        ) : null}
      </div>
    );
  }
  return (
    <div role="group" aria-label="View tools" className="flex flex-row items-center gap-0.5">
      {suiteMatch ? <PaperButton /> : null}
      {suiteMatch ? <ThinLinesButton /> : null}
      {pageGridEnabled ? (
        <PageGridButton size={pageGridSize} onChoose={choosePageGrid} placement="strip" />
      ) : null}
      {darkPagesEnabled ? (
        <DarkPagesButton on={darkPagesOn} onToggle={toggleDarkPages} placement="strip" />
      ) : null}
      {suiteMatch ? <HideMarksButton hidden={allMarksHidden} onToggle={toggleMarks} /> : null}
    </div>
  );
}
