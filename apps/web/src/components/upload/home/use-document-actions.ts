"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { setDocumentArchived } from "@/app/actions/document-archive-actions";
import { duplicateWalkthrough, keepInProjects, NOT_IN_PROJECT } from "./duplicate-walkthrough";
import { deleteWalkthroughsAction } from "@/app/actions/walkthrough-management-actions";
import { lockedReason, viewOnlyReason } from "@/lib/walkthrough-lock-copy";
import { copyLiveThumbnail } from "@/lib/device-cache/live-thumbnail-cache";
import { linkProjectWalk, moveProjectWalk, readProjectRoles, unlinkProjectWalk } from "@/lib/suite/project-client";
import { planLimitWords } from "@/lib/purchase-ui";
import { unplannedFailureWords } from "@/lib/unplanned-failure-words";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { ProjectEntry } from "@/lib/suite/project-types";
import { archivedMessage, batchResultMessage, projectChangeMessage } from "./document-selection";
import type { HomeToastInput } from "./home-toast";
import type { ProjectChangeMode } from "./move-to-project-dialog";

/** What a bulk action needs to know of one document. */
export type DocumentRef = {
  id: string;
  name: string;
  /**
   * The projects a Move takes it out of. A document lives in one project, as
   * Survey's does: from Documents that is every project it is in; from a
   * project's own list, that project.
   */
  projectIds?: readonly string[];
  /** A locked document stays in its project until it is unlocked. */
  locked?: boolean;
  /** This person may only look at it. */
  viewOnly?: boolean;
};

/** One job, one toast: "Duplicating…" stays until "Duplicated" takes its place. */
export const DUPLICATE_TOAST = "duplicate";

/** Fired when documents come back from Archive anywhere on Home, so a list
 * that hid them while they left shows them again. */
export const DOCUMENTS_RESTORED_EVENT = "walkthru:documents-restored";

export function announceDocumentsRestored(ids: readonly string[]) {
  if (typeof window === "undefined" || !ids.length) return;
  window.dispatchEvent(new CustomEvent(DOCUMENTS_RESTORED_EVENT, { detail: { ids: [...ids] } }));
}

/** Tells an open tab that its document is in Archive now. */
export function announceDocumentsArchived(ids: readonly string[]) {
  for (const walkthroughId of ids) dispatchWalkthroughEvent("walkthrough.archived", { walkthroughId });
}

/** Runs `work` on each item, one after another, and counts what worked. */
async function eachOf<T>(items: readonly T[], work: (item: T) => Promise<boolean>) {
  const done: T[] = [];
  let failed = 0;
  let why: unknown = null;
  for (const item of items) {
    let ok = false;
    try {
      ok = await work(item);
    } catch (error) {
      why ??= error;
    }
    if (ok) done.push(item);
    else failed += 1;
  }
  return { done, failed, why };
}

/** What came of a batch, with the reason when none of it went through. */
function resultWords(done: number, failed: number, words: { past: string; verb: string }, why: unknown) {
  const said = batchResultMessage(done, failed, words);
  return done ? said : unplannedFailureWords(said, why);
}

/** Roles that may take a document out of a project (the row rules' editors). */
const CAN_EDIT = new Set(["owner", "editor"]);

export const STILL_WORKING = "Still working on the last change…";

/** The ids still hidden once a new list arrives: one the list no longer
 * names is gone for good there, so it needs no hiding. */
export function keepHidden(hidden: ReadonlySet<string>, listedIds: readonly string[]): ReadonlySet<string> {
  if (!hidden.size) return hidden;
  const listed = new Set(listedIds);
  const next = new Set([...hidden].filter((id) => listed.has(id)));
  return next.size === hidden.size ? hidden : next;
}

