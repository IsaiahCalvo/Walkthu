"use client";

// Walkthru's view and input settings, handed to Survey's page engine
// (KAL-953). The engine reads Survey's own setting stores
// (vendor/survey-viewer/src/utils/pageSpreadSetting.js, pencilMode.js);
// Walkthru's View card and Draw settings stay the place you change them, and
// this copies each change across as it happens.

import { useEffect } from "react";
import {
  setPageContinuous,
  setPageDirection,
  setPageSpreadMode,
} from "@/vendor/survey-viewer/src/utils/pageSpreadSetting.js";
import { DRAW_MODES, setDrawMode } from "@/vendor/survey-viewer/src/utils/pencilMode.js";
import { useGridColumnsSetting, usePageScroll, usePageSpread, type GridColumns, type PageScroll, type PageSpread } from "../page-spread";
import { useDrawInputSettings } from "../stroke-layer/draw-input-settings";

/** Walkthru's page view in Survey's words. */
export function surveySpreadSettings(spread: PageSpread, columns: GridColumns, scroll: PageScroll) {
  return {
    spread: spread === "grid" ? `grid-${columns}` : spread,
    direction: scroll === "across" ? "horizontal" : "vertical",
    continuous: scroll !== "paged",
  } as const;
}

export function useEngineSettingsBridge() {
  const spread = usePageSpread();
  const scroll = usePageScroll();
  const columns = useGridColumnsSetting();
  const { stylusOnly } = useDrawInputSettings();
  useEffect(() => {
    const next = surveySpreadSettings(spread, columns, scroll);
    setPageSpreadMode(next.spread);
    setPageDirection(next.direction);
    setPageContinuous(next.continuous);
  }, [columns, scroll, spread]);
  useEffect(() => {
    setDrawMode(stylusOnly ? DRAW_MODES.PEN : DRAW_MODES.TOUCH);
  }, [stylusOnly]);
}
