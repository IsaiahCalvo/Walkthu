"use client";

import { purchaseUiHidden } from "@/lib/purchase-ui";
import type { AccountPlan } from "@/lib/account-plan";
import { createSuiteProject, linkProjectWalk, archiveSuiteProject, renameSuiteProject } from "@/lib/suite/project-client";
import type { ProjectAssets, ProjectEntry } from "@/lib/suite/project-types";
import { createClient } from "@/utils/supabase/client";
import { PROJECT_PHOTOS_BUCKET } from "@/vendor/survey-home/projectPhotos/projectPhotos.js";
import { coverPath, type ProjectSettingsRow, type settingsChanges } from "@/vendor/survey-home/projectAccess/projectAccess.js";
import { freeCopyName } from "@/vendor/survey-home/home/projectNameRules.js";
import { duplicateWalkthrough } from "./duplicate-walkthrough";
import { preparePhoto } from "./project-photos-data";

// What Home does to a project, on Survey's own tables with this person's own
// session: the row rules decide, and a write they refuse answers no row.

const db = () => createClient().schema("public");

/** How long the plan-limit toast stays, for its See plans link. */
export const PLAN_LIMIT_MS = 10_000;
const FREE_PROJECTS = 1;

/** Survey's words when an account has all the projects its plan allows, or
 * null while it may make one more. */
export function projectLimitReason(plan: AccountPlan | undefined, owned: number | null): string | null {
  if (plan !== "free" || owned === null || owned < FREE_PROJECTS) return null;
  const words = `You've reached the limit of ${FREE_PROJECTS} project on the Free plan.`;
  return purchaseUiHidden() ? words : `${words} Upgrade to Pro for unlimited projects.`;
}

/** The projects this person made, those in Archive too, as Survey counts. */
export async function countOwnedProjects(userId: string): Promise<number | null> {
  const { count, error } = await db().from("projects").select("id", { count: "exact", head: true }).eq("user_id", userId);
  return error ? null : count ?? 0;
}

/** True for someone on Walkthru Free who pays for Survey or has a company
 * seat. Projects are shared by the three apps, and the database lets them make
 * any number and invite people, so Walkthru must not tell them to upgrade
 * first (KAL-1046). Walkthru's own tools stay Free. */
export async function paysInAnotherApp(userId: string): Promise<boolean> {
  const { data, error } = await db().rpc("get_project_limit", { p_user_id: userId });
  return !error && typeof data === "number" && data > FREE_PROJECTS;
}

/** The words when this person can't make one more project, or null. Nothing
 * that couldn't be read holds them back: the database checks again. */
export async function projectLimitFor(plan: AccountPlan | undefined, userId: string): Promise<string | null> {
  if (plan !== "free") return null;
  const reason = projectLimitReason(plan, await countOwnedProjects(userId).catch(() => null));
  return reason && await paysInAnotherApp(userId).catch(() => false) ? null : reason;
}

/** This person's company, or null. Fails when it can't be read. */
export async function readMyCompany(): Promise<{ id: string; name: string; my_role?: string } | null> {
  const { data, error } = await db().rpc("get_my_organization");
  if (error) throw error;
  const row = data as { id?: string; name?: string | null; my_role?: string } | null;
  return row?.id ? { id: row.id, name: row.name ?? "", my_role: row.my_role } : null;
}

let company: ReturnType<typeof readMyCompany> | null = null;
/** The same, asked once a visit; null when it can't be read. */
export function loadMyCompany(): ReturnType<typeof readMyCompany> {
  company ??= readMyCompany();
  return company.catch(() => {
    company = null;
    return null;
  });
}

export async function readProjectSettings(projectId: string): Promise<ProjectSettingsRow> {
  const { data, error } = await db().from("projects")
    .select("id,name,description,cover_path,company_access,company_id,user_id").eq("id", projectId).single();
  if (error) throw error;
  return data as ProjectSettingsRow;
}

const refused = () => new Error("You need edit access to this project.");

export async function saveProjectSettings(project: ProjectSettingsRow, changes: ReturnType<typeof settingsChanges>): Promise<void> {
  const files = createClient().storage.from(PROJECT_PHOTOS_BUCKET);
  const patch: Record<string, string | null> = {};
  let uploaded: string | null = null;
  try {
    // First, by the list's own Rename, so a name already in use stops here.
    if (changes.name) await renameSuiteProject(project.id, changes.name);
    if (changes.coverFile) {
      const picture = await preparePhoto(changes.coverFile).catch(() => null);
      uploaded = picture && coverPath(project.id, project.cover_path, picture.mime);
      if (!picture || !uploaded) throw new Error("That picture could not be read. Use a JPEG, PNG or WebP picture.");
      const { error } = await files.upload(uploaded, picture.blob, { contentType: picture.mime, upsert: true });
      if (error) throw error;
      patch.cover_path = uploaded;
    } else if (changes.removeCover) patch.cover_path = null;
    if (changes.description !== undefined) patch.description = changes.description || null;
    if (Object.keys(patch).length) {
      const { data, error } = await db().from("projects")
        .update({ ...patch, updated_at: new Date().toISOString() }).eq("id", project.id).select("id");
      if (error) throw error;
      if (!data?.length) throw refused();
      const old = project.cover_path;
      if (old && "cover_path" in patch && old !== patch.cover_path) void files.remove([old]).catch(() => {});
      uploaded = null;
    }
    if (changes.access !== undefined) {
      const { error } = await db().rpc("set_project_access", { p_project: project.id, p_role: changes.access });
      if (error) throw error;
    }
  } catch (error) {
    if (uploaded && uploaded !== project.cover_path) void files.remove([uploaded]).catch(() => {});
    throw error;
  }
}

export async function leaveProject(projectId: string, userId: string): Promise<void> {
  const { data, error } = await db().from("project_collaborators")
    .delete().eq("project_id", projectId).eq("user_id", userId).select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("You could not leave this project.");
}

export async function readProjectWalks(projectId: string): Promise<ProjectAssets["walks"]> {
  const response = await fetch(`/api/suite/projects?project=${encodeURIComponent(projectId)}`, { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load this project’s files.");
  return ((await response.json()) as ProjectAssets).walks ?? [];
}

/** A new project of this person's own with copies of the Walkthru documents
 * in it. The people on the original are not on the copy. A copy that stops
 * partway goes to Archive. */
export async function duplicateProject(source: ProjectEntry, taken: readonly string[]): Promise<ProjectEntry> {
  const walks = await readProjectWalks(source.id);
  const made = await createSuiteProject(freeCopyName(source.name, taken));
  try {
    for (const walk of walks) {
      const copy = await duplicateWalkthrough(walk.id);
      if (!copy.ok) throw new Error(copy.reason);
      await linkProjectWalk(made.id, copy.walkthroughId);
    }
  } catch (error) {
    await archiveSuiteProject(made.id).catch(() => {});
    throw error;
  }
  return made;
}
