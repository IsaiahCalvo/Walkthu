"use client";

import { useCallback, useRef, useState } from "react";
import { setDocumentArchived } from "@/app/actions/document-archive-actions";
import { duplicateWalkthroughAction } from "@/app/actions/walkthrough-duplicate-actions";
import { copyLiveThumbnail } from "@/lib/device-cache/live-thumbnail-cache";
import { linkProjectWalk, moveProjectWalk, unlinkProjectWalk } from "@/lib/suite/project-client";
import type { ProjectEntry } from "@/lib/suite/project-types";
import { archivedMessage, batchResultMessage, projectChangeMessage } from "./document-selection";
import type { HomeToastInput } from "./home-toast";
import type { ProjectChangeMode } from "./move-to-project-dialog";

/** What a bulk action needs to know of one document. */
export type DocumentRef = {
  id: string;
  name: string;
  /** The project it is shown in, which a Move takes it out of. */
  projectId?: string | null;
};

/** Runs `work` on each item, one after another, and counts what worked. */
async function eachOf<T>(items: readonly T[], work: (item: T) => Promise<boolean>) {
  const done: T[] = [];
  let failed = 0;
  for (const item of items) {
    let ok = false;
    try {
      ok = await work(item);
    } catch {
      ok = false;
    }
    if (ok) done.push(item);
    else failed += 1;
  }
  return { done, failed };
}

/**
 * Home's actions on picked documents (KAL-932), shared by Documents and a
 * project's files. Every one reuses an existing server action:
 *
 * - Delete moves to Archive (setDocumentArchived) with Undo, as Survey's
 *   Delete does; the rows leave the list at once and come back on Undo or a
 *   failure. Deleting forever happens only in Archive.
 * - Duplicate (duplicateWalkthroughAction), one after another.
 * - Move joins the picked project and leaves the one it was in; Copy
 *   duplicates, then links the copy (the suite projects route).
 * - Remove from project takes it out of the project, nothing else.
 *
 * `onChanged` asks Home for a fresh list once the server has changed.
 */
export function useDocumentActions({
  onChanged,
  showToast,
}: {
  onChanged?: () => void;
  showToast: (toast: HomeToastInput) => void;
}) {
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const hide = useCallback((ids: readonly string[], hidden: boolean) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (hidden) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  const run = useCallback(async (work: () => Promise<void>) => {
    if (busyRef.current) {
      showToast({ text: "Still working on the last change\u2026" });
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      await work();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [showToast]);

  const restore = useCallback(async (docs: readonly DocumentRef[]) => {
    const { done, failed } = await eachOf(docs, async (doc) => (await setDocumentArchived(doc.id, false)).ok);
    hide(done.map(({ id }) => id), false);
    onChanged?.();
    showToast(failed
      ? { kind: "error", text: batchResultMessage(done.length, failed, { past: "restored", verb: "restore" }) }
      : { text: done.length === 1 ? "Restored" : `Restored ${done.length} documents` });
  }, [hide, onChanged, showToast]);

  const archive = useCallback((docs: readonly DocumentRef[]) => run(async () => {
    if (!docs.length) return;
    hide(docs.map(({ id }) => id), true);
    const { done, failed } = await eachOf(docs, async (doc) => (await setDocumentArchived(doc.id, true)).ok);
    const doneIds = new Set(done.map(({ id }) => id));
    hide(docs.filter(({ id }) => !doneIds.has(id)).map(({ id }) => id), false);
    if (done.length) onChanged?.();
    if (failed) {
      showToast({
        kind: "error",
        text: done.length
          ? `${archivedMessage(done.length)}. ${failed} couldn’t move: you must own a document to delete it.`
          : "Couldn’t delete: you must own a document to move it to Archive.",
        undo: done.length ? () => void restore(done) : undefined,
      });
      return;
    }
    showToast({ text: archivedMessage(done.length), undo: () => void restore(done) });
  }), [hide, onChanged, restore, run, showToast]);

  const duplicate = useCallback((docs: readonly DocumentRef[]) => run(async () => {
    if (!docs.length) return;
    showToast({ text: docs.length === 1 ? `Duplicating “${docs[0].name}”…` : `Duplicating ${docs.length} documents…` });
    const { done, failed } = await eachOf(docs, async (doc) => {
      const result = await duplicateWalkthroughAction({ walkthroughId: doc.id });
      if (!result.ok) return false;
      await copyLiveThumbnail(doc.id, result.walkthroughId).catch(() => {});
      return true;
    });
    if (done.length) onChanged?.();
    showToast(failed
      ? { kind: "error", text: batchResultMessage(done.length, failed, { past: "duplicated", verb: "duplicate" }) }
      : { text: done.length === 1 ? "Duplicated" : `Duplicated ${done.length} documents` });
  }), [onChanged, run, showToast]);

  /** The Move or Copy picker's confirm. Throws when nothing worked, so the
   * picker stays open with the reason. */
  const changeProject = useCallback(async (docs: readonly DocumentRef[], project: ProjectEntry, mode: ProjectChangeMode) => {
    let firstError: unknown = null;
    const { done, failed } = await eachOf(docs, async (doc) => {
      try {
        if (mode === "move") {
          await moveProjectWalk(project.id, doc.id, doc.projectId ?? null);
          return true;
        }
        const copy = await duplicateWalkthroughAction({ walkthroughId: doc.id });
        if (!copy.ok) throw new Error(copy.reason);
        await copyLiveThumbnail(doc.id, copy.walkthroughId).catch(() => {});
        await linkProjectWalk(project.id, copy.walkthroughId);
        return true;
      } catch (error) {
        firstError ??= error;
        return false;
      }
    });
    if (done.length) onChanged?.();
    if (!done.length) {
      throw firstError instanceof Error ? firstError : new Error(`Could not ${mode} the documents.`);
    }
    showToast(failed
      ? { kind: "error", text: `${projectChangeMessage(mode, done.length, project.name)}. ${failed} failed.` }
      : { text: projectChangeMessage(mode, done.length, project.name) });
  }, [onChanged, showToast]);

  const removeFromProject = useCallback((docs: readonly DocumentRef[], projectId: string) => run(async () => {
    if (!docs.length) return;
    hide(docs.map(({ id }) => id), true);
    const { done, failed } = await eachOf(docs, async (doc) => {
      await unlinkProjectWalk(projectId, doc.id);
      return true;
    });
    const doneIds = new Set(done.map(({ id }) => id));
    hide(docs.filter(({ id }) => !doneIds.has(id)).map(({ id }) => id), false);
    if (done.length) onChanged?.();
    const undo = done.length
      ? () => void eachOf(done, async (doc) => {
        await linkProjectWalk(projectId, doc.id);
        return true;
      }).then(({ done: back }) => {
        hide(back.map(({ id }) => id), false);
        onChanged?.();
      })
      : undefined;
    showToast(failed
      ? { kind: "error", text: batchResultMessage(done.length, failed, { past: "removed", verb: "remove" }), undo }
      : { text: done.length === 1 ? "Removed from the project" : `Removed ${done.length} documents from the project`, undo });
  }), [hide, onChanged, run, showToast]);

  return { hiddenIds, busy, archive, duplicate, changeProject, removeFromProject };
}