/**
 * Home's actions on picked documents (KAL-932), shared by Documents and a
 * project's files. Every one reuses an existing server action:
 *
 * - Delete moves to Archive (setDocumentArchived) with Undo, as Survey's
 *   Delete does; the rows leave the list at once and come back on Undo or a
 *   failure. Deleting forever happens only in Archive.
 * - Duplicate (duplicateWalkthrough), one after another. A copy stays in the
 *   original's projects (keepInProjects).
 * - Move joins the picked project and leaves the ones it was in, with Undo;
 *   Copy duplicates, then links the copy (the suite projects route).
 * - Remove from project takes it out of the project, nothing else.
 *
 * One change runs at a time, Undo included: a second waits with a note.
 * `onChanged` asks Home for a fresh list once the server has changed.
 * `listedIds` is the list as the server last sent it; a hidden row it no
 * longer names stops being hidden, so a later restore shows it again.
 */
export function useDocumentActions({
  onChanged,
  showToast,
  listedIds,
}: {
  onChanged?: () => void;
  showToast: (toast: HomeToastInput) => void;
  listedIds?: readonly string[];
}) {
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const hide = useCallback((ids: readonly string[], hidden: boolean) => {
    if (!ids.length) return;
    setHiddenIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (hidden) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  const listedKey = listedIds?.join(",");
  useEffect(() => {
    if (listedKey === undefined) return;
    setHiddenIds((prev) => keepHidden(prev, listedKey ? listedKey.split(",") : []));
  }, [listedKey]);

  useEffect(() => {
    const onRestored = (event: Event) => hide((event as CustomEvent<{ ids?: string[] }>).detail?.ids ?? [], false);
    window.addEventListener(DOCUMENTS_RESTORED_EVENT, onRestored);
    return () => window.removeEventListener(DOCUMENTS_RESTORED_EVENT, onRestored);
  }, [hide]);

  /** Runs one change at a time. False: another was still running. With
   * `quiet`, the caller says so itself (one message, never two). */
  const run = useCallback(async (work: () => Promise<void>, { quiet = false }: { quiet?: boolean } = {}): Promise<boolean> => {
    if (busyRef.current) {
      if (!quiet) showToast({ text: STILL_WORKING });
      return false;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      await work();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    return true;
  }, [showToast]);

  /** An Undo that runs as one change, and says so when it fails. */
  const undoing = useCallback((work: () => Promise<{ done: number; failed: number; why?: unknown }>) => () => {
    void run(async () => {
      const { done, failed, why } = await work().catch((error: unknown) => ({ done: 0, failed: 1, why: error }));
      onChanged?.();
      if (failed) {
        showToast({
          kind: "error",
          text: done ? `Undo only partly worked: ${failed} couldn’t go back.` : unplannedFailureWords("Couldn’t undo", why),
        });
      }
    });
  }, [onChanged, run, showToast]);

  const restore = useCallback(async (docs: readonly DocumentRef[]) => {
    let reason = "";
    const { done, failed, why } = await eachOf(docs, async (doc) => {
      const result = await setDocumentArchived(doc.id, false);
      if (!result.ok) reason ||= planLimitWords(result.reason ?? "");
      return result.ok;
    });
    hide(done.map(({ id }) => id), false);
    onChanged?.();
    // The rows coming back say it worked, as in Survey.
    if (failed) {
      showToast({ kind: "error", text: reason || resultWords(done.length, failed, { past: "restored", verb: "restore" }, why) });
    }
  }, [hide, onChanged, showToast]);

  const restoreUndo = useCallback((docs: readonly DocumentRef[]) => () => {
    void run(() => restore(docs));
  }, [restore, run]);

  const archive = useCallback((docs: readonly DocumentRef[]) => run(async () => {
    if (!docs.length) return;
    hide(docs.map(({ id }) => id), true);
    const { done, failed, why } = await eachOf(docs, async (doc) => (await setDocumentArchived(doc.id, true)).ok);
    announceDocumentsArchived(done.map(({ id }) => id));
    const doneIds = new Set(done.map(({ id }) => id));
    hide(docs.filter(({ id }) => !doneIds.has(id)).map(({ id }) => id), false);
    if (done.length) onChanged?.();
    if (failed) {
      showToast({
        kind: "error",
        text: done.length
          ? `${archivedMessage(done.length)}. ${failed} couldn’t move.`
          : unplannedFailureWords(`Couldn’t move ${failed === 1 ? docs[0].name || "it" : `${failed} documents`} to Archive`, why),
        undo: done.length ? restoreUndo(done) : undefined,
        many: done.length > 1,
      });
      return;
    }
    showToast({ text: archivedMessage(done.length), undo: restoreUndo(done), many: done.length > 1 });
  }), [hide, onChanged, restoreUndo, run, showToast]);

  const duplicate = useCallback((docs: readonly DocumentRef[]) => run(async () => {
    if (!docs.length) return;
    showToast({ text: docs.length === 1 ? `Duplicating “${docs[0].name}”…` : `Duplicating ${docs.length} documents…`, duration: 0, replaces: DUPLICATE_TOAST });
    let reason = "";
    let loose = false;
    const { done, failed } = await eachOf(docs, async (doc) => {
      const result = await duplicateWalkthrough(doc.id);
      if (!result.ok) {
        reason ||= result.reason;
        return false;
      }
      await copyLiveThumbnail(doc.id, result.walkthroughId).catch(() => {});
      if (!(await keepInProjects(result.walkthroughId, doc.projectIds ?? []))) loose = true;
      return true;
    });
    if (done.length) onChanged?.();
    showToast(failed
      ? { kind: "error", replaces: DUPLICATE_TOAST, text: [batchResultMessage(done.length, failed, { past: "duplicated", verb: "duplicate" }), reason].filter(Boolean).join(". ") }
      : loose
        ? { kind: "error", replaces: DUPLICATE_TOAST, text: NOT_IN_PROJECT }
        : { replaces: DUPLICATE_TOAST, text: done.length === 1 ? "Duplicated" : `Duplicated ${done.length} documents` });
  }), [onChanged, run, showToast]);

  /**
   * The Move or Copy picker's confirm, and a drop on a project. Throws when
   * nothing worked, so the picker stays open with the reason.
   *
   * Move: a document leaves only projects this person may edit. One in a
   * project they can only view stays where it is, checked before anything
   * changes, and the toast says so. Undo puts the moved ones back.
   *
   * Copy: when the copy can't join the project it is deleted again, so no
   * stray duplicate is left behind; if even that fails, the toast says where
   * the copy is.
   */
  const changeProject = useCallback(async (docs: readonly DocumentRef[], project: ProjectEntry, mode: ProjectChangeMode) => {
    let failure: unknown = null;
    const ran = await run(async () => {
      let firstError: unknown = null;
      let blocked = 0;
      let todo = docs;
      const viewOnly = viewOnlyReason(docs.map((doc) => ({ can_edit: !doc.viewOnly })));
      if (viewOnly) throw new Error(viewOnly);
      if (mode === "move") {
        const locked = lockedReason(docs.map((doc) => ({ lock: doc.locked })), "move");
        if (locked) throw new Error(locked);
        const sources = [...new Set(docs.flatMap((doc) => doc.projectIds ?? []))].filter((id) => id !== project.id);
        if (sources.length) {
          const roles = await readProjectRoles(sources);
          todo = docs.filter((doc) => (doc.projectIds ?? [])
            .every((id) => id === project.id || CAN_EDIT.has(roles[id] ?? "")));
          blocked = docs.length - todo.length;
          if (!todo.length) {
            throw new Error(docs.length === 1
              ? "You need edit access to the project it is in now to move it out."
              : "You need edit access to the projects these are in now to move them out.");
          }
        }
      }
      const moved: { doc: DocumentRef; left: string[]; joined: boolean }[] = [];
      let stray = 0;
      // Joined the new project but couldn't leave every old one: in both.
      let partial = 0;
      const { done, failed } = await eachOf(todo, async (doc) => {
        try {
          if (mode === "move") {
            const wasIn = (doc.projectIds ?? []).includes(project.id);
            const { left, error } = await moveProjectWalk(project.id, doc.id, doc.projectIds ?? []);
            // Recorded even when it stopped partway, so Undo puts it back.
            moved.push({ doc, left, joined: !wasIn });
            if (error) {
              partial += 1;
              throw error;
            }
            return true;
          }
          const copy = await duplicateWalkthrough(doc.id);
          if (!copy.ok) throw new Error(copy.reason);
          await copyLiveThumbnail(doc.id, copy.walkthroughId).catch(() => {});
          try {
            await linkProjectWalk(project.id, copy.walkthroughId);
          } catch (linkError) {
            // Take the copy back out, so a failed Copy leaves nothing behind.
            const removed = await deleteWalkthroughsAction([copy.walkthroughId]).catch(() => ({ ok: false as const }));
            if (!removed.ok) stray += 1;
            throw linkError;
          }
          return true;
        } catch (error) {
          firstError ??= error;
          return false;
        }
      });
      if (done.length || stray || partial) onChanged?.();
      if (!done.length && !partial) {
        if (stray) {
          showToast({ kind: "error", text: `Copied, but not added to ${project.name}. The copy is in Documents.` });
          return;
        }
        throw firstError instanceof Error ? firstError : new Error(`Couldn’t ${mode} the documents. Try again.`);
      }
      const undo = mode === "move" && moved.length ? undoing(async () => {
        const result = await eachOf(moved, async ({ doc, left, joined }) => {
          for (const id of left) await linkProjectWalk(id, doc.id);
          if (joined) await unlinkProjectWalk(project.id, doc.id);
          return true;
        });
        return { done: result.done.length, failed: result.failed, why: result.why };
      }) : undefined;
      const message = done.length
        ? projectChangeMessage(mode, done.length, project.name)
        : `Couldn’t finish the move to ${project.name.trim() || "the project"}`;
      const notes = [
        partial ? `${partial} joined it but couldn’t leave ${partial === 1 ? "a project it was in" : "every project they were in"}` : "",
        failed - stray - partial > 0 ? `${failed - stray - partial} failed` : "",
        blocked ? `${blocked} stayed: you can’t edit the project ${blocked === 1 ? "it is" : "they are"} in` : "",
        stray ? `${stray} cop${stray === 1 ? "y is" : "ies are"} in Documents but not the project` : "",
      ].filter(Boolean);
      const many = moved.length > 1;
      showToast(notes.length
        ? { kind: "error", text: `${message}. ${notes.join("; ")}.`, undo, many }
        : { text: message, undo, many });
    }, { quiet: true }).catch((error: unknown) => {
      failure = error;
      return true;
    });
    if (failure) throw failure;
    if (!ran) throw new Error(STILL_WORKING);
  }, [onChanged, run, showToast, undoing]);

  const removeFromProject = useCallback((docs: readonly DocumentRef[], projectId: string) => run(async () => {
    if (!docs.length) return;
    hide(docs.map(({ id }) => id), true);
    const { done, failed, why } = await eachOf(docs, async (doc) => {
      await unlinkProjectWalk(projectId, doc.id);
      return true;
    });
    const doneIds = new Set(done.map(({ id }) => id));
    hide(docs.filter(({ id }) => !doneIds.has(id)).map(({ id }) => id), false);
    if (done.length) onChanged?.();
    const undo = done.length
      ? undoing(async () => {
        const result = await eachOf(done, async (doc) => {
          await linkProjectWalk(projectId, doc.id);
          return true;
        });
        hide(result.done.map(({ id }) => id), false);
        return { done: result.done.length, failed: result.failed, why: result.why };
      })
      : undefined;
    showToast(failed
      ? { kind: "error", text: resultWords(done.length, failed, { past: "removed", verb: "remove" }, why), undo, many: done.length > 1 }
      : { text: done.length === 1 ? "Removed from the project" : `Removed ${done.length} documents from the project`, undo, many: done.length > 1 });
  }), [hide, onChanged, run, showToast, undoing]);

  return { hiddenIds, busy, archive, duplicate, changeProject, removeFromProject };
}
