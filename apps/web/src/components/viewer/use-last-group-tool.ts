"use client";

import { useEffect, useState } from "react";

/**
 * The tool a toolbar group opens on: the last one used, by key or by click,
 * kept between visits (Survey PDFViewer.jsx, lastDrawTool and lastShapeTool).
 */
export function useLastGroupTool<Id extends string>(activeTool: Id, tools: readonly { id: Id }[], key: string): Id {
  const [last, setLast] = useState<Id>(() => {
    try {
      const kept = window.localStorage.getItem(key);
      return tools.find(({ id }) => id === kept)?.id ?? tools[0].id;
    } catch {
      return tools[0].id;
    }
  });
  const used = tools.some(({ id }) => id === activeTool);
  // Before paint, so the group's button never shows the tool before it.
  if (used && last !== activeTool) setLast(activeTool);
  useEffect(() => {
    if (!used) return;
    try {
      window.localStorage.setItem(key, activeTool);
    } catch {
      // Storage off: remembered until the page closes.
    }
  }, [activeTool, key, used]);
  return last;
}
