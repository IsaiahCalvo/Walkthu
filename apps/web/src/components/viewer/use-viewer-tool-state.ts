"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ToolId } from "./viewer-toolbar";
import {selectionModeStore} from "./survey/selection-mode-store";
import {getSelectFamilyTransition} from "./survey/utils/selectModes";
import {
  isSpacePanHotkey,
  shouldIgnoreViewerHotkeyTarget,
} from "./viewer-hotkeys";

import {TOOL_SHORTCUTS} from "./survey/utils/toolShortcuts";
import {getStrokeStyleStore} from "./stroke-layer/stroke-style-store";

const READONLY_TOOL_IDS: ReadonlySet<ToolId> = new Set(["select", "text-select", "pan"]);

function normalizeToolForMode(tool: ToolId, readonly: boolean): ToolId {
  return readonly && !READONLY_TOOL_IDS.has(tool) ? "select" : tool;
}

export function useViewerToolState({
  initialTool,
  readonly,
  isActive,
}: {
  initialTool: ToolId;
  readonly: boolean;
  isActive: boolean;
}) {
  const [activeTool, setActiveToolState] = useState<ToolId>(() =>
    normalizeToolForMode(initialTool, readonly),
  );
  const activeToolRef = useRef<ToolId>(activeTool);
  const previousToolRef = useRef<ToolId>(activeTool);
  const spacePanRestoreToolRef = useRef<ToolId | null>(null);

  const setActiveTool = useCallback(
    (tool: ToolId) => {
      const nextTool = normalizeToolForMode(tool, readonly);
      if (readonly && nextTool !== tool) return;
      if(nextTool==="text-select")selectionModeStore.set({mode:"text"});
      spacePanRestoreToolRef.current = null;
      activeToolRef.current = nextTool;
      setActiveToolState(nextTool);
    },
    [readonly],
  );

  useEffect(() => {
    if(previousToolRef.current==="text-select" && activeTool!=="text-select")window.getSelection()?.removeAllRanges();
    activeToolRef.current = activeTool;
    previousToolRef.current = activeTool;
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
      if(event.defaultPrevented) return;
      if(event.key === "Escape") {
        const root=document.querySelector('[data-testid="walkthrough-viewer"][data-viewer-active="true"]');
        if(root?.querySelector('[data-stroke-selection], [data-pdf-imported-annotation-selected="true"], [data-selected-mark-union]'))return;
        spacePanRestoreToolRef.current=null;
        activeToolRef.current="pan";
        setActiveToolState("pan");
        event.preventDefault();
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

      if (event.ctrlKey || event.metaKey) return;
      const shortcut = TOOL_SHORTCUTS.find(binding => binding.key === event.key.toLowerCase()
        && Boolean(binding.shift) === event.shiftKey && Boolean(binding.alt) === event.altKey);
      if (!shortcut || (readonly && shortcut.mutates)) return;
      if (shortcut.selectionMode) selectionModeStore.set({mode:shortcut.selectionMode});
      if (shortcut.tool === "text-select") selectionModeStore.set({mode:"text"});
      if (shortcut.eraserMode) getStrokeStyleStore().setEraserSettings({mode:shortcut.eraserMode});
      const nextTool = shortcut.selectionMode ? getSelectFamilyTransition(shortcut.selectionMode).activeTool : shortcut.tool;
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
  }, [isActive, readonly, restoreSpacePanTool]);

  return { activeTool, setActiveTool };
}
