import { projectNamePattern } from "@walkthrough/shared";
import type { ProjectAssetRow } from "@/lib/projectAssets";
import { supabase } from "@/lib/supabase";

export type ProjectPage = { entries: ProjectAssetRow[]; hasNext: boolean; looseSurveyCount: number; query: string };
export const PAGE_SIZE = 50;

/** Your own live Survey documents in no project, as Survey's Documents page counts them. */
export async function looseSurveyDocuments(signal: AbortSignal, columns: string, head = false) {
  const { data: { session } } = await supabase.auth.getSession();
  const userId = session?.user.id ?? "";
  return supabase.schema("public").from("documents")
    .select(columns, head ? { head: true, count: "exact" } : undefined)
    .eq("user_id", userId)
    .is("project_id", null)
    .eq("archived", false)
    .is("superseded_by", null)
    .is("user_archived_at", null)
    .order("name")
    .order("id")
    .abortSignal(signal);
}

export async function loadProjectPage(offset: number, query: string, signal: AbortSignal): Promise<ProjectPage> {
  const db = supabase.schema("public");
  // The loose Survey documents row sits at the top of the first page only.
  const loose = offset === 0
    ? await looseSurveyDocuments(signal, "id", true).catch(() => null)
    : null;
  const list = db.from("projects")
    .select("id,name")
    .is("user_archived_at", null);
  const pattern = projectNamePattern(query);
  if (pattern) list.regexIMatch("name", pattern);
  const { data, error } = await list
    .order("name")
    .order("id")
    .range(offset, offset + PAGE_SIZE)
    .abortSignal(signal);
  if (error) throw error;
  const rows = data ?? [];
  return {
    query,
    entries: rows.slice(0, PAGE_SIZE),
    hasNext: rows.length > PAGE_SIZE,
    looseSurveyCount: loose && !loose.error ? loose.count ?? 0 : 0,
  };
}

/** Mirror the web Projects route's owner-scoped insert and 200-character name. */
export async function createProject(userId: string, rawName: string): Promise<ProjectAssetRow> {
  const name = rawName.trim();
  if (!name || name.length > 200) throw new Error("Enter a project name up to 200 characters.");
  const { data: { session } } = await supabase.auth.getSession();
  if (!userId || session?.user.id !== userId || session.user.is_anonymous) {
    throw new Error("Sign in to create a project.");
  }
  const { data, error } = await supabase.schema("public").from("projects")
    .insert({ name, user_id: userId }).select("id,name").single();
  if (error || !data) throw new Error("Could not create this project. Check your connection and try again.");
  return data;
}
