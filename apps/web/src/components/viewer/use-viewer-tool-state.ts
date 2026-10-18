"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ToolId } from "./viewer-toolbar";
import {selectionModeStore} from "./survey/selection-mode-store";
import {getSelectFamilyTransition} from "./survey/utils/selectModes";
import {
  getViewerToolHotkey,
  isSpacePanHotkey,
  shouldIgnoreViewerHotkeyTarget,
} from "./viewer-hotkeys";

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

      if (!event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "v") {
        const mode=event.altKey?"lasso":event.shiftKey?"text":"rectangle";
        selectionModeStore.set({mode});
        event.preventDefault();
        spacePanRestoreToolRef.current=null;
        activeToolRef.current=getSelectFamilyTransition(mode).activeTool;
        setActiveToolState(activeToolRef.current);
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey) return;

      const nextTool = getViewerToolHotkey(event.key);
      if (!nextTool) return;
      if (readonly && !READONLY_TOOL_IDS.has(nextTool)) return;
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
