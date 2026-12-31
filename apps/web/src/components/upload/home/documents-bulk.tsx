"use client";

import { useCallback, useState, type ReactNode } from "react";
import type { ProjectEntry } from "@/lib/suite/project-types";
import { WALKTHROUGH_DELETE_NOT_ALLOWED } from "@/lib/walkthrough-delete-copy";
import { lockedReason, shareReason, viewOnlyReason } from "@/lib/walkthrough-lock-copy";
import { isNewWalk } from "@/lib/desktop/new-walk-list";
import type { Walkthrough } from "./home-types";
import { HomeIcon } from "./home-icons";
import { useHomeToast } from "./home-toast";
import { MoveToProjectDialog, type ProjectChangeMode } from "./move-to-project-dialog";
import { SELECT_ICONS, type SelectAction } from "./select-mode-bar";
import type { SwipeAction } from "./swipe-actions-row";
import { useDocumentActions, type DocumentRef } from "./use-document-actions";
import { SHARE_ONE_AT_A_TIME, type WalkthroughCardAction } from "./walkthrough-card-menu";
import { downloadWalkthroughs } from "./home-download";
import { saveDocumentList } from "./export-list";
import { useKeptWhileLeaving } from "./home-popover";
import { DIALOG_EXIT_MS } from "@/components/dialog-look";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

/**
 * How Delete works for these documents (KAL-932, KAL-931 D12). Your own go
 * to Archive, with Undo, as Survey's do; deleting forever happens only in
 * Archive. A company document a company admin may delete but doesn't own
 * can't go to Archive (Archive is the owner's), so there Delete… still asks
 * and deletes for good. A pick of both ("mixed") sends your own to Archive
 * and asks only about the rest. Anything else is off. A walk that is only on
 * this computer yet (KAL-997) has no Archive to go to, so it asks too.
 */
const goesToArchive = (doc: Walkthrough, userId?: string) =>
  Boolean(userId) && doc.owner_id === userId && !isNewWalk(doc.id);

export function deleteModeFor(docs: readonly Walkthrough[], userId?: string): "archive" | "forever" | "mixed" | "off" {
  if (!docs.length || docs.some((doc) => doc.lock)) return "off";
  if (docs.every((doc) => goesToArchive(doc, userId))) return "archive";
  if (!docs.every((doc) => (userId && doc.owner_id === userId) || doc.can_delete !== false)) return "off";
  if (docs.some((doc) => goesToArchive(doc, userId))) return "mixed";
  return "forever";
}

/** Why Delete is off for these, in words. */
export const deleteReasonFor = (docs: readonly Walkthrough[]): string =>
  lockedReason(docs, "delete") ?? WALKTHROUGH_DELETE_NOT_ALLOWED;

/** Every project a document is in (Home's list names the first; it sends
 * them all when there are more). */
export function projectIdsOf(doc: Walkthrough): string[] {
  if (doc.project_ids?.length) return [...doc.project_ids];
  return doc.project?.id ? [doc.project.id] : [];
}

/**
 * Move from Documents follows Survey, where a document lives in one
 * project: it joins the picked project and leaves every other one it is in.
 */
export const toDocumentRef = (doc: Walkthrough): DocumentRef => ({ id: doc.id, name: doc.name, projectIds: projectIdsOf(doc), locked: Boolean(doc.lock), viewOnly: doc.can_edit === false });

/** Why Move is off for these, in words. */
export const moveReasonFor = (docs: readonly Walkthrough[]): string | null => viewOnlyReason(docs) ?? lockedReason(docs, "move");

/** The one project all of `docs` are in and nowhere else, or null: moving
 * them there would change nothing. */
export function onlyProjectOf(docs: readonly Walkthrough[]): string | null {
  const first = docs[0] ? projectIdsOf(docs[0]) : [];
  if (first.length !== 1) return null;
  return docs.every((doc) => {
    const ids = projectIdsOf(doc);
    return ids.length === 1 && ids[0] === first[0];
  }) ? first[0] : null;
}

/**
 * Documents' actions on picked rows, for the Select-mode bar, the "N
 * selected" pane, the row menu and a phone row's swipe. One home for the
 * rules so the four never drift apart.
 */
