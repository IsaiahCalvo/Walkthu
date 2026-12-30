import { failureWords } from "@/vendor/survey-home/failureWords.js";
import type { ArchivedProject, ProjectEntry } from "./project-types";

/** What each change says when the server has no words of its own (KAL-1018). */
const NOT_DONE: Record<string, string> = {
  "create-project": "Couldn’t create the project",
  "new-walk": "Couldn’t create the document",
  link: "Couldn’t add the document to the project",
  unlink: "Couldn’t take the document out of the project",
  "rename-project": "Couldn’t rename the project",
  "archive-project": "Couldn’t move the project to Archive",
  "restore-project": "Couldn’t restore the project",
};

async function changeProject(op: string, fields: Record<string, string>) {
  const response = await fetch("/api/suite/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ op, ...fields }),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw new Error(detail?.error ?? (response.status === 403
      ? "You need edit access to this project."
      : failureWords(NOT_DONE[op] ?? "Couldn’t save to the project", { status: response.status })), { cause: response.status });
  }
  return response.status === 204 ? null : response.json();
}

export async function createSuiteProject(name: string): Promise<ProjectEntry> {
  return changeProject("create-project", { name });
}

export async function newProjectWalk(projectId?: string): Promise<{ id: string }> {
  return changeProject("new-walk", projectId ? { projectId } : {});
}

export async function linkProjectWalk(projectId: string, walkthroughId: string) {
  await changeProject("link", { projectId, walkthroughId });
}

/** Takes a document out of a project. The document itself stays. */
export async function unlinkProjectWalk(projectId: string, walkthroughId: string) {
  await changeProject("unlink", { projectId, walkthroughId });
}

/** What a Move did: the projects it left (for Undo) and, when it stopped
 * partway, why. */
export type MoveResult = { left: string[]; error: unknown | null };

/**
 * Moves a document into `toProjectId`: it joins that project, then leaves
 * each of `fromProjectIds` (the ones it was in). It joins first, so a
 * failure in between leaves it in both projects, never in none. A failure to
 * join throws (nothing changed); a failure to leave one returns what it left
 * so far with the error, so Undo can still put those back.
 */
export async function moveProjectWalk(
  toProjectId: string,
  walkthroughId: string,
  fromProjectIds: readonly string[] | string | null = [],
): Promise<MoveResult> {
  const from = (typeof fromProjectIds === "string" ? [fromProjectIds] : fromProjectIds ?? [])
    .filter((id) => id && id !== toProjectId);
  await linkProjectWalk(toProjectId, walkthroughId);
  const left: string[] = [];
  for (const id of from) {
    try {
      await unlinkProjectWalk(id, walkthroughId);
    } catch (error) {
      return { left, error };
    }
    left.push(id);
  }
  return { left, error: null };
}

/** This person's role in each project (a project left out: no role). */
export async function readProjectRoles(projectIds: readonly string[]): Promise<Record<string, string>> {
  const ids = [...new Set(projectIds)];
  const roles: Record<string, string> = {};
  for (let at = 0; at < ids.length; at += 50) {
    const response = await fetch(`/api/suite/projects?roles=${ids.slice(at, at + 50).map(encodeURIComponent).join(",")}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Couldn’t check your access to the project.");
    Object.assign(roles, ((await response.json()) as { roles?: Record<string, string> }).roles ?? {});
  }
  return roles;
}

/** Your projects in Survey's Archive. */
export async function listArchivedSuiteProjects(): Promise<ArchivedProject[]> {
  const response = await fetch("/api/suite/projects?archived=1", { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load archived projects.");
  return ((await response.json()) as { projects?: ArchivedProject[] }).projects ?? [];
}

export async function renameSuiteProject(projectId: string, name: string) {
  await changeProject("rename-project", { projectId, name });
}

/** Survey's project Archive: the project and its Survey documents, owner only. */
export async function archiveSuiteProject(projectId: string) {
  await changeProject("archive-project", { projectId });
}

export async function restoreSuiteProject(projectId: string) {
  await changeProject("restore-project", { projectId });
}
