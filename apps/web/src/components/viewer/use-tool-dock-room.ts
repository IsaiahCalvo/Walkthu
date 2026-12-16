"use client";

import { useLayoutEffect } from "react";
import { beginPanelGlide } from "@/lib/panel-glide";
import { viewerScopeFor } from "./viewer-scope";

export const TOOL_DOCK_ROOM_VAR = "--tool-dock-room";

/**
 * The pinned tools bar at the foot of the viewer takes its own band, as a
 * tool's options row does at the top (use-tool-row-room.ts, #947). The bar
 * is opaque and runs the full width, so before this the plan's lower part
 * sat under it: on a phone a walk opened with the page cut off at the bottom
 * (#1098). The viewer's viewport now stops above the bar, so every fit and
 * clamp places the page in the room that shows. The room lives on this
 * viewer's own root (viewer-scope.ts), so another drawing tab never moves.
 */
export function useToolDockRoom(shell: HTMLElement | null | undefined, bottom: boolean) {
  useLayoutEffect(() => {
    if (!shell) return;
    const scope = viewerScopeFor(shell);
    if (!scope) return;
    const room = `${bottom ? shell.offsetHeight : 0}px`;
    const was = scope.style.getPropertyValue(TOOL_DOCK_ROOM_VAR);
    if (was === room) return;
    // The first write is the viewer opening: nothing to glide from.
    const glide = was ? beginPanelGlide(scope) : null;
    scope.style.setProperty(TOOL_DOCK_ROOM_VAR, room);
    glide?.play();
  }, [shell, bottom]);
  useLayoutEffect(() => {
    if (!shell) return;
    const scope = viewerScopeFor(shell);
    return () => {
      scope?.style.removeProperty(TOOL_DOCK_ROOM_VAR);
    };
  }, [shell]);
}
