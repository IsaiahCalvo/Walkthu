"use client";

import { useEffect, useRef, type Dispatch, type MutableRefObject } from "react";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import type { AnnotationRecord, NodeRecord } from "@/lib/walkthroughs";
import { useViewerActiveState } from "../viewer-active-state";
import { isSelectAllHotkey, shouldIgnoreViewerHotkeyTarget } from "../viewer-hotkeys";
import { annotationIdsForAvailableEvent } from "../stroke-layer/stroke-layer-model";
import type { PinLayerAction } from "./pin-state";

export function useAvailableAnnotationIds(
  annotationsByPage: Record<string, AnnotationRecord[]>,
): MutableRefObject<string[]> {
  const { walkthroughId, isActive } = useViewerActiveState();
  const availableAnnotationIdsRef = useRef<string[]>(
    annotationIdsForAvailableEvent(annotationsByPage),
  );

  useEffect(() => {
    availableAnnotationIdsRef.current = annotationIdsForAvailableEvent(annotationsByPage);
  }, [annotationsByPage]);

  useEffect(() => {
    if (!walkthroughId || !isActive) return;
    return addWalkthroughEventListener(
      "walkthrough.annotations.available.changed",
      (e) => {
        const detail = e.detail;
        if (!detail || detail.walkthroughId !== walkthroughId) return;
        availableAnnotationIdsRef.current = detail.annotationIds ?? [];
      },
    );
  }, [isActive, walkthroughId]);

  return availableAnnotationIdsRef;
}

export function useDirectMarkSelection(dispatch: Dispatch<PinLayerAction>) {
  const { walkthroughId, isActive } = useViewerActiveState();
  useEffect(() => {
    if (!walkthroughId || !isActive) return;
    return addWalkthroughEventListener("walkthrough.annotations.selection.changed", event => {
      const detail = event.detail;
      if (detail?.walkthroughId !== walkthroughId || !detail.directPick) return;
      dispatch({type:"MARQUEE_SELECTION_REPLACED", pinIds:[], annotationIds:detail.annotationIds ?? []});
    });
  }, [dispatch, isActive, walkthroughId]);
}

export function useAnnotationSelectionChangedEvent(
  selectedAnnotationIds: ReadonlySet<string>,
) {
  const { walkthroughId, isActive } = useViewerActiveState();
  useEffect(() => {
    if (!walkthroughId || !isActive) return;
    dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
      walkthroughId,
      annotationIds: Array.from(selectedAnnotationIds),
    });
  }, [isActive, selectedAnnotationIds, walkthroughId]);
}

/** The page in view, as the viewer on screen marks it on its viewport. */
function pageInView(): string | null {
  for (const viewport of document.querySelectorAll("[data-active-page-key]")) {
    if (!viewport.closest('[aria-hidden="true"]')) return viewport.getAttribute("data-active-page-key");
  }
  return null;
}

function annotationIdsOnPage(pageKey: string): Set<string> {
  const page = document.querySelector(`[data-page-key="${pageKey}"]`);
  const marks = page?.querySelectorAll("[data-annotation-id]") ?? [];
  return new Set(Array.from(marks, (mark) => mark.getAttribute("data-annotation-id") ?? ""));
}

/**
 * Ctrl+A picks everything on the page in view. It used to pick every page's
 * Nodes and marks, so Delete took things that were not on screen (#1087).
 */
export function useSelectAllHotkey({
  dispatch,
  effectiveNodes,
  availableAnnotationIdsRef,
}: {
  dispatch: Dispatch<PinLayerAction>;
  effectiveNodes: readonly NodeRecord[];
  availableAnnotationIdsRef: MutableRefObject<string[]>;
}) {
  const { walkthroughId, isActive } = useViewerActiveState();
  useEffect(() => {
    if (!walkthroughId || !isActive) return;
    function onKeyDown(e: KeyboardEvent) {
      if (shouldIgnoreViewerHotkeyTarget(e.target)) return;
      if (!isSelectAllHotkey(e)) return;
      e.preventDefault();
      const pageKey = pageInView();
      const onPage = pageKey === null ? null : annotationIdsOnPage(pageKey);
      dispatch({
        type: "MARQUEE_SELECTION_REPLACED",
        pinIds: effectiveNodes
          .filter((node) => pageKey === null || `${node.floor_id}:${node.pageIndex}` === pageKey)
          .map((node) => node.id),
        annotationIds: availableAnnotationIdsRef.current.filter((id) => onPage === null || onPage.has(id)),
      });
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [availableAnnotationIdsRef, dispatch, effectiveNodes, isActive, walkthroughId]);
}
