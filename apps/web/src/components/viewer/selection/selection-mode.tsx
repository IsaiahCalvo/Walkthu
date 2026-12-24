"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  useSyncExternalStore, type ReactNode,
} from "react";
import { loadSelectMode, saveSelectMode, type SelectMode } from "@/vendor/survey-selection/selectModes";
import type { LassoMode } from "@/vendor/survey-selection/lassoGeometry";
import { deviceCanHover } from "@/vendor/survey-viewer/src/utils/panTextSelect.js";
import { selectModeForKeyEvent } from "../tool-key-bindings";
import { shouldIgnoreViewerHotkeyTarget } from "../viewer-hotkeys";
import { useViewerActiveState } from "../viewer-active-state";
import type { ToolId } from "../viewer-toolbar";
import { replaceMarkSelection } from "./replace-mark-selection";

type Operation = "replace" | "add" | "subtract";
/** The tool whose row a picked PDF mark opens. */
export type ImportedShapeTool = "pen" | "shape-rect" | "shape-ellipse" | "shape-line" | "shape-polyline" | "shape-polygon";
type Settings = {
  importedShapeTool: ImportedShapeTool | null;
  showImportedShape: (pageKey: string, tool: ImportedShapeTool | null) => void;
  owner: string | null;
  /** The page's words can be picked: Text Select, or a Text tool that marks them. */
  textSelect: boolean;
  /** A Text tool rides the words picked: letting go marks them (Highlight text and the rest). */
  textDrag: boolean;
  mode: SelectMode;
  choose: (mode: SelectMode) => void;
  /**
   * A mode for now that the device doesn't keep (the phone app's "Select
   * multiple marks" lasso); null goes back to the kept mode. choose() ends it.
   */
  chooseForNow: (mode: SelectMode | null) => void;
  lassoMode: LassoMode;
  setLassoMode: (mode: LassoMode) => void;
  operation: Operation;
  setOperation: (operation: Operation) => void;
  /** Takes up a tool, as pressing its button does. */
  armTool: (tool: ToolId) => void;
};
const noop = () => {};
const SelectionModeContext = createContext<Settings>({
  importedShapeTool: null, showImportedShape: noop,
  owner: null, textSelect: false, textDrag: false, mode: "rectangle", choose: noop, chooseForNow: noop, lassoMode: "window", setLassoMode: noop,
  operation: "replace", setOperation: noop, armTool: noop,
});
const defaultMode = (): SelectMode => "rectangle";
const subscribeToNothing = () => noop;

export function SelectionModeProvider({ activeTool, isActive, onSelectTool, children }: {
  activeTool: ToolId;
  isActive: boolean;
  /** Takes up Select, or the tool given. */
  onSelectTool: (tool?: ToolId) => void;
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
  const [forNow, setForNow] = useState<SelectMode | null>(null);
  const [lassoMode, setLassoMode] = useState<LassoMode>("window");
  const [operation, setOperation] = useState<Operation>("replace");
  const mode = forNow ?? pickedMode ?? initialMode;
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
    setForNow(null);
    setMode(next);
    saveSelectMode(next);
    select.current();
  }, []);
  const armTool = useCallback((tool: ToolId) => select.current(tool), []);
  const chooseForNow = useCallback((next: SelectMode | null) => setForNow(next), []);

  useEffect(() => {
    if (!isActive) return;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || shouldIgnoreViewerHotkeyTarget(event.target)) return;
      const next = selectModeForKeyEvent(event);
      if (!next) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      choose(next);
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [choose, isActive]);

  const activeMode =
    activeTool !== "select" && activeTool !== "pan" && mode === "text"
      ? "rectangle"
      : mode;

  useEffect(() => {
    if (activeTool !== "select" && activeTool !== "pan" && pickedMode === "text") {
      setMode("rectangle");
    }
  }, [activeTool, pickedMode]);

  // A finger can't drag over words and also pan, so where nothing hovers the
  // marks layer reads the drag itself (stroke-layer.tsx).
  const textDrag = isActive && activeTool === "text-highlight" && deviceCanHover();
  const textSelect = textDrag || (isActive && activeTool === "select" && activeMode === "text");

  useEffect(() => {
    if (!textSelect) return;
    const ownedSelection = () => {
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return null;
      const anchor = selection.anchorNode;
      const element = anchor instanceof Element ? anchor : anchor?.parentElement ?? null;
      const layer = element?.closest<HTMLElement>("[data-pdf-text-selection-layer]");
      return layer?.dataset.pdfTextSelectionLayer === walkthroughId ? selection : null;
    };
    const clear = () => {
      ownedSelection()?.removeAllRanges();
    };
    const hasBlockingOverlay = () => {
      if (typeof document === "undefined") return false;
      const overlays = document.querySelectorAll<HTMLElement>(
        'dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"], [data-testid="pin-popup"], [data-laser-layer]',
      );
      for (const overlay of overlays) {
        if (!overlay.closest("[hidden]")) return true;
      }
      return false;
    };
    const escape = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        shouldIgnoreViewerHotkeyTarget(event.target)
      ) {
        return;
      }
      if (hasBlockingOverlay()) return;
      const selection = ownedSelection();
      if (selection && !selection.isCollapsed) {
        event.preventDefault();
        // The words let go in the middle of a drag stay let go.
        window.dispatchEvent(new CustomEvent("survey-cancel-selection-gesture", { detail: {} }));
        selection.removeAllRanges();
        return;
      }
      if (textDrag) return;
      event.preventDefault();
      choose("rectangle");
    };
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("keydown", escape);
      clear();
    };
  }, [choose, textDrag, textSelect, walkthroughId]);
  // Words and marks are never picked at once (Survey): Text Select drops the pick.
  useEffect(() => {
    if (textSelect && walkthroughId) replaceMarkSelection(walkthroughId, { nativeIds: [] });
  }, [textSelect, walkthroughId]);
  const settings = useMemo(() => ({
    importedShapeTool, showImportedShape,
    owner: walkthroughId, textSelect, textDrag, mode: activeMode, choose, chooseForNow, lassoMode, setLassoMode, operation, setOperation, armTool,
  }), [walkthroughId, textSelect, textDrag, activeMode, choose, chooseForNow, armTool, lassoMode, operation, importedShapeTool, showImportedShape]);
  return <SelectionModeContext.Provider value={settings}>{children}</SelectionModeContext.Provider>;
}

export function useSelectionMode() { return useContext(SelectionModeContext); }
