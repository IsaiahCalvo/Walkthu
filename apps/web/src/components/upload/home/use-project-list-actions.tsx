"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { archiveSuiteProject, renameSuiteProject, restoreSuiteProject } from "@/lib/suite/project-client";
import { isLooseSurveyDocuments, type ProjectAssets, type ProjectEntry } from "@/lib/suite/project-types";
import { archivedMessage, batchResultMessage } from "./document-selection";
import type { HomeToastInput } from "./home-toast";
import { RenameWalkthroughDialog } from "./rename-walkthrough-dialog";

export const PROJECT_OWNER_ONLY = "Only the project’s owner can delete it.";
export const PROJECT_EDIT_ONLY = "You need edit access to rename this project.";

/** Why a project can't be renamed or deleted here, or null when it can. */
export function projectActionReason(entry: ProjectEntry, action: "rename" | "delete"): string | null {
  if (isLooseSurveyDocuments(entry.id)) return "This is not a project.";
  if (action === "delete") return entry.role === "owner" ? null : PROJECT_OWNER_ONLY;
  return entry.role === "viewer" ? PROJECT_EDIT_ONLY : null;
}

/** How many Survey and Walkthru documents a project holds (null: unknown). */
export type ProjectCounts = { survey: number; walkthru: number } | null;

async function readCounts(projectId: string): Promise<ProjectCounts> {
  try {
    const response = await fetch(`/api/suite/projects?project=${encodeURIComponent(projectId)}`, { cache: "no-store" });
    if (!response.ok) return null;
    const detail = (await response.json()) as Partial<ProjectAssets>;
    return { survey: detail.documents?.length ?? 0, walkthru: detail.walks?.length ?? 0 };
  } catch {
    return null;
  }
}

const docs = (count: number, kind: string) => `${count} ${kind} document${count === 1 ? "" : "s"}`;

/**
 * The words of Delete's confirm: what goes to Archive with the project, how
 * long it waits there, and that Walkthru documents stay where they are.
 */
export function deleteProjectMessage(entries: readonly ProjectEntry[], counts: readonly ProjectCounts[]): string {
  const known = counts.every(Boolean);
  const survey = counts.reduce((sum, count) => sum + (count?.survey ?? 0), 0);
  const walkthru = counts.reduce((sum, count) => sum + (count?.walkthru ?? 0), 0);
  const one = entries.length === 1;
  const goes = !known
    ? `${one ? "It goes" : "They go"} to Archive with ${one ? "its" : "their"} Survey documents.`
    : survey
      ? `${one ? "It goes" : "They go"} to Archive with ${one ? "its" : "their"} ${docs(survey, "Survey")}.`
      : `${one ? "It goes" : "They go"} to Archive.`;
  const stay = walkthru
    ? ` ${one ? "Its" : "Their"} ${docs(walkthru, "Walkthru")} ${walkthru === 1 ? "stays" : "stay"} in Documents.`
    : "";
  return `${goes} You can restore ${one ? "it" : "them"} from Archive for 30 days; after that Survey deletes ${one ? "it" : "them"} for good.${stay}`;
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
}: {
  showToast: (toast: HomeToastInput) => void;
  onChanged: () => void;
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
    onChanged();
    const failed = entries.length - back.length;
    showToast(failed
      ? { kind: "error", text: batchResultMessage(back.length, failed, { past: "restored", verb: "restore", noun: "project" }) }
      : { text: back.length === 1 ? "Restored" : `Restored ${back.length} projects` });
  }, [hide, onChanged, showToast]);

  const archive = useCallback(async (entries: readonly ProjectEntry[]) => {
    if (!entries.length) return;
    const counts = await Promise.all(entries.map(({ id }) => readCounts(id)));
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
        firstError ||= error instanceof Error ? error.message : "";
      }
    }
    const doneIds = new Set(done.map(({ id }) => id));
    hide(entries.filter(({ id }) => !doneIds.has(id)).map(({ id }) => id), false);
    if (done.length) onChanged();
    const failed = entries.length - done.length;
    const undo = done.length ? () => void restore(done) : undefined;
    if (failed) {
      showToast({
        kind: "error",
        text: done.length
          ? `${archivedMessage(done.length, "project")}. ${failed} couldn’t move.`
          : `Couldn’t delete: ${firstError || "Try again."}`,
        undo,
      });
      return;
    }
    showToast({ text: archivedMessage(done.length, "project"), undo });
  }, [confirm, hide, onChanged, restore, showToast]);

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

  const renameDialog: ReactNode = renaming ? (
    <RenameWalkthroughDialog
      title="Rename project"
      fieldLabel="Project name"
      initialName={names.get(renaming.id) ?? renaming.name}
      onClose={() => setRenaming(null)}
      onSave={async (name) => {
        try {
          await renameSuiteProject(renaming.id, name);
        } catch (error) {
          return error instanceof Error ? error.message : "Could not rename the project.";
        }
        setNames((prev) => new Map(prev).set(renaming.id, name));
        onChanged();
        return null;
      }}
    />
  ) : null;

  return {
    hiddenIds,
    shownEntry,
    rename: setRenaming,
    archive,
    dialog: (
      <>
        {renameDialog}
        {confirmDialog}
      </>
    ),
  };
}
