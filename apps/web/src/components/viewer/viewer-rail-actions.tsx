"use client";

import { useWebFeatureOn } from "@/lib/use-web-feature";
import { useDarkPages } from "./dark-pages";
import { usePageGrid } from "./page-grid";
import { useThinLines } from "./thin-lines";
import { FavoriteToolsRailButton } from "./favorite-tools-rail-button";
import { LaserRulerRailButtons } from "./laser-ruler-rail-buttons";
import { DarkPagesButton, PageGridButton } from "./view-tool-buttons";

// The left rail's foot tools: the pinned tools button while the bar is
// hidden, the laser and ruler, the page grid and dark pages. Share and
// export moved to the top bar (viewer-share-menu.tsx), where Survey has them.
// With the Nightly "view-strip" flag the page grid and dark pages move into
// the right rail's View row (view-strip-menu.tsx). Their hooks stay here
// either way: this rail is always mounted, so a saved choice applies on load.
export function ViewerRailActions() {
  const [darkPagesEnabled, darkPagesOn, toggleDarkPages] = useDarkPages();
  const [pageGridEnabled, pageGridSize, choosePageGrid] = usePageGrid();
  const viewStripOn = useWebFeatureOn("view-strip");
  // Nightly "suite-match": the saved Thin lines level applies on load.
  useThinLines(useWebFeatureOn("suite-match"));

  return (
    <>
      <FavoriteToolsRailButton />
      <LaserRulerRailButtons />
      {pageGridEnabled && !viewStripOn ? (
        <PageGridButton size={pageGridSize} onChoose={choosePageGrid} placement="rail" />
      ) : null}
      {darkPagesEnabled && !viewStripOn ? (
        <DarkPagesButton on={darkPagesOn} onToggle={toggleDarkPages} placement="rail" />
      ) : null}
    </>
  );
}
