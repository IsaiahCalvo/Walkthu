"use client";

import { useEffect, useRef, type Dispatch, type MutableRefObject } from "react";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import type { AnnotationRecord, NodeRecord } from "@/lib/walkthroughs";
import { marksHidden, setMarksHidden, subscribeMarksHidden } from "../marks-hidden";
import { usePickPresence } from "../selection/pick-presence";
import { replaceMarkSelection } from "../selection/replace-mark-selection";
import { hasBlockingEscapeOverlay, markEscapeDropsPick } from "../use-viewer-tool-state";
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
  useEffect(() => {
    if (!walkthroughId || !isActive) return;
    return addWalkthroughEventListener("walkthrough.annotations.available.changed", ({ detail }) => {
      if (detail?.walkthroughId !== walkthroughId) return;
      dispatch({ type: "ANNOTATIONS_AVAILABLE", annotationIds: detail.annotationIds ?? [] });
    });
  }, [dispatch, isActive, walkthroughId]);
}

/** Told once for the walk, never by a page's own overlay: that is not drawn
 * anew when a pick on another page ends, so the arrow keys stayed held. */
export function usePickedNodesPresence(selectedPinIds: ReadonlySet<string>) {
  const { walkthroughId, isActive } = useViewerActiveState();
  usePickPresence(selectedPinIds, isActive && walkthroughId !== null);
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
 * As in Survey, it picks only under Pan or Select (`canPick`): with words
 * being picked or a tool in hand it does nothing.
 */
export function useSelectAllHotkey({
  dispatch,
  effectiveNodes,
  availableAnnotationIdsRef,
  canPick = true,
}: {
  dispatch: Dispatch<PinLayerAction>;
  effectiveNodes: readonly NodeRecord[];
  availableAnnotationIdsRef: MutableRefObject<string[]>;
  canPick?: boolean;
}) {
  const { walkthroughId, isActive } = useViewerActiveState();
  useEffect(() => {
    if (!walkthroughId || !isActive) return;
    function onKeyDown(e: KeyboardEvent) {
      if (shouldIgnoreViewerHotkeyTarget(e.target)) return;
      if (!isSelectAllHotkey(e)) return;
      e.preventDefault();
      if (!canPick) return;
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
  }, [availableAnnotationIdsRef, canPick, dispatch, effectiveNodes, isActive, walkthroughId]);
}

/**
 * Hiding the marks hides the Nodes too (#851): what is open or picked is let
 * go first, and a Node opened or placed after that shows them again, so
 * nobody works on one they can't see.
 */
export function useNodesHideWithMarks(dispatch: Dispatch<PinLayerAction>, hasOpenCard: boolean) {
  useEffect(
    () =>
      subscribeMarksHidden(() => {
        if (!marksHidden()) return;
        dispatch({ type: "POPUPS_ALL_CLOSED" });
        dispatch({ type: "MARQUEE_SELECTION_REPLACED", pinIds: [], annotationIds: [] });
      }),
    [dispatch],
  );
  useEffect(() => {
    if (hasOpenCard) setMarksHidden(false);
  }, [hasOpenCard]);
}

/**
 * Escape with nothing left to close drops the pick of Nodes and marks, under
 * any tool, as in Survey and as the shortcut list says. The first Escape goes
 * to what is open (a Node's card), so that is looked at before it can close.
 * The tool stays on for this Escape; the next one goes to Pan.
 */
export function useEscapeDropsPick(hasPick: boolean) {
  const { walkthroughId, isActive } = useViewerActiveState();
  useEffect(() => {
    if (!walkthroughId || !isActive || !hasPick) return;
    const dropsPick = (event: KeyboardEvent) =>
      event.key === "Escape" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    let closesSomething = false;
    const look = (event: KeyboardEvent) => {
      if (!dropsPick(event)) return;
      closesSomething = event.defaultPrevented || hasBlockingEscapeOverlay();
      if (!closesSomething && !shouldIgnoreViewerHotkeyTarget(event.target)) markEscapeDropsPick(event);
    };
    const drop = (event: KeyboardEvent) => {
      if (!dropsPick(event) || closesSomething || shouldIgnoreViewerHotkeyTarget(event.target)) return;
      replaceMarkSelection(walkthroughId, { nativeIds: [] });
    };
    window.addEventListener("keydown", look, true);
    window.addEventListener("keydown", drop);
    return () => {
      window.removeEventListener("keydown", look, true);
      window.removeEventListener("keydown", drop);
    };
  }, [hasPick, isActive, walkthroughId]);
}
