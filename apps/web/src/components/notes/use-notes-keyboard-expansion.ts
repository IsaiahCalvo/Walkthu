"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";

/** Give native text editing room above a landscape software keyboard. */
export function useNotesKeyboardExpansion(editorRoot: HTMLElement | null, active: boolean) {
  const [expanded, setExpanded] = useState(false);
  const expandedRef = useRef(false);
  const dismissed = useRef(false);
  const restoreEditingFocus = useRef(false);

  useLayoutEffect(() => {
    if (!active || !editorRoot) {
      expandedRef.current = false;
      restoreEditingFocus.current = false;
      return;
    }
    const view = editorRoot.ownerDocument.defaultView;
    const viewport = view?.visualViewport;
    if (!view || !viewport) return;
    let frame: number | null = null;
    const measure = () => {
      frame = null;
      const keyboardOpen = Math.abs(viewport.scale - 1) < .01
        && view.matchMedia?.("(pointer: coarse)").matches === true
        && (view.innerHeight - viewport.height > 150 || expandedRef.current && viewport.height < 450);
      restoreEditingFocus.current = keyboardOpen;
      if (!keyboardOpen) dismissed.current = false;
      const ownsFocus = editorRoot.contains(editorRoot.ownerDocument.activeElement);
      const next = !dismissed.current && keyboardOpen && viewport.height < 450
        && (ownsFocus || expandedRef.current);
      expandedRef.current = next;
      setExpanded(next);
    };
    const schedule = () => { if (frame === null) frame = view.requestAnimationFrame(measure); };
    viewport.addEventListener("resize", schedule);
    editorRoot.addEventListener("focusin", schedule);
    measure();
    return () => {
      if (frame !== null) view.cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", schedule);
      editorRoot.removeEventListener("focusin", schedule);
    };
  }, [editorRoot, active]);

  const dismiss = useCallback(() => {
    dismissed.current = true;
    restoreEditingFocus.current = false;
    expandedRef.current = false;
    setExpanded(false);
  }, []);
  return { expanded: active && expanded, dismiss, restoreEditingFocus };
}
