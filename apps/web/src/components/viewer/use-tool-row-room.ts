"use client";

import { useLayoutEffect } from "react";
import { beginPanelGlide } from "@/lib/panel-glide";
import { viewerScopeFor } from "./viewer-scope";

export const TOOL_ROW_ROOM_VAR = "--tool-row-room";

/**
 * A tool's options row takes its own band above the plan, as Survey's second
 * row does (#947): the plan moves down to make room, and back up when the
 * row goes, in one glide on the panel time (lib/panel-glide.ts). Before, the
 * row lay over the plan and hid the page's top edge at the top of a document.
 * On a phone the row still lies over the plan (markup-chrome.css): pass
 * `shown` false there. The room lives on this viewer's own root
 * (viewer-scope.ts), so another drawing tab never moves.
 */
export function useToolRowRoom(slot: HTMLElement | null | undefined, shown: boolean) {
  useLayoutEffect(() => {
    if (!slot) return;
    const scope = viewerScopeFor(slot);
    if (!scope) return;
    const row = shown ? (slot.firstElementChild as HTMLElement | null) : null;
    const room = `${row?.offsetHeight ?? 0}px`;
    const was = scope.style.getPropertyValue(TOOL_ROW_ROOM_VAR);
    if (was === room) return;
    // The first write is the viewer opening: nothing to glide from.
    const glide = was ? beginPanelGlide(scope) : null;
    scope.style.setProperty(TOOL_ROW_ROOM_VAR, room);
    glide?.play();
  }, [slot, shown]);
  useLayoutEffect(() => {
    if (!slot) return;
    const scope = viewerScopeFor(slot);
    return () => {
      scope?.style.removeProperty(TOOL_ROW_ROOM_VAR);
    };
  }, [slot]);
}
