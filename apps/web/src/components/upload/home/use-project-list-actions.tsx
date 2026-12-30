"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { archiveSuiteProject, renameSuiteProject, restoreSuiteProject } from "@/lib/suite/project-client";
import { PROJECT_NAME_MAX, isLooseSurveyDocuments, type ProjectEntry } from "@/lib/suite/project-types";
import { archivedMessage, batchResultMessage } from "./document-selection";
import { HOME_UNDO_TOAST_MS, type HomeToastInput } from "./home-toast";
import { duplicateProject, leaveProject } from "./project-data";
import { forgetDropProjects } from "./document-drag";
import { RenameWalkthroughDialog } from "./rename-walkthrough-dialog";
import { failureReason, failureWords } from "@/vendor/survey-home/failureWords.js";
import { afterUndoWindow } from "@/vendor/survey-home/undoWindow.js";

/** "Copying…" gives way to what came of it. */
const COPY_TOAST = "copy-projects";

/** Survey's own words for what a role may not do. */
export const PROJECT_OWNER_ONLY = "Only the project owner can do this";
export const PROJECT_EDIT_ONLY = "Viewers can look but not change this project";

/** Why a project can't be renamed or deleted here, or null when it can.
 * Only the person who made a project may delete it (Survey's
 * archive_project checks its maker), not a member promoted to owner. */
export function projectActionReason(entry: ProjectEntry, action: "rename" | "delete"): string | null {
  if (isLooseSurveyDocuments(entry.id)) return "This is not a project.";
  if (action === "delete") return (entry.creator ?? entry.role === "owner") ? null : PROJECT_OWNER_ONLY;
  return entry.role === "viewer" ? PROJECT_EDIT_ONLY : null;
}

/**
 * What the project list's menu does to a project. Delete is Survey's own
 * project Archive: the project and its Survey documents go together, owner
 * only, at once with Undo here and Restore in Home's Archive. The list hides
 * a project that went at once and shows a renamed one's new name before the
 * server's next answer.
 */
