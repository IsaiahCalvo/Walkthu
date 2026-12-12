import type { ProjectEntry } from "./project-types";

async function changeProject(op: string, fields: Record<string, string>) {
  const response = await fetch("/api/suite/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ op, ...fields }),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw new Error(detail?.error ?? (response.status === 403
      ? "You need edit access to this project." : "Could not save to the project. Try again."));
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

/**
 * Moves a document into `toProjectId`: it joins that project, then leaves
 * `fromProjectId` (the one it was shown in). It joins first, so a failure in
 * between leaves it in both projects, never in none.
 */
export async function moveProjectWalk(toProjectId: string, walkthroughId: string, fromProjectId?: string | null) {
  await linkProjectWalk(toProjectId, walkthroughId);
  if (fromProjectId && fromProjectId !== toProjectId) await unlinkProjectWalk(fromProjectId, walkthroughId);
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
