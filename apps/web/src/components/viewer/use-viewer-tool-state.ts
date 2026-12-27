"use client";

import { isSnapToggleKey } from "./selection/mark-snapping";
import { useCallback, useEffect, useRef, useState } from "react";
import * as surveySpaceTap from "@/vendor/survey-viewer/src/utils/spaceTapToggle";
import { getStrokeStyleStore } from "./stroke-layer/stroke-style-store";
import "./shortcut-listener";
import { isPartialEraseKey, toolForKeyEvent } from "./tool-key-bindings";
import type { ToolId } from "./viewer-toolbar";
import {
  getMeasureHotkey,
  isSpacePanHotkey,
  shouldIgnoreViewerHotkeyTarget,
} from "./viewer-hotkeys";

// Survey's file is plain JavaScript; its types are read from the empty defaults.
const { isSpaceTap, isSpaceTapBlockedTarget, resolveSpaceTap } = surveySpaceTap as {
  isSpaceTap: (press: { downAt: number; upAt: number; dragged?: boolean }) => boolean;
  isSpaceTapBlockedTarget: (target: EventTarget | null) => boolean;
  resolveSpaceTap: (state: { tool: ToolId; savedTool: ToolId | null }) => {
    nextTool: ToolId | null;
    savedTool: ToolId | null;
  };
};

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
  // The Space press in progress, and the tool a quick tap of Space put down.
  // Holding Space pans while it is held; a tap swaps to Pan and the next tap
  // brings the tool back, by Survey's own rules (spaceTapToggle.js).
  const spacePressRef = useRef<{ at: number; tool: ToolId; dragged: boolean } | null>(null);
  const spaceTapToolRef = useRef<ToolId | null>(null);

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
    if (activeTool !== "pan") spaceTapToolRef.current = null;
  }, [activeTool]);

  useEffect(() => {
    if (!readonly || READONLY_TOOL_IDS.has(activeToolRef.current)) return;
    spacePanRestoreToolRef.current = null;
    activeToolRef.current = "pan";
    setActiveToolState("pan");
  }, [readonly]);

  const restoreSpacePanTool = useCallback(() => {
    spacePressRef.current = null;
    const restoreTool = spacePanRestoreToolRef.current;
    if (!restoreTool) return;
    spacePanRestoreToolRef.current = null;
    activeToolRef.current = restoreTool;
    setActiveToolState(restoreTool);
  }, []);

  const tapSpace = useCallback((tool: ToolId = activeToolRef.current): boolean => {
    const { nextTool, savedTool } = resolveSpaceTap({ tool, savedTool: spaceTapToolRef.current });
    if (!nextTool) return false;
    spacePanRestoreToolRef.current = null;
    spaceTapToolRef.current = savedTool;
    activeToolRef.current = nextTool;
    setActiveToolState(nextTool);
    return true;
  }, []);
  /** Survey's page engine takes the Space key itself and reports a tap. */
  const onSpaceTap = useCallback(() => void tapSpace(), [tapSpace]);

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
        spacePressRef.current = isSpaceTapBlockedTarget(event.target)
          ? null
          : { at: event.timeStamp, tool: activeToolRef.current, dragged: false };
        if (spacePanRestoreToolRef.current || activeToolRef.current === "pan") {
          return;
        }
        spacePanRestoreToolRef.current = activeToolRef.current;
        activeToolRef.current = "pan";
        setActiveToolState("pan");
        return;
      }

      // Shift+S is the snapping switch (Survey), not a tool key.
      if (isSnapToggleKey(event)) return;

      // Shift with the Eraser's key is the partial eraser, as in Survey.
      const partialErase = isPartialEraseKey(event);
      const nextTool = partialErase ? "eraser" : getMeasureHotkey(event) ?? toolForKeyEvent(event);
      if (!nextTool) return;
      if (readonly && !READONLY_TOOL_IDS.has(nextTool)) return;
      if (refuseTool?.(nextTool)) return;
      event.preventDefault();
      if (partialErase) getStrokeStyleStore().setEraserSettings({ mode: "partial" });
      spacePanRestoreToolRef.current = null;
      activeToolRef.current = nextTool;
      setActiveToolState(nextTool);
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (!isSpacePanHotkey(event.key, event.code)) return;
      const press = spacePressRef.current;
      spacePressRef.current = null;
      if (press && isSpaceTap({ downAt: press.at, upAt: event.timeStamp, dragged: press.dragged })) {
        if (tapSpace(press.tool)) {
          event.preventDefault();
          return;
        }
      }
      if (!spacePanRestoreToolRef.current) return;
      event.preventDefault();
      restoreSpacePanTool();
    };

    // A drag while Space is down is a pan, however short.
    const onPointerDown = () => {
      if (spacePressRef.current) spacePressRef.current.dragged = true;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("blur", restoreSpacePanTool);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("blur", restoreSpacePanTool);
      restoreSpacePanTool();
    };
  }, [isActive, readonly, refuseTool, restoreSpacePanTool, tapSpace]);

  return { activeTool, setActiveTool, onSpaceTap };
}