export function useProjectListActions({
  showToast,
  onChanged,
  userId,
}: {
  showToast: (toast: HomeToastInput) => void;
  onChanged: () => void;
  /** Who is signed in: Leave takes them off the project. */
  userId?: string | null;
}) {
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(() => new Set());
  const [names, setNames] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [renaming, setRenaming] = useState<ProjectEntry | null>(null);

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

  const restore = useCallback(async (entries: readonly ProjectEntry[]) => {
    const back: string[] = [];
    for (const entry of entries) {
      try {
        await restoreSuiteProject(entry.id);
        back.push(entry.id);
      } catch {
        // Counted below.
      }
    }
    hide(back, false);
    forgetDropProjects();
    onChanged();
    const failed = entries.length - back.length;
    showToast(failed
      ? { kind: "error", text: batchResultMessage(back.length, failed, { past: "restored", verb: "restore", noun: "project" }) }
      : { text: back.length === 1 ? "Restored" : `Restored ${back.length} projects` });
  }, [hide, onChanged, showToast]);

  const archive = useCallback(async (entries: readonly ProjectEntry[]) => {
    if (!entries.length) return;
    hide(entries.map(({ id }) => id), true);
    const done: ProjectEntry[] = [];
    let firstError = "";
    for (const entry of entries) {
      try {
        await archiveSuiteProject(entry.id);
        done.push(entry);
      } catch (error) {
        firstError ||= failureReason(error);
      }
    }
    const doneIds = new Set(done.map(({ id }) => id));
    hide(entries.filter(({ id }) => !doneIds.has(id)).map(({ id }) => id), false);
    if (done.length) {
      forgetDropProjects();
      onChanged();
    }
    const failed = entries.length - done.length;
    const undo = done.length ? () => void restore(done) : undefined;
    if (failed) {
      showToast({
        kind: "error",
        text: done.length
          ? `${archivedMessage(done.length, "project")}. ${failed} couldn’t move.`
          : `Couldn’t delete: ${firstError || "Try again."}`,
        undo,
        many: done.length > 1,
      });
      return;
    }
    showToast({ text: archivedMessage(done.length, "project"), undo, many: done.length > 1 });
  }, [hide, onChanged, restore, showToast]);

  // Leaving waits for its Undo, or happens at once when this page goes away.
  const leavingNow = useRef(new Map<string, () => void>());
  useEffect(() => {
    const waiting = leavingNow.current;
    return () => { for (const go of [...waiting.values()]) go(); };
  }, []);
  const leave = useCallback((entry: ProjectEntry) => {
    if (!userId) return;
    hide([entry.id], true);
    const go = () => {
      callOff();
      leavingNow.current.delete(entry.id);
      leaveProject(entry.id, userId).then(() => {
        forgetDropProjects();
        onChanged();
      }, (error: unknown) => {
        hide([entry.id], false);
        showToast({ kind: "error", text: failureWords("Could not save that change", error) });
      });
    };
    const callOff = afterUndoWindow(go, HOME_UNDO_TOAST_MS);
    leavingNow.current.set(entry.id, go);
    showToast({
      text: `You left ${entry.name}`,
      undo: () => {
        callOff();
        leavingNow.current.delete(entry.id);
        hide([entry.id], false);
      },
    });
  }, [hide, onChanged, showToast, userId]);

  /** Copies projects one after another; `taken` are the names in the list. */
  const duplicate = useCallback(async (entries: readonly ProjectEntry[], taken: readonly string[]) => {
    const names = [...taken];
    let done = 0;
    showToast({ text: entries.length === 1 ? "Copying the project…" : `Copying ${entries.length} projects…`, duration: 60_000, replaces: COPY_TOAST });
    try {
      for (const entry of entries) {
        names.push((await duplicateProject(entry, names)).name);
        done += 1;
      }
      showToast({ text: done === 1
        ? "Project copied. Only you can see the copy until you share it."
        : `${done} projects copied. Only you can see the copies until you share them.`, replaces: COPY_TOAST });
    } catch (error) {
      showToast({ kind: "error", text: `${done ? `${done} of ${entries.length} copied. ` : ""}${failureWords("Couldn’t duplicate the projects", error, { alwaysSay: Boolean(done) })}`, replaces: COPY_TOAST });
    }
    if (done) {
      forgetDropProjects();
      onChanged();
    }
  }, [onChanged, showToast]);

  // The same renamed entry each render, so an effect keyed on the picked
  // project doesn't run again for an object that only looks new.
  const renamedCache = useRef(new WeakMap<ProjectEntry, ProjectEntry>());
  /** The project as the list should show it, with a new name applied. */
  const shownEntry = useCallback((entry: ProjectEntry): ProjectEntry => {
    const name = names.get(entry.id);
    if (!name || name === entry.name) return entry;
    const cached = renamedCache.current.get(entry);
    if (cached?.name === name) return cached;
    const next = { ...entry, name };
    renamedCache.current.set(entry, next);
    return next;
  }, [names]);

  const saveName = useCallback(async (id: string, name: string) => {
    await renameSuiteProject(id, name);
    setNames((prev) => new Map(prev).set(id, name));
    forgetDropProjects();
    onChanged();
  }, [onChanged]);
  /** Renamed where the name stands: it shows at once, and goes back with a
   * note when the save fails. */
  const renameTo = useCallback((id: string, name: string) => {
    const before = names.get(id);
    setNames((prev) => new Map(prev).set(id, name));
    saveName(id, name).catch((error: unknown) => {
      setNames((prev) => {
        const next = new Map(prev);
        if (before === undefined) next.delete(id);
        else next.set(id, before);
        return next;
      });
      showToast({ kind: "error", text: failureWords("Could not rename the project.", error) });
    });
  }, [names, saveName, showToast]);

  const renameDialog: ReactNode = renaming ? (
    <RenameWalkthroughDialog
      title="Rename project"
      fieldLabel="Project name"
      maxLength={PROJECT_NAME_MAX}
      initialName={names.get(renaming.id) ?? renaming.name}
      onClose={() => setRenaming(null)}
      onSave={async (name) => {
        try {
          await saveName(renaming.id, name);
        } catch (error) {
          return failureWords("Could not rename the project.", error);
        }
        return null;
      }}
    />
  ) : null;

  return {
    hiddenIds,
    shownEntry,
    rename: setRenaming,
    renameTo,
    archive,
    leave,
    duplicate,
    dialog: renameDialog,
  };
}
