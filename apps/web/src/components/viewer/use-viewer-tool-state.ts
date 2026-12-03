"use client";

import { isSnapToggleKey } from "./selection/mark-snapping";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ToolId } from "./viewer-toolbar";
import {
  getViewerToolHotkey,
  getMeasureHotkey,
  isSpacePanHotkey,
  shouldIgnoreViewerHotkeyTarget,
} from "./viewer-hotkeys";

const READONLY_TOOL_IDS: ReadonlySet<ToolId> = new Set(["select", "pan"]);
const BLOCKING_ESCAPE_OVERLAY_SELECTOR =
  'dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"], [data-testid="pin-popup"], [data-testid="pin-sidebar"][data-open="true"], [data-laser-layer]';

function normalizeToolForMode(tool: ToolId, readonly: boolean): ToolId {
  return readonly && !READONLY_TOOL_IDS.has(tool) ? "select" : tool;
}

function hasBlockingEscapeOverlay(): boolean {
  if (typeof document === "undefined") return false;
  const overlays = document.querySelectorAll<HTMLElement>(
    BLOCKING_ESCAPE_OVERLAY_SELECTOR,
  );
  for (const overlay of overlays) {
    if (!overlay.closest('[hidden], [inert], [aria-hidden="true"]')) return true;
  }
  return false;
}

export function useViewerToolState({
  initialTool,
  readonly,
  isActive,
  refuseTool,
}: {
  initialTool: ToolId;
  readonly: boolean;
  isActive: boolean;
  /**
   * True for a tool that can't be used here (a no-account file has no
   * nodes); it also tells the person why. Must keep its identity.
   */
  refuseTool?: (tool: ToolId) => boolean;
}) {
  const [activeTool, setActiveToolState] = useState<ToolId>(() =>
    normalizeToolForMode(initialTool, readonly),
  );
  const activeToolRef = useRef<ToolId>(activeTool);
  const spacePanRestoreToolRef = useRef<ToolId | null>(null);

  const setActiveTool = useCallback(
    (tool: ToolId) => {
      const nextTool = normalizeToolForMode(tool, readonly);
      if (readonly && nextTool !== tool) return;
      if (refuseTool?.(nextTool)) return;
      spacePanRestoreToolRef.current = null;
      activeToolRef.current = nextTool;
      setActiveToolState(nextTool);
    },
    [readonly, refuseTool],
  );

  useEffect(() => {
    activeToolRef.current = activeTool;
  }, [activeTool]);

  useEffect(() => {
    if (!readonly || READONLY_TOOL_IDS.has(activeToolRef.current)) return;
    spacePanRestoreToolRef.current = null;
    activeToolRef.current = "select";
    setActiveToolState("select");
  }, [readonly]);

  const restoreSpacePanTool = useCallback(() => {
    const restoreTool = spacePanRestoreToolRef.current;
    if (!restoreTool) return;
    spacePanRestoreToolRef.current = null;
    activeToolRef.current = restoreTool;
    setActiveToolState(restoreTool);
  }, []);

  useEffect(() => {
    if (!isActive) {
      restoreSpacePanTool();
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreViewerHotkeyTarget(event.target)) return;

      if (event.key === "Escape") {
        if (
          event.defaultPrevented ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey
        ) {
          return;
        }
        if (hasBlockingEscapeOverlay()) return;
        if (activeToolRef.current === "select") return;
        event.preventDefault();
        spacePanRestoreToolRef.current = null;
        activeToolRef.current = "select";
        setActiveToolState("select");
        return;
      }

      if (isSpacePanHotkey(event.key, event.code)) {
        event.preventDefault();
        if (event.repeat) return;
        if (spacePanRestoreToolRef.current || activeToolRef.current === "pan") {
          return;
        }
        spacePanRestoreToolRef.current = activeToolRef.current;
        activeToolRef.current = "pan";
        setActiveToolState("pan");
        return;
      }

      const modifiedTool = getMeasureHotkey(event);
      if (!modifiedTool && (event.altKey || event.ctrlKey || event.metaKey)) return;
      // Shift+S is the snapping switch (Survey), not a tool key.
      if (isSnapToggleKey(event)) return;

      const nextTool = modifiedTool ?? getViewerToolHotkey(event.key);
      if (!nextTool) return;
      if (readonly && !READONLY_TOOL_IDS.has(nextTool)) return;
      if (refuseTool?.(nextTool)) return;
      event.preventDefault();
      spacePanRestoreToolRef.current = null;
      activeToolRef.current = nextTool;
      setActiveToolState(nextTool);
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (!isSpacePanHotkey(event.key, event.code)) return;
      if (!spacePanRestoreToolRef.current) return;
      event.preventDefault();
      restoreSpacePanTool();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", restoreSpacePanTool);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", restoreSpacePanTool);
      restoreSpacePanTool();
    };
  }, [isActive, readonly, refuseTool, restoreSpacePanTool]);

  return { activeTool, setActiveTool };
}
