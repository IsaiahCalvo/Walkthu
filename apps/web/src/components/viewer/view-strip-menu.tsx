"use client";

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
export function ViewToolButtons({ calm = false }: { calm?: boolean } = {}) {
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
      <div role="group" aria-label="View tools" className="view-card-calm__tools">
        {suiteMatch ? <PaperButton calm /> : null}
        {suiteMatch ? <ThinLinesButton calm /> : null}
        {pageGridEnabled ? (
          <PageGridButton size={pageGridSize} onChoose={choosePageGrid} placement="strip" calm />
        ) : null}
        {darkPagesEnabled ? (
          <DarkPagesButton on={darkPagesOn} onToggle={toggleDarkPages} placement="strip" calm />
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
