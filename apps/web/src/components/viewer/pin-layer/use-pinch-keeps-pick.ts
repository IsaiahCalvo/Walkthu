"use client";

import { useEffect, useRef, type Dispatch } from "react";
import { addWalkthroughEventListener, dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { pickedPdfMarks } from "../selection/pick-move";
import { useViewerActiveState } from "../viewer-active-state";
import type { PinLayerAction } from "./pin-state";

type Pick = {
  nodeIds: readonly string[];
  markIds: readonly string[];
  pdf: { pageKey: string; ids: readonly string[] } | null;
};

const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));
const samePick = (a: Pick, b: Pick) =>
  sameIds(a.nodeIds, b.nodeIds) && sameIds(a.markIds, b.markIds) &&
  a.pdf?.pageKey === b.pdf?.pageKey && sameIds(a.pdf?.ids ?? [], b.pdf?.ids ?? []);

/**
 * Two fingers move and zoom the page and do nothing else. The first of them is
 * down before the second, and if it lands on a mark, its press has picked that
 * mark: the second finger puts back what was picked before.
 */
export function usePinchKeepsPick(selectedPinIds: ReadonlySet<string>, dispatch: Dispatch<PinLayerAction>) {
  const { walkthroughId, isActive } = useViewerActiveState();
  const nodeIds = useRef(selectedPinIds);
  useEffect(() => {
    nodeIds.current = selectedPinIds;
  }, [selectedPinIds]);
  const markIds = useRef<readonly string[]>([]);

  useEffect(() => {
    if (!walkthroughId || !isActive) return;
    const stopHearing = addWalkthroughEventListener("walkthrough.annotations.selection.changed", ({ detail }) => {
      if (detail?.walkthroughId === walkthroughId) markIds.current = detail.annotationIds ?? [];
    });
    const pickNow = (): Pick => {
      const pdf = pickedPdfMarks(walkthroughId);
      return {
        nodeIds: [...nodeIds.current],
        markIds: markIds.current,
        pdf: pdf.count > 0 && pdf.panel ? { pageKey: pdf.panel.pageKey, ids: pdf.ids } : null,
      };
    };
    let before: Pick | null = null;
    // Ahead of every layer that picks on the press.
    const onPress = (event: PointerEvent) => {
      if (event.pointerType !== "touch" || !event.isPrimary) return;
      const onPage = event.target instanceof Element && event.target.closest('[data-testid="viewer-viewport"]');
      before = onPage ? pickNow() : null;
    };
    const onTouch = (event: TouchEvent) => {
      const pick = before;
      if (event.touches.length < 2 || !pick) return;
      before = null;
      if (samePick(pick, pickNow())) return;
      dispatch({ type: "MARQUEE_SELECTION_REPLACED", pinIds: [...pick.nodeIds], annotationIds: [...pick.markIds] });
      dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
        walkthroughId,
        annotationIds: [...(pick.pdf?.ids ?? [])],
        ...(pick.pdf ? { pageKey: pick.pdf.pageKey } : {}),
      });
    };
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("touchstart", onTouch, { capture: true, passive: true });
    return () => {
      stopHearing();
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("touchstart", onTouch, true);
    };
  }, [dispatch, isActive, walkthroughId]);
}
