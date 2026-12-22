import { useEffect } from "react";
import { captureNativeSelectionSnapshot, getCaretBoundaryFromClientPoint, repairCollapsedTextDragSelection } from "../survey-viewer/src/utils/nativeTextDragSelection.js";

// Keep the native selection first; repair a collapsed drag on a rotated text run.
export function useTextDragRepair(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof document === 'undefined') return undefined;
    let drag = null;
    let repairTimer = 0;
    const clearDrag = () => { drag = null; };
    const completeDrag = (completedDrag, clientX, clientY) => {
      if (Math.hypot(clientX - completedDrag.x, clientY - completedDrag.y) < 2) return;
      window.clearTimeout(repairTimer);
      repairTimer = window.setTimeout(() => {
        repairCollapsedTextDragSelection({
          documentRef: document,
          windowRef: window,
          selectionSnapshot: completedDrag.selectionSnapshot,
          startBoundary: completedDrag.boundary,
          endClientPoint: { x: clientX, y: clientY },
        });
      }, 0);
    };
    const onPointerDown = (event) => {
      if (event.isPrimary === false || event.button !== 0 || event.pointerType === 'touch') return;
      const boundary = getCaretBoundaryFromClientPoint(document, event.clientX, event.clientY, el);
      if (!boundary || !el.contains(boundary.node)) return;
      drag = {
        pointerId: event.pointerId,
        boundary,
        selectionSnapshot: captureNativeSelectionSnapshot(window.getSelection?.()),
        x: event.clientX,
        y: event.clientY,
      };
    };
    const onPointerUp = (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const completedDrag = drag;
      clearDrag();
      completeDrag(completedDrag, event.clientX, event.clientY);
    };
    const onTouchStart = (event) => {
      if (event.touches.length !== 1) { clearDrag(); return; }
      const touch = event.touches[0];
      const boundary = getCaretBoundaryFromClientPoint(document, touch.clientX, touch.clientY, el);
      if (!boundary || !el.contains(boundary.node)) return;
      drag = {
        touchId: touch.identifier,
        boundary,
        selectionSnapshot: captureNativeSelectionSnapshot(window.getSelection?.()),
        x: touch.clientX,
        y: touch.clientY,
      };
    };
    const onTouchEnd = (event) => {
      if (!drag || drag.touchId == null) return;
      const touch = Array.from(event.changedTouches || [])
        .find((candidate) => candidate.identifier === drag.touchId);
      if (!touch) return;
      const completedDrag = drag;
      clearDrag();
      completeDrag(completedDrag, touch.clientX, touch.clientY);
    };
    el.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerup', onPointerUp, true);
    // UX: Escape must cancel native drag repair too, or mouseup recreates
    // the range after the shared select-family handler cancelled it.
    const cancelSelectionGesture = (event) => {
      if (event.key !== "Escape") return;
      clearDrag();
      window.clearTimeout(repairTimer);
    };
    window.addEventListener('keydown', cancelSelectionGesture, true);
    document.addEventListener('pointercancel', clearDrag, true);
    document.addEventListener('touchstart', onTouchStart, true);
    document.addEventListener('touchend', onTouchEnd, true);
    document.addEventListener('touchcancel', clearDrag, true);
    return () => {
      window.clearTimeout(repairTimer);
      el.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('keydown', cancelSelectionGesture, true);
      document.removeEventListener('pointercancel', clearDrag, true);
      document.removeEventListener('touchstart', onTouchStart, true);
      document.removeEventListener('touchend', onTouchEnd, true);
      document.removeEventListener('touchcancel', clearDrag, true);
    };
  }, [ref]);
}
