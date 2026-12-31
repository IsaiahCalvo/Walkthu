"use client";

import { useSyncExternalStore } from "react";
import { readMarkSnapping, subscribeMarkSnapping, writeMarkSnapping } from "./selection/mark-snapping";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { useDarkPages } from "./dark-pages";
import { setMarksHidden, useMarksHidden } from "./marks-hidden";
import { DarkPagesButton, HideMarksButton } from "./view-tool-buttons";
import { viewToolLook } from "./view-card-layout";
import { PageGridButton, PaperButton, ThinLinesButton } from "./view-tool-menus";

// Nightly "view-strip": the view tools (Page grid, Dark pages) sit in the
// Page fit View card (view-card.tsx), as in Survey's View card off Page fit.
// Each one works and shows on and off as it does on the left rail.

/** The view tool buttons, for the Page fit View card. `calm` (Nightly
 * "suite-match"): Survey's foot, five equal cells, each an icon over one
 * short word (view-card-layout.ts). */
export function ViewToolButtons({ calm = false, phone = false }: { calm?: boolean; phone?: boolean } = {}) {
  const snapping = useSyncExternalStore(subscribeMarkSnapping, readMarkSnapping, () => true);
  const [darkPagesEnabled, darkPagesOn, toggleDarkPages] = useDarkPages();
  const pageGridEnabled = useWebFeatureOn("page-grid");
  // Nightly "suite-match": Survey's Paper and Thin lines first and Hide
  // marks last, in Survey's order (view-card-layout.ts).
  const suiteMatch = useWebFeatureOn("suite-match");
  const allMarksHidden = useMarksHidden();
  const toggleMarks = () => setMarksHidden(!allMarksHidden);
  if (!darkPagesEnabled && !pageGridEnabled && !suiteMatch) return null;
  if (calm) {
    const look = viewToolLook(phone);
    const tools = (
      <>
        {suiteMatch ? <PaperButton calm phone={phone} /> : null}
        {suiteMatch ? <ThinLinesButton calm phone={phone} /> : null}
        <PageGridButton calm phone={phone} />
        {phone ? (
          <button type="button" role="switch" aria-label="Snapping" aria-checked={snapping}
            className={look.tool} data-on={snapping} data-tip="Snapping" onClick={() => writeMarkSnapping(!snapping)}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M3 3v5a5 5 0 0 0 10 0V3h-3v5a2 2 0 0 1-4 0V3zM3 6h3m4 0h3" />
            </svg>
            <span className={look.word}>Snap</span>
          </button>
        ) : null}
        {darkPagesEnabled ? (
          <DarkPagesButton on={darkPagesOn} onToggle={toggleDarkPages} placement="strip" calm phone={phone} />
        ) : null}
        {suiteMatch ? (
          <HideMarksButton hidden={allMarksHidden} onToggle={toggleMarks} calm phone={phone} />
        ) : null}
      </>
    );
    // The phone's drawer lays them out itself (ViewSheet.jsx).
    return phone ? tools : <div role="group" aria-label="View tools" className="view-card-calm__tools">{tools}</div>;
  }
  return (
    <div role="group" aria-label="View tools" className="flex flex-row items-center gap-0.5">
      {suiteMatch ? <PaperButton /> : null}
      {suiteMatch ? <ThinLinesButton /> : null}
      <PageGridButton />
      {darkPagesEnabled ? (
        <DarkPagesButton on={darkPagesOn} onToggle={toggleDarkPages} placement="strip" />
      ) : null}
      {suiteMatch ? <HideMarksButton hidden={allMarksHidden} onToggle={toggleMarks} /> : null}
    </div>
  );
}
