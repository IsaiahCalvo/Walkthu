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
