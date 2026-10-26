"use client";

import { useCallback, useEffect, useState, type Dispatch } from "react";
import { annotationKeyWasHandled } from "../stroke-layer/annotation-clipboard";
import {trackDrawingMutation} from "../use-drawing-sync";
import { deleteAnnotationAction } from "@/app/actions/annotation-actions";
import { deleteNodeAction } from "@/app/actions/node-actions";
import { addWalkthroughEventListener, dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type {
  MediaRecord,
  NodeContentAudit,
  NodeRecord,
  NoteRecord,
} from "@/lib/walkthroughs";
import { useViewerActiveState } from "../viewer-active-state";
import { shouldIgnoreViewerHotkeyTarget } from "../viewer-hotkeys";
import { advanceDeleteQueue } from "./smart-delete-behavior";
import { getNodeContentDetails as getNodeContentDetailsFromModel } from "./pin-layer-model";
import type { PinLayerAction, PinLayerState } from "./pin-state";

export function usePinLayerSmartDelete({
  walkthroughId,
  nodes,
  nodeMedia,
  nodeAudio,
  nodeNotes,
  nodeContentAudit,
  nodeContentAuditComplete,
  state,
  dispatch,
}: {
  walkthroughId: string;
  nodes: readonly NodeRecord[];
  nodeMedia: Record<string, MediaRecord[]>;
  nodeAudio: Record<string, MediaRecord[]>;
  nodeNotes: Record<string, NoteRecord>;
  nodeContentAudit?: Record<string, NodeContentAudit>;
  nodeContentAuditComplete?: boolean;
  state: PinLayerState;
  dispatch: Dispatch<PinLayerAction>;
}) {
  const activeViewer = useViewerActiveState();
  const ownsActiveViewer =
    activeViewer.isActive &&
    activeViewer.walkthroughId === walkthroughId;
  const [confirmDeleteQueue, setConfirmDeleteQueue] = useState<string[]>([]);
  const {
    activeTool,
    confirmedMedia,
    deletedMediaIds,
    deleteDialogPinId,
    openPopupIds,
    recentNoteText,
    selectedAnnotationIds,
    selectedPinIds,
  } = state;

  const getNodeContentDetails = useCallback(
    (pinId: string) =>
      getNodeContentDetailsFromModel({
        pinId,
        nodeMedia,
        nodeAudio,
        nodeNotes,
        nodeContentAudit,
        nodeContentAuditComplete,
        confirmedMedia,
        deletedMediaIds,
        recentNoteText,
      }),
    [
      confirmedMedia,
      deletedMediaIds,
      nodeAudio,
      nodeMedia,
      nodeNotes,
      nodeContentAudit,
      nodeContentAuditComplete,
      recentNoteText,
    ],
  );

  const deletePinsNow = useCallback(
    (pinIds: string[]) => {
      for (const pinId of pinIds) {
        dispatch({ type: "NODE_DELETED", nodeId: pinId });
        void deleteNodeAction({ nodeId: pinId }).then((result) => {
          if (result.ok) {
            dispatchWalkthroughEvent("walkthrough.node.deleted", {
              walkthroughId,
              nodeId: pinId,
            });
          }
        });
      }
    },
    [dispatch, walkthroughId],
  );

  const deleteAnnotationsNow = useCallback(
    (annotationIds: string[]) => {
      if (annotationIds.length === 0) return;
      dispatchWalkthroughEvent("walkthrough.annotations.deleted", {
        walkthroughId,
        annotationIds,
      });
      for (const annotationId of annotationIds) {
        dispatch({ type: "ANNOTATION_DELETED", annotationId });
        void trackDrawingMutation(walkthroughId,"native",annotationId,()=>deleteAnnotationAction({ annotationId })).catch(()=>{});
      }
    },
    [dispatch, walkthroughId],
  );

  const handleSmartDelete = useCallback(
    (pinId: string) => {
      const node = nodes.find((candidate) => candidate.id === pinId);
      if (!node) return;

      const contentDetails = getNodeContentDetails(pinId);
      if (contentDetails.hasContent) {
        setConfirmDeleteQueue([pinId]);
        dispatch({ type: "DELETE_DIALOG_OPENED", pinId });
      } else {
        dispatch({ type: "NODE_DELETED", nodeId: pinId });
        void deleteNodeAction({ nodeId: pinId }).then((result) => {
          if (result.ok) {
            dispatchWalkthroughEvent("walkthrough.node.deleted", {
              walkthroughId,
              nodeId: pinId,
            });
          }
        });
      }
    },
    [dispatch, getNodeContentDetails, nodes, walkthroughId],
  );

  const advanceContentDeleteDialog = useCallback(
    (nodeId: string | null) => {
      if (!nodeId) {
        setConfirmDeleteQueue([]);
        dispatch({ type: "DELETE_DIALOG_CLOSED" });
        return;
      }
      const next = advanceDeleteQueue(confirmDeleteQueue, nodeId);
      setConfirmDeleteQueue(next.remaining);
      if (next.nextPinId) {
        dispatch({ type: "DELETE_DIALOG_OPENED", pinId: next.nextPinId });
      } else {
        dispatch({ type: "DELETE_DIALOG_CLOSED" });
      }
    },
    [confirmDeleteQueue, dispatch],
  );

  const handleDeleteSelection = useCallback(
    (pinIds: string[], annotationIds: string[]) => {
      const pinsWithContent: string[] = [];
      const pinsWithoutContent: string[] = [];
      for (const pinId of pinIds) {
        if (getNodeContentDetails(pinId).hasContent) pinsWithContent.push(pinId);
        else pinsWithoutContent.push(pinId);
      }

      deletePinsNow(pinsWithoutContent);
      deleteAnnotationsNow(annotationIds);

      if (pinsWithContent.length > 0) {
        setConfirmDeleteQueue(pinsWithContent);
        dispatch({ type: "DELETE_DIALOG_OPENED", pinId: pinsWithContent[0] });
      }
    },
    [deleteAnnotationsNow, deletePinsNow, dispatch, getNodeContentDetails],
  );

  useEffect(() => {
    if (!ownsActiveViewer) return;
    return addWalkthroughEventListener("walkthrough.nodes.erase.requested", ({ detail }) => {
      if (detail.walkthroughId !== walkthroughId) return;
      const ids = detail.nodeIds.filter(id => nodes.some(node => node.id === id));
      if (ids.length) handleDeleteSelection(ids, []);
    });
  }, [ownsActiveViewer, walkthroughId, nodes, handleDeleteSelection]);

  useEffect(() => {
    if (!ownsActiveViewer) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && openPopupIds.size > 0) {
        e.preventDefault();
        dispatch({ type: "POPUPS_ALL_CLOSED" });
        return;
      }
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (shouldIgnoreViewerHotkeyTarget(e.target)) return;
      const selectedPinIdList = Array.from(selectedPinIds);
      const selectedAnnotationIdList = Array.from(selectedAnnotationIds).filter(id => !annotationKeyWasHandled(e, id));
      if (selectedPinIdList.length === 0 && selectedAnnotationIdList.length === 0) return;
      if (!["select", "pan", "place-node", "eraser"].includes(activeTool)) return;
      e.preventDefault();
      if (selectedPinIdList.length === 1 && selectedAnnotationIdList.length === 0) {
        handleSmartDelete(selectedPinIdList[0]);
        return;
      }
      handleDeleteSelection(selectedPinIdList, selectedAnnotationIdList);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeTool,
    dispatch,
    handleDeleteSelection,
    handleSmartDelete,
    openPopupIds,
    ownsActiveViewer,
    selectedAnnotationIds,
    selectedPinIds,
  ]);

  return {
    advanceContentDeleteDialog,
    deleteDialogContent: deleteDialogPinId
      ? getNodeContentDetails(deleteDialogPinId).attachedContent
      : [],
    handleSmartDelete,
  };
}
