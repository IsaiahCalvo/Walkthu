"use client";

import { useCallback, useState, type ReactNode } from "react";
import { WALKTHROUGH_DELETE_NOT_ALLOWED } from "@/lib/walkthrough-delete-copy";
import type { Walkthrough } from "./home-types";
import { useHomeToast } from "./home-toast";
import { MoveToProjectDialog, type ProjectChangeMode } from "./move-to-project-dialog";
import { SELECT_ICONS, type SelectAction } from "./select-mode-bar";
import type { SwipeAction } from "./swipe-actions-row";
import { useDocumentActions, type DocumentRef } from "./use-document-actions";
import type { WalkthroughCardAction } from "./walkthrough-card-menu";

/**
 * How Delete works for these documents (KAL-932). Your own go to Archive,
 * with Undo, as Survey's do; deleting forever happens only in Archive. A
 * company document a company admin may delete but doesn't own can't go to
 * Archive (Archive is the owner's), so there Delete… still asks and deletes
 * for good, as before. Anything else is off.
 */
export function deleteModeFor(docs: readonly Walkthrough[], userId?: string): "archive" | "forever" | "off" {
  if (!docs.length) return "off";
  if (userId && docs.every((doc) => doc.owner_id === userId)) return "archive";
  if (docs.every((doc) => doc.can_delete !== false)) return "forever";
  return "off";
}

export const toDocumentRef = (doc: Walkthrough): DocumentRef => ({ id: doc.id, name: doc.name, projectId: doc.project?.id ?? null });

/**
 * Documents' actions on picked rows, for the Select-mode bar, the "N
 * selected" pane, the row menu and a phone row's swipe. One home for the
 * rules so the four never drift apart.
 */
export function useDocumentsBulk({
  userId,
  onChanged,
  onWalkthroughAction,
  onDeleteSelected,
  onShareSelected,
}: {
  userId?: string;
  onChanged?: () => void;
  /** One document's own action, run by Home (Share, Duplicate, Delete…). */
  onWalkthroughAction?: (action: WalkthroughCardAction, walkthrough: Walkthrough) => void;
  /** Deletes Select mode's picks for good, after a confirm. */
  onDeleteSelected?: () => void;
  onShareSelected?: () => void;
}) {
  const toast = useHomeToast();
  const docActions = useDocumentActions({ onChanged, showToast: toast.show });
  const [moveTarget, setMoveTarget] = useState<{ docs: Walkthrough[]; mode: ProjectChangeMode } | null>(null);

  const remove = useCallback((docs: Walkthrough[], fromSelection: boolean) => {
    const mode = deleteModeFor(docs, userId);
    if (mode === "archive") void docActions.archive(docs.map(toDocumentRef));
    else if (mode === "forever") {
      if (docs.length === 1 && onWalkthroughAction) onWalkthroughAction("delete", docs[0]);
      else if (fromSelection) onDeleteSelected?.();
    }
  }, [docActions, onDeleteSelected, onWalkthroughAction, userId]);

  const duplicate = useCallback((docs: Walkthrough[]) => {
    // One document goes through Home's own Duplicate, which shows its
    // progress in the list's notice; several go one after another here.
    if (docs.length === 1 && onWalkthroughAction) onWalkthroughAction("duplicate", docs[0]);
    else void docActions.duplicate(docs.map(toDocumentRef));
  }, [docActions, onWalkthroughAction]);

  const share = useCallback((docs: Walkthrough[]) => {
    if (docs.length !== 1) return;
    if (onWalkthroughAction) onWalkthroughAction("share", docs[0]);
    else onShareSelected?.();
  }, [onShareSelected, onWalkthroughAction]);

  /** The Select-mode bar's and the pane's actions for these picks. */
  const selectActions = useCallback((docs: Walkthrough[]): SelectAction[] => {
    const deleteMode = deleteModeFor(docs, userId);
    return [
      { key: "duplicate", label: "Duplicate", verb: "duplicate", icon: SELECT_ICONS.duplicate, run: () => duplicate(docs) },
      { key: "move", label: "Move to project", verb: "move", icon: SELECT_ICONS.move, run: () => setMoveTarget({ docs, mode: "move" }) },
      { key: "copy", label: "Copy to project", verb: "copy", icon: SELECT_ICONS.copy, run: () => setMoveTarget({ docs, mode: "copy" }) },
      {
        key: "share",
        label: "Share",
        verb: "share",
        icon: SELECT_ICONS.share,
        can: docs.length > 1 ? "Share one document at a time" : true,
        run: () => share(docs),
      },
      {
        key: "delete",
        label: deleteMode === "forever" ? "Delete forever" : "Delete",
        verb: "delete",
        icon: SELECT_ICONS.delete,
        danger: true,
        can: deleteMode === "off" ? WALKTHROUGH_DELETE_NOT_ALLOWED : true,
        run: () => remove(docs, true),
      },
    ];
  }, [duplicate, remove, share, userId]);

  /** A phone row's swipe: Share, Duplicate, Move and Delete. */
  const swipeActions = useCallback((doc: Walkthrough): SwipeAction[] => {
    const deleteMode = deleteModeFor([doc], userId);
    return [
      { key: "share", label: "Share", icon: SELECT_ICONS.share, run: () => share([doc]) },
      { key: "duplicate", label: "Duplicate", icon: SELECT_ICONS.duplicate, run: () => duplicate([doc]) },
      { key: "move", label: "Move", icon: SELECT_ICONS.move, run: () => setMoveTarget({ docs: [doc], mode: "move" }) },
      {
        key: "delete",
        label: "Delete",
        icon: SELECT_ICONS.delete,
        danger: true,
        reason: deleteMode === "off" ? WALKTHROUGH_DELETE_NOT_ALLOWED : null,
        run: () => remove([doc], false),
      },
    ];
  }, [duplicate, remove, share, userId]);

  /**
   * A row menu's pick. `docs` is the row, or every picked row when the menu
   * opened on one of several picks. Returns false for an action this hook
   * leaves to Home (Open, Rename, Send to …).
   */
  const runMenuAction = useCallback((action: WalkthroughCardAction, docs: Walkthrough[]): boolean => {
    if (action === "move" || action === "copy") {
      setMoveTarget({ docs, mode: action });
      return true;
    }
    if (action === "delete") {
      remove(docs, docs.length > 1);
      return true;
    }
    if (action === "duplicate") {
      duplicate(docs);
      return true;
    }
    if (action === "share") {
      share(docs);
      return true;
    }
    return false;
  }, [duplicate, remove, share]);

  const projectIds = new Set(moveTarget?.docs.map((doc) => doc.project?.id ?? "") ?? []);
  const sharedProject = projectIds.size === 1 ? [...projectIds][0] || null : null;
  const dialog: ReactNode = moveTarget ? (
    <MoveToProjectDialog
      count={moveTarget.docs.length}
      itemName={moveTarget.docs[0]?.name}
      initialMode={moveTarget.mode}
      currentProjectId={sharedProject}
      onClose={() => setMoveTarget(null)}
      onConfirm={(project, mode) => docActions.changeProject(moveTarget.docs.map(toDocumentRef), project, mode)}
    />
  ) : null;

  return {
    hiddenIds: docActions.hiddenIds,
    selectActions,
    swipeActions,
    runMenuAction,
    explain: (reason: string) => toast.show({ text: reason }),
    nodes: (
      <>
        {dialog}
        {toast.node}
      </>
    ),
  };
}
