"use client";

import { useEffect, useRef, type Dispatch, type MutableRefObject } from "react";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import type { AnnotationRecord, NodeRecord } from "@/lib/walkthroughs";
import { isSelectAllHotkey, shouldIgnoreViewerHotkeyTarget } from "../viewer-hotkeys";
import type { PinLayerAction } from "./pin-state";

export function useAvailableAnnotationIds(
  annotationsByPage: Record<string, AnnotationRecord[]>,
): MutableRefObject<string[]> {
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
    return addWalkthroughEventListener(
      "walkthrough.annotations.available.changed",
      (e) => {
        availableAnnotationIdsRef.current = e.detail?.annotationIds ?? [];
      },
    );
  }, []);

  return availableAnnotationIdsRef;
}

export function useAnnotationSelectionChangedEvent(
  selectedAnnotationIds: ReadonlySet<string>,
) {
  useEffect(() => {
    dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
      annotationIds: Array.from(selectedAnnotationIds),
    });
  }, [selectedAnnotationIds]);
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
  useEffect(() => {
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
  }, [availableAnnotationIdsRef, dispatch, effectiveNodes]);
}
