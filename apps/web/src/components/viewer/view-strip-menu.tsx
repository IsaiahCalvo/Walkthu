"use client";

import { useDarkPages } from "./dark-pages";
import { usePageGrid } from "./page-grid";
import { DarkPagesButton, PageGridButton } from "./view-tool-buttons";

// Nightly "view-strip": the view tools (Page grid, Dark pages) sit in the
// Page fit View card (view-card.tsx), as in Survey's View card off Page fit.
// Each one works and shows on and off as it does on the left rail.

/** The view tool buttons, for the Page fit View card. */
export function ViewToolButtons() {
  const [darkPagesEnabled, darkPagesOn, toggleDarkPages] = useDarkPages();
  const [pageGridEnabled, pageGridSize, choosePageGrid] = usePageGrid();
  if (!darkPagesEnabled && !pageGridEnabled) return null;
  return (
    <div role="group" aria-label="View tools" className="flex flex-row items-center gap-0.5">
      {pageGridEnabled ? (
        <PageGridButton size={pageGridSize} onChoose={choosePageGrid} placement="strip" />
      ) : null}
      {darkPagesEnabled ? (
        <DarkPagesButton on={darkPagesOn} onToggle={toggleDarkPages} placement="strip" />
      ) : null}
    </div>
  );
}