export function useDocumentsBulk({
  userId,
  listedIds,
  onChanged,
  onWalkthroughAction,
  onDeleteSelected,
  onShareSelected,
  canDownload = false,
  onLabels,
}: {
  /** Download (KAL-907 round 4): the plan files, one after another. */
  canDownload?: boolean;
  /** Labels: open the label popover for these, at the control pressed. */
  onLabels?: (docs: Walkthrough[], trigger?: HTMLElement) => void;
  userId?: string;
  /** Home's list as the server last sent it (see useDocumentActions). */
  listedIds?: readonly string[];
  onChanged?: () => void;
  /** One document's own action, run by Home (Share, Duplicate, Delete…). */
  onWalkthroughAction?: (action: WalkthroughCardAction, walkthrough: Walkthrough) => void;
  /** Deletes Select mode's picks for good, after a confirm. */
  onDeleteSelected?: (request?: { ids: string[]; notOwned?: boolean }) => void;
  onShareSelected?: () => void;
}) {
  const toast = useHomeToast();
  const docActions = useDocumentActions({ onChanged, showToast: toast.show, listedIds });
  const [moveTarget, setMoveTarget] = useState<{ docs: Walkthrough[]; mode: ProjectChangeMode } | null>(null);

  const remove = useCallback((docs: Walkthrough[], fromSelection: boolean) => {
    const mode = deleteModeFor(docs, userId);
    if (mode === "archive") void docActions.archive(docs.map(toDocumentRef));
    else if (mode === "mixed") {
      // Yours go to Archive at once (Undo); only the rest are asked about.
      const own = docs.filter((doc) => goesToArchive(doc, userId));
      const rest = docs.filter((doc) => !goesToArchive(doc, userId));
      void docActions.archive(own.map(toDocumentRef));
      onDeleteSelected?.({ ids: rest.map(({ id }) => id), notOwned: rest.every((doc) => doc.owner_id !== userId) });
    } else if (mode === "forever") {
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

  const download = useCallback((docs: Walkthrough[]) => {
    if (!docs.length) return;
    void downloadWalkthroughs(docs, (notice) => toast.show(notice));
  }, [toast]);

  /** The Select-mode bar's and the pane's actions for these picks, in
   * Survey's order (SelectModeButtons, KAL-907 round 5): Duplicate, Move,
   * Copy, Share, Delete on the bar, then Download, Add labels… and Export
   * list (CSV) in its More menu. */
  const selectActions = useCallback((docs: Walkthrough[], { onDuplicated }: {
    /** Duplicate lets go of the picks, as Survey's does. */
    onDuplicated?: () => void;
  } = {}): SelectAction[] => {
    const deleteMode = deleteModeFor(docs, userId);
    const viewOnly = viewOnlyReason(docs);
    return [
      { key: "duplicate", label: "Duplicate", verb: "duplicate", icon: SELECT_ICONS.duplicate, can: viewOnly ?? true, run: () => { duplicate(docs); onDuplicated?.(); } },
      { key: "move", label: "Move to project…", barLabel: "Move", verb: "move", icon: SELECT_ICONS.move, can: moveReasonFor(docs) ?? true, run: () => setMoveTarget({ docs, mode: "move" }) },
      { key: "copy", label: "Copy to project…", barLabel: "Copy", verb: "copy", icon: SELECT_ICONS.copyTo, can: viewOnly ?? true, run: () => setMoveTarget({ docs, mode: "copy" }) },
      {
        key: "share",
        label: "Share",
        verb: "share",
        icon: SELECT_ICONS.share,
        can: docs.length > 1 ? SHARE_ONE_AT_A_TIME : shareReason(docs) ?? true,
        run: () => share(docs),
      },
      {
        key: "delete",
        label: deleteMode === "forever" ? "Delete forever…" : deleteMode === "mixed" ? "Delete…" : "Delete",
        verb: "delete",
        icon: SELECT_ICONS.delete,
        danger: true,
        can: deleteMode === "off" ? deleteReasonFor(docs) : true,
        run: () => remove(docs, true),
      },
      ...(canDownload
        ? [{ key: "download", label: docs.length === 1 ? "Export original" : "Export originals", verb: "download", icon: SELECT_ICONS.download, more: true, run: () => download(docs) }]
        : []),
      ...(onLabels
        ? [{ key: "labels", label: "Add labels…", verb: "label", icon: SELECT_ICONS.label, more: true, run: (trigger?: HTMLElement) => onLabels(docs, trigger) }]
        : []),
      { key: "export", label: "Export list (CSV)", verb: "export", icon: <HomeIcon name="fileCsv" />, more: true, run: () => toast.show({ text: saveDocumentList(docs) }) },
    ];
  }, [canDownload, download, duplicate, onLabels, remove, share, toast, userId]);

  /** A phone row's swipe: Share, Duplicate, Move and Delete. */
  const swipeActions = useCallback((doc: Walkthrough): SwipeAction[] => {
    const deleteMode = deleteModeFor([doc], userId);
    return [
      { key: "share", label: "Share", reason: shareReason([doc]), run: () => share([doc]) },
      { key: "duplicate", label: "Duplicate", reason: viewOnlyReason([doc]), run: () => duplicate([doc]) },
      { key: "move", label: "Move", reason: moveReasonFor([doc]), run: () => setMoveTarget({ docs: [doc], mode: "move" }) },
      {
        key: "delete",
        label: "Delete",
        danger: true,
        reason: deleteMode === "off" ? deleteReasonFor([doc]) : null,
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
    if (action === "download") {
      download(docs);
      return true;
    }
    return false;
  }, [download, duplicate, remove, share]);

  /** A drop on a project in the side menu: Move, as Survey's drop does. */
  const moveToProject = useCallback((docs: Walkthrough[], project: ProjectEntry) => {
    if (!docs.length) return;
    if (onlyProjectOf(docs) === project.id) {
      toast.show({ text: `Already in ${project.name}` });
      return;
    }
    docActions.changeProject(docs.map(toDocumentRef), project, "move").catch((error: unknown) => {
      toast.show({ kind: "error", text: failureWords("Couldn’t move the documents. Try again.", error) });
    });
  }, [docActions, toast]);

  // Move / Copy stays for its fade out (KAL-907 round 5).
  const shownMove = useKeptWhileLeaving(moveTarget, DIALOG_EXIT_MS);
  const dialog: ReactNode = shownMove ? (
    <MoveToProjectDialog
      closing={!moveTarget}
      count={shownMove.docs.length}
      itemName={shownMove.docs[0]?.name}
      initialMode={shownMove.mode}
      currentProjectId={onlyProjectOf(shownMove.docs)}
      leavingProjectIds={shownMove.docs.flatMap(projectIdsOf)}
      onClose={() => setMoveTarget(null)}
      onConfirm={(project, mode) => docActions.changeProject(shownMove.docs.map(toDocumentRef), project, mode)}
    />
  ) : null;

  return {
    hiddenIds: docActions.hiddenIds,
    selectActions,
    swipeActions,
    runMenuAction,
    moveToProject,
    download,
    explain: (reason: string) => toast.show({ text: reason }),
    showToast: toast.show,
    nodes: (
      <>
        {dialog}
        {toast.node}
      </>
    ),
  };
}
