"use client";

import { isSnapToggleKey } from "./selection/mark-snapping";
import { useCallback, useEffect, useRef, useState } from "react";
import { getStrokeStyleStore } from "./stroke-layer/stroke-style-store";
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

const SPACE_PRESSES =
  'button, summary, [role="button"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="option"], input[type="checkbox"], input[type="radio"]';

/**
 * Space on a control reached with the keyboard presses it, as everywhere
 * else (#957). Hold-Space-to-pan was eating it on every button in a walk. A
 * control last clicked with the mouse still lets Space pan, so a mouse user
 * who just picked a tool can hold Space as before (lib/focus-ring-source.ts
 * says how focus last moved).
 */
function spacePressesFocusedControl(target: EventTarget | null): boolean {
  if (typeof document === "undefined") return false;
  if (document.documentElement.getAttribute("data-focus-ring") !== "keyboard") return false;
  return target instanceof Element && target.matches(SPACE_PRESSES) && !target.matches(":disabled");
}

function normalizeToolForMode(tool: ToolId, readonly: boolean): ToolId {
  return readonly && !READONLY_TOOL_IDS.has(tool) ? "pan" : tool;
}

/** Something is open that Escape closes first (a Node's card, a menu, a dialog). */
export function hasBlockingEscapeOverlay(): boolean {
  if (typeof document === "undefined") return false;
  const overlays = document.querySelectorAll<HTMLElement>(
    BLOCKING_ESCAPE_OVERLAY_SELECTOR,
  );
  for (const overlay of overlays) {
    if (!overlay.closest('[hidden], [inert], [aria-hidden="true"]')) return true;
  }
  return false;
}

/** An Escape that lets go of a pick. The tool stays on until the next one, as in Survey. */
const pickDroppingEscapes = new WeakSet<KeyboardEvent>();

export function markEscapeDropsPick(event: KeyboardEvent) {
  pickDroppingEscapes.add(event);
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
    activeToolRef.current = "pan";
    setActiveToolState("pan");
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
        // The Stamp card shuts with the pick, in one press, as Survey's.
        if (pickDroppingEscapes.has(event) && activeToolRef.current !== "stamp") return;
        if (activeToolRef.current === "pan" && !spacePanRestoreToolRef.current) return;
        event.preventDefault();
        spacePanRestoreToolRef.current = null;
        activeToolRef.current = "pan";
        setActiveToolState("pan");
        return;
      }

      if (isSpacePanHotkey(event.key, event.code)) {
        if (spacePressesFocusedControl(event.target)) return;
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
      // Shift gives a key a second job on Select and Eraser only, as in Survey.
      if (!modifiedTool && event.shiftKey && nextTool !== "select" && nextTool !== "eraser") return;
      if (readonly && !READONLY_TOOL_IDS.has(nextTool)) return;
      if (refuseTool?.(nextTool)) return;
      event.preventDefault();
      // Shift with the Eraser's key is the partial eraser, as in Survey.
      if (nextTool === "eraser" && event.shiftKey) getStrokeStyleStore().setEraserSettings({ mode: "partial" });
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
