"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  useSyncExternalStore, type ReactNode,
} from "react";
import { loadSelectMode, saveSelectMode, type SelectMode } from "@/vendor/survey-selection/selectModes";
import type { LassoMode } from "@/vendor/survey-selection/lassoGeometry";
import { getViewerToolHotkey, shouldIgnoreViewerHotkeyTarget } from "../viewer-hotkeys";
import { useViewerActiveState } from "../viewer-active-state";
import type { ToolId } from "../viewer-toolbar";

type Operation = "replace" | "add" | "subtract";
type ImportedShapeTool = "shape-rect" | "shape-ellipse";
type Settings = {
  importedShapeTool: ImportedShapeTool | null;
  showImportedShape: (pageKey: string, tool: ImportedShapeTool | null) => void;
  owner: string | null;
  textSelect: boolean;
  mode: SelectMode;
  choose: (mode: SelectMode) => void;
  lassoMode: LassoMode;
  setLassoMode: (mode: LassoMode) => void;
  operation: Operation;
  setOperation: (operation: Operation) => void;
};
const noop = () => {};
const SelectionModeContext = createContext<Settings>({
  importedShapeTool: null, showImportedShape: noop,
  owner: null, textSelect: false, mode: "rectangle", choose: noop, lassoMode: "window", setLassoMode: noop,
  operation: "replace", setOperation: noop,
});
const defaultMode = (): SelectMode => "rectangle";
const subscribeToNothing = () => noop;

export function SelectionModeProvider({ activeTool, isActive, onSelectTool, children }: {
  activeTool: ToolId;
  isActive: boolean;
  onSelectTool: () => void;
  children: ReactNode;
}) {
  const { walkthroughId } = useViewerActiveState();
  // Seed each drawing once from the device preference. Already open drawings
  // keep their own mode when someone changes it in another tab.
  const [seed] = useState(() => {
    let initial: SelectMode | undefined;
    return () => (initial ??= loadSelectMode());
  });
  const initialMode = useSyncExternalStore(subscribeToNothing, seed, defaultMode);
  const [pickedMode, setMode] = useState<SelectMode | null>(null);
  const [lassoMode, setLassoMode] = useState<LassoMode>("window");
  const [operation, setOperation] = useState<Operation>("replace");
  const mode = pickedMode ?? initialMode;
  const [importedShapes, setImportedShapes] = useState<ReadonlyMap<string, ImportedShapeTool>>(() => new Map());
  const showImportedShape = useCallback((pageKey: string, tool: ImportedShapeTool | null) => {
    setImportedShapes(previous => {
      if ((previous.get(pageKey) ?? null) === tool) return previous;
      const next = new Map(previous);
      if (tool) next.set(pageKey, tool);
      else next.delete(pageKey);
      return next;
    });
  }, []);
  const importedShapeTool = importedShapes.size === 1 ? importedShapes.values().next().value ?? null : null;
  const select = useRef(onSelectTool);
  useEffect(() => { select.current = onSelectTool; }, [onSelectTool]);
  const choose = useCallback((next: SelectMode) => {
    setMode(next);
    saveSelectMode(next);
    select.current();
  }, []);

  useEffect(() => {
    if (!isActive) return;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || shouldIgnoreViewerHotkeyTarget(event.target)) return;
      const key = event.code === "KeyV" && event.altKey ? "v" : event.key.toLowerCase();
      if (event.altKey && event.shiftKey || getViewerToolHotkey(key) !== "select") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      choose(event.altKey ? "lasso" : event.shiftKey ? "text" : "rectangle");
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [choose, isActive]);

  useEffect(() => {
    if (!isActive || activeTool !== "select" || mode !== "text") return;
    const clear = () => {
      const selection = window.getSelection();
      const anchor = selection?.anchorNode?.parentElement;
      const layer = anchor?.closest<HTMLElement>("[data-pdf-text-selection-layer]");
      if (layer?.dataset.pdfTextSelectionLayer === walkthroughId) selection?.removeAllRanges();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !shouldIgnoreViewerHotkeyTarget(event.target)) clear();
    };
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("keydown", escape);
      clear();
    };
  }, [activeTool, isActive, mode, walkthroughId]);
  const textSelect = isActive && activeTool === "select" && mode === "text";
  const settings = useMemo(() => ({
    importedShapeTool, showImportedShape,
    owner: walkthroughId, textSelect, mode, choose, lassoMode, setLassoMode, operation, setOperation,
  }), [walkthroughId, textSelect, mode, choose, lassoMode, operation, importedShapeTool, showImportedShape]);
  return <SelectionModeContext.Provider value={settings}>{children}</SelectionModeContext.Provider>;
}

export function useSelectionMode() { return useContext(SelectionModeContext); }
