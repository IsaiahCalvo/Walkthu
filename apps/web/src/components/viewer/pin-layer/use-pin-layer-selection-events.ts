"use client";

import { useEffect, useRef, type Dispatch, type MutableRefObject } from "react";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import type { AnnotationRecord, NodeRecord } from "@/lib/walkthroughs";
import { useViewerActiveState } from "../viewer-active-state";
import { isSelectAllHotkey, shouldIgnoreViewerHotkeyTarget } from "../viewer-hotkeys";
import type { PinLayerAction } from "./pin-state";

export function useAvailableAnnotationIds(
  annotationsByPage: Record<string, AnnotationRecord[]>,
): MutableRefObject<string[]> {
  const { walkthroughId, isActive } = useViewerActiveState();
  const availableAnnotationIdsRef = useRef<string[]>(
    Object.values(annotationsByPage).flatMap((annotations) =>
      annotations.map((annotation) => annotation.id),
    ),
  );

  useEffect(() => {
    availableAnnotationIdsRef.current = Object.values(annotationsByPage).flatMap(
      (annotations) => annotations.map((annotation) => annotation.id),
    );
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
      dispatch({
        type: "MARQUEE_SELECTION_REPLACED",
        pinIds: effectiveNodes.map((node) => node.id),
        annotationIds: availableAnnotationIdsRef.current,
      });
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [availableAnnotationIdsRef, dispatch, effectiveNodes, isActive, walkthroughId]);
}
