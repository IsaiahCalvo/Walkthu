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

/**
 * Two-way bridge between pin-state's annotation selection and the
 * walkthrough.annotations.selection.changed window event.
 *
 * Outbound: pin-state selection changes (marquee, Ctrl+A, deselect) re-emit
 * the event so the stroke layer mirrors the membership.
 *
 * Inbound: stroke selections made OUTSIDE the pin layer (the stroke
 * selection layer's click-select) replace pin-state's selection, so
 * Delete-key smart delete and empty-canvas deselection treat them exactly
 * like marquee selections.
 *
 * Emit and listen live in one hook because the round-trip must break
 * synchronously: window event dispatch is synchronous, so the guard ref and
 * the emitting flag update BEFORE the outbound dispatch reaches our own
 * listener. Split across two hooks (the previous shape) the ref-update
 * effect ran after the emit effect, the listener compared against a stale
 * selection, and every mixed pin+stroke marquee / Ctrl+A immediately wiped
 * the pins with a pinIds: [] replace.
 */
export function useAnnotationSelectionSync({
  dispatch,
  selectedAnnotationIds,
}: {
  dispatch: Dispatch<PinLayerAction>;
  selectedAnnotationIds: ReadonlySet<string>;
}) {
  const selectedRef = useRef(selectedAnnotationIds);
  const emittingRef = useRef(false);

  useEffect(() => {
    selectedRef.current = selectedAnnotationIds;
    emittingRef.current = true;
    try {
      dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
        annotationIds: Array.from(selectedAnnotationIds),
      });
    } finally {
      emittingRef.current = false;
    }
  }, [selectedAnnotationIds]);

  useEffect(() => {
    return addWalkthroughEventListener(
      "walkthrough.annotations.selection.changed",
      (e) => {
        if (emittingRef.current) return;
        const annotationIds = e.detail?.annotationIds ?? [];
        const current = selectedRef.current;
        if (
          annotationIds.length === current.size &&
          annotationIds.every((id) => current.has(id))
        ) {
          return;
        }
        dispatch({
          type: "MARQUEE_SELECTION_REPLACED",
          pinIds: [],
          annotationIds,
        });
      },
    );
  }, [dispatch]);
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
