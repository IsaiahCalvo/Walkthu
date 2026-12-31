import { useEffect, useLayoutEffect, useRef } from "react";

import { DRAWING_COLUMN_MIN, isPhoneLayout } from "@/lib/phone-layout";

import { SIDE_STRIP_WIDTH } from "./side-rail-look";

/**
 * On a tablet or a small window two open side panels left a sliver of the
 * plan (38px on an upright iPad). As in Survey (src/sidebar/panelLayoutStore.js),
 * the plan always keeps its room: the panel opened last stays and the one
 * opened first closes. A phone has its own rule, one sheet at a time.
 */
type OpenPanel = { width: number; close: (() => void) | null };

/** Each walk's open side panels, the one opened first in front. */
const walks = new Map<string, Set<OpenPanel>>();

/** Which of these panels close in a window this wide, first opened first. */
export function panelsThatGiveWay<Panel extends OpenPanel>(windowWidth: number, panels: Panel[]): Panel[] {
  const last = panels.at(-1);
  let plan = windowWidth - 2 * SIDE_STRIP_WIDTH - panels.reduce((sum, panel) => sum + panel.width, 0);
  const closing: Panel[] = [];
  for (const panel of panels) {
    if (plan >= DRAWING_COLUMN_MIN) break;
    if (panel === last || !panel.close) continue;
    closing.push(panel);
    plan += panel.width;
  }
  return closing;
}

function makeRoom(walkthroughId: string) {
  if (isPhoneLayout()) return;
  for (const panel of panelsThatGiveWay(window.innerWidth, [...(walks.get(walkthroughId) ?? [])])) panel.close?.();
}

/** A side panel says it is open, how wide it is, and how to close it (null: it stays). */
export function useSidePanelRoom(walkthroughId: string, open: boolean, width: number, close: (() => void) | null) {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  const closes = close !== null;
  // Before paint, so the plan is never drawn in the sliver.
  useLayoutEffect(() => {
    if (!open) return;
    const panel: OpenPanel = { width, close: closes ? () => closeRef.current?.() : null };
    const panels = walks.get(walkthroughId) ?? new Set<OpenPanel>();
    walks.set(walkthroughId, panels.add(panel));
    const fit = () => makeRoom(walkthroughId);
    fit();
    window.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("resize", fit);
      panels.delete(panel);
      if (panels.size === 0) walks.delete(walkthroughId);
    };
  }, [closes, open, walkthroughId, width]);
}
