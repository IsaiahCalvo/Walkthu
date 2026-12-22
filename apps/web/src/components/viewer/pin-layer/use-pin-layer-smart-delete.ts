"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch } from "react";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import type {
  MediaRecord,
  NodeContentAudit,
  NodeRecord,
  NoteRecord,
} from "@/lib/walkthroughs";
import { useViewerActiveState } from "../viewer-active-state";
import { shouldIgnoreViewerHotkeyTarget } from "../viewer-hotkeys";
import { isUnsavedNodeId } from "./smart-delete-behavior";
import { dropPendingNode } from "./node-outbox";
import { deleteNodeKeepingOffline } from "./node-change-outbox";
import { getNodeContentDetails as getNodeContentDetailsFromModel } from "./pin-layer-model";
import type { PinLayerAction, PinLayerState } from "./pin-state";
import { nodeDeleteCommand } from "./node-history";
import { useRecordNodeHistory } from "./use-node-history";
import { randomUuid } from "../stroke-layer/annotation-history-mutation";

type DeleteSet = { pinIds: string[]; annotationIds: string[] };

const NOTHING_TO_DELETE: DeleteSet = { pinIds: [], annotationIds: [] };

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
  // What the open dialog asks about: everything one Delete press would take.
  const [confirmDelete, setConfirmDelete] = useState<DeleteSet>(NOTHING_TO_DELETE);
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

  // A node dropped a moment ago still carries its placeholder id until the
  // server answers. Deleting it then must wait for the real id, or the server
  // call misses and the node comes back once the save lands.
  const unsavedDeletesRef = useRef(new Set<string>());

  const recordNodeHistory = useRecordNodeHistory();

  const deleteNodeOnServer = useCallback(
    async (nodeId: string): Promise<boolean> => {
      // Offline (KAL-688): the delete is kept on this device and sent later.
      const result = await deleteNodeKeepingOffline(walkthroughId, nodeId);
      if (result.ok) {
        dispatchWalkthroughEvent("walkthrough.node.deleted", {
          walkthroughId,
          nodeId,
        });
      }
      return result.ok;
    },
    [walkthroughId],
  );

  useEffect(
    () =>
      addWalkthroughEventListener("walkthrough.node.created", (event) => {
        const detail = event.detail;
        const realId = detail?.nodeId;
        if (!detail?.tempId || !realId || detail.walkthroughId !== walkthroughId) return;
        if (!unsavedDeletesRef.current.delete(detail.tempId)) return;
        dispatch({ type: "NODE_DELETED", nodeId: realId });
        void deleteNodeOnServer(realId).then((ok) => {
          if (ok) recordNodeHistory(nodeDeleteCommand(walkthroughId, [realId]));
        });
      }),
    [deleteNodeOnServer, dispatch, recordNodeHistory, walkthroughId],
  );

  const deletePinsNow = useCallback(
    (pinIds: string[], historyGroupId: string | null = null) => {
      const saved: string[] = [];
      for (const pinId of pinIds) {
        dispatch({ type: "NODE_DELETED", nodeId: pinId });
        if (isUnsavedNodeId(pinId)) {
          unsavedDeletesRef.current.add(pinId);
          dropPendingNode(walkthroughId, pinId);
        } else {
          saved.push(pinId);
        }
      }
      if (saved.length === 0) return;
      void Promise.all(saved.map((pinId) => deleteNodeOnServer(pinId))).then(
        (results) => {
          const deleted = saved.filter((_, index) => results[index]);
          recordNodeHistory(
            nodeDeleteCommand(walkthroughId, deleted),
            historyGroupId,
          );
        },
      );
    },
    [deleteNodeOnServer, dispatch, recordNodeHistory, walkthroughId],
  );

  const deleteAnnotationsNow = useCallback(
    (annotationIds: string[], historyGroupId: string | null = null) => {
      if (annotationIds.length === 0) return;
      for (const annotationId of annotationIds) {
        dispatch({ type: "ANNOTATION_DELETED", annotationId });
      }
      // The stroke layer saves the delete so it can be undone.
      dispatchWalkthroughEvent("walkthrough.annotations.delete.requested", {
        walkthroughId,
        annotationIds,
        historyGroupId,
      });
    },
    [dispatch, walkthroughId],
  );

  const deleteSetNow = useCallback(
    ({ pinIds, annotationIds }: DeleteSet) => {
      // One Delete press is one undo step, nodes and drawings together.
      const historyGroupId = randomUuid();
      deletePinsNow(pinIds, historyGroupId);
      deleteAnnotationsNow(annotationIds, historyGroupId);
    },
    [deleteAnnotationsNow, deletePinsNow],
  );

  /**
   * Asks once, before anything goes, when a Node in the set has something
   * attached. It used to delete the others first and then ask Node by Node,
   * so Keep could not keep the set (#1087).
   */
  const handleDeleteSelection = useCallback(
    (pinIds: string[], annotationIds: string[]) => {
      const withContent = pinIds.find((pinId) => !isUnsavedNodeId(pinId) && getNodeContentDetails(pinId).hasContent);
      if (withContent === undefined) {
        deleteSetNow({ pinIds, annotationIds });
        return;
      }
      setConfirmDelete({ pinIds, annotationIds });
      dispatch({ type: "DELETE_DIALOG_OPENED", pinId: withContent });
    },
    [deleteSetNow, dispatch, getNodeContentDetails],
  );

  const handleSmartDelete = useCallback(
    (pinId: string) => {
      if (nodes.some((candidate) => candidate.id === pinId)) handleDeleteSelection([pinId], []);
    },
    [handleDeleteSelection, nodes],
  );

  const closeDeleteDialog = useCallback(() => {
    setConfirmDelete(NOTHING_TO_DELETE);
    dispatch({ type: "DELETE_DIALOG_CLOSED" });
  }, [dispatch]);

  const confirmDeleteDialog = useCallback(() => {
    deleteSetNow(confirmDelete);
    closeDeleteDialog();
  }, [closeDeleteDialog, confirmDelete, deleteSetNow]);

  useEffect(() => {
    if (!ownsActiveViewer) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && openPopupIds.size > 0) {
        if (e.defaultPrevented) return;
        e.preventDefault();
        dispatch({ type: "POPUPS_ALL_CLOSED", keepSelected: true });
        return;
      }
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (shouldIgnoreViewerHotkeyTarget(e.target)) return;
      const selectedPinIdList = Array.from(selectedPinIds);
      const selectedAnnotationIdList = Array.from(selectedAnnotationIds);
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
    closeDeleteDialog,
    confirmDeleteDialog,
    deleteDialogContent: deleteDialogPinId
      ? getNodeContentDetails(deleteDialogPinId).attachedContent
      : [],
    /** Everything the open dialog would delete. */
    deleteDialogSet: confirmDelete,
    /** How many of those Nodes have something attached. */
    deleteDialogWithContent: confirmDelete.pinIds.filter((pinId) => getNodeContentDetails(pinId).hasContent).length,
    handleSmartDelete,
  };
}
