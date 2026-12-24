"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { archiveSuiteProject, renameSuiteProject, restoreSuiteProject } from "@/lib/suite/project-client";
import { PROJECT_NAME_MAX, isLooseSurveyDocuments, type ProjectAssets, type ProjectEntry } from "@/lib/suite/project-types";
import { archivedMessage, batchResultMessage } from "./document-selection";
import type { HomeToastInput } from "./home-toast";
import { forgetDropProjects } from "./document-drag";
import { RenameWalkthroughDialog } from "./rename-walkthrough-dialog";
import { failureReason, failureWords } from "@/vendor/survey-home/failureWords.js";

export const PROJECT_OWNER_ONLY = "Only the project’s owner can delete it.";
export const PROJECT_EDIT_ONLY = "You need edit access to rename this project.";

/** Why a project can't be renamed or deleted here, or null when it can.
 * Only the person who made a project may delete it (Survey's
 * archive_project checks its maker), not a member promoted to owner. */
export function projectActionReason(entry: ProjectEntry, action: "rename" | "delete"): string | null {
  if (isLooseSurveyDocuments(entry.id)) return "This is not a project.";
  if (action === "delete") return (entry.creator ?? entry.role === "owner") ? null : PROJECT_OWNER_ONLY;
  return entry.role === "viewer" ? PROJECT_EDIT_ONLY : null;
}

/**
 * What Delete does to a project's contents, counted for its confirm (null:
 * unknown). `survey`: your own Survey documents, the ones that go to
 * Archive with it (Survey's archive_project takes only the maker's).
 * `walkthru`: your own Walkthru documents in it, which stay in Documents.
 * `drawings`: its Plot drawings, which stay with it.
 */
export type ProjectCounts = { survey: number; walkthru: number; drawings: number } | null;

export async function readCounts(projectId: string, userId: string | null | undefined): Promise<ProjectCounts> {
  if (!userId) return null;
  try {
    const response = await fetch(`/api/suite/projects?project=${encodeURIComponent(projectId)}`, { cache: "no-store" });
    if (!response.ok) return null;
    const detail = (await response.json()) as Partial<ProjectAssets>;
    const surveyDocs = detail.documents ?? [];
    // Without owners the count can't be trusted: say it without a number.
    if (surveyDocs.some(({ ownerId }) => !ownerId)) return null;
    return {
      survey: surveyDocs.filter(({ ownerId }) => ownerId === userId).length,
      walkthru: (detail.walks ?? []).filter(({ ownerId }) => ownerId === userId).length,
      drawings: detail.drawings?.length ?? 0,
    };
  } catch {
    return null;
  }
}

const count = (n: number, kind: string, noun = "document") => `${n} ${kind ? `${kind} ` : ""}${noun}${n === 1 ? "" : "s"}`;

/**
 * The words of Delete's confirm: which of your documents go to Archive with
 * the project, that the people it is shared with lose it, how long it waits
 * there, and what stays where it is.
 */
export function deleteProjectMessage(entries: readonly ProjectEntry[], counts: readonly ProjectCounts[]): string {
  const known = counts.every(Boolean);
  const survey = counts.reduce((sum, item) => sum + (item?.survey ?? 0), 0);
  const walkthru = counts.reduce((sum, item) => sum + (item?.walkthru ?? 0), 0);
  const drawings = counts.reduce((sum, item) => sum + (item?.drawings ?? 0), 0);
  const one = entries.length === 1;
  const it = one ? "it" : "them";
  const goes = !known
    ? `${one ? "It goes" : "They go"} to Archive with your Survey documents in ${it}.`
    : survey
      ? `${one ? "It goes" : "They go"} to Archive with your ${count(survey, "Survey")} in ${it}.`
      : `${one ? "It goes" : "They go"} to Archive.`;
  const shared = ` Anyone ${one ? "it is" : "they are"} shared with loses access, and their own documents in ${it} stay theirs.`;
  const back = ` You can restore ${it} from Archive for 30 days; after that Survey deletes ${it} for good.`;
  const plot = drawings ? ` ${one ? "Its" : "Their"} ${count(drawings, "Plot", "drawing")} ${drawings === 1 ? "stays" : "stay"} with ${it}.` : "";
  const stay = walkthru
    ? ` Your ${count(walkthru, "Walkthru")} in ${it} ${walkthru === 1 ? "stays" : "stay"} in Documents.`
    : "";
  return `${goes}${shared}${back}${plot}${stay}`;
}

/**
 * Rename and Delete for Home's project list (KAL-932). Delete is Survey's
 * own project Archive: the project and its Survey documents go together,
 * owner only, after a confirm that counts them, with Undo here and Restore
 * in Home's Archive. The list hides a deleted project at once and shows a
 * renamed one's new name before the server's next answer.
 */
export function useProjectListActions({
  showToast,
  onChanged,
  userId,
}: {
  showToast: (toast: HomeToastInput) => void;
  onChanged: () => void;
  /** Who is signed in: Delete's confirm counts only their own documents. */
  userId?: string | null;
}) {
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(() => new Set());
  const [names, setNames] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [renaming, setRenaming] = useState<ProjectEntry | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();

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
    const counts = await Promise.all(entries.map(({ id }) => readCounts(id, userId)));
    const one = entries.length === 1;
    if (!await confirm({
      title: one ? `Delete “${entries[0].name}”?` : `Delete ${entries.length} projects?`,
      message: deleteProjectMessage(entries, counts),
      confirmLabel: "Delete",
      danger: true,
    })) return;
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
  }, [confirm, hide, onChanged, restore, showToast, userId]);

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
    dialog: (
      <>
        {renameDialog}
        {confirmDialog}
      </>
    ),
  };
}
