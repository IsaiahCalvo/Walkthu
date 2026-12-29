"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { planConfigFor } from "@/lib/account-plan";
import { dbErrorReason } from "@/lib/db-error-reason";
import { createClient } from "@/utils/supabase/server";

/** A template deleted before this went for good: the app said so then, and
 * its Categories left it. One deleted forever from Archive is dated back
 * past it, so it reads the same. */
const ARCHIVE_STARTS = "2026-12-24T00:00:00.000Z";
const GONE = "2000-01-01T00:00:00.000Z";
const FAILED = "Couldn’t change your archive. Try again.";

export type ArchivedTemplate = { id: string; name: string; archivedAt: string; categories: string[] };

export type TemplateArchiveResult = { ok: true } | { ok: false; reason: string };

const idsOf = (ids: unknown): string[] =>
  Array.isArray(ids) ? [...new Set(ids.filter((id): id is string => typeof id === "string" && id !== ""))].slice(0, 200) : [];

export async function listArchivedTemplatesAction(): Promise<ArchivedTemplate[]> {
  const user = await getCurrentUser();
  if (!user || user.isGuest) throw new Error("Sign in to view Archive.");
  const db = await createClient();
  const { data, error } = await db.from("templates").select("id,name,deleted_at")
    .eq("owner_id", user.id).gte("deleted_at", ARCHIVE_STARTS).order("deleted_at", { ascending: false });
  if (error) throw new Error(FAILED);
  const templates = (data ?? []) as Array<{ id: string; name: string; deleted_at: string }>;
  if (templates.length === 0) return [];
  const { data: categories, error: categoriesError } = await db.from("node_types").select("template_id,name")
    .in("template_id", templates.map(({ id }) => id)).is("walkthrough_id", null).is("deleted_at", null)
    .order("sort_order", { ascending: true });
  if (categoriesError) throw new Error(FAILED);
  const names = new Map<string, string[]>();
  for (const row of (categories ?? []) as Array<{ template_id: string; name: string }>) {
    names.set(row.template_id, [...(names.get(row.template_id) ?? []), row.name]);
  }
  return templates.map((row) => ({ id: row.id, name: row.name, archivedAt: row.deleted_at, categories: names.get(row.id) ?? [] }));
}

/** Puts archived templates back in Templates, their Categories with them. */
export async function restoreTemplatesAction(templateIds: string[]): Promise<TemplateArchiveResult> {
  const user = await getCurrentUser();
  const ids = idsOf(templateIds);
  if (!user || user.isGuest || ids.length === 0) return { ok: false, reason: FAILED };
  const db = await createClient();
  const limit = planConfigFor(user.accountPlan ?? "free").templateLimit;
  if (limit !== null) {
    const { count, error } = await db.from("templates").select("id", { count: "exact", head: true })
      .eq("owner_id", user.id).is("deleted_at", null);
    if (error) return { ok: false, reason: dbErrorReason(error, FAILED) };
    if ((count ?? 0) + ids.length > limit) {
      return { ok: false, reason: `Free accounts are limited to ${limit} template. Upgrade to Pro for unlimited templates.` };
    }
  }
  const { data, error } = await db.from("templates").update({ deleted_at: null })
    .in("id", ids).eq("owner_id", user.id).select("id");
  if (error || (data ?? []).length === 0) return { ok: false, reason: dbErrorReason(error, FAILED) };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Takes one archived template out of Archive for good. Its Categories only
 * leave it: Nodes already placed still wear their look. */
export async function deleteTemplateForeverAction(templateId: string): Promise<TemplateArchiveResult> {
  const user = await getCurrentUser();
  if (!user || user.isGuest || !idsOf([templateId]).length) return { ok: false, reason: FAILED };
  const db = await createClient();
  const { data, error } = await db.from("templates").update({ deleted_at: GONE })
    .eq("id", templateId).eq("owner_id", user.id).gte("deleted_at", ARCHIVE_STARTS).select("id").maybeSingle();
  if (error || !data) return { ok: false, reason: dbErrorReason(error, FAILED) };
  const detached = await db.from("node_types").update({ template_id: null })
    .eq("template_id", templateId).eq("owner_id", user.id).is("walkthrough_id", null);
  if (detached.error) return { ok: false, reason: dbErrorReason(detached.error, FAILED) };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Puts deleted Categories back in the template they were in (Undo). */
export async function restoreTemplateCategoriesAction(input: { templateId: string; ids: string[] }): Promise<TemplateArchiveResult> {
  const user = await getCurrentUser();
  const ids = idsOf(input?.ids);
  if (!user || user.isGuest || ids.length === 0 || typeof input.templateId !== "string") return { ok: false, reason: FAILED };
  const db = await createClient();
  const { data: template, error: templateError } = await db.from("templates").select("id")
    .eq("id", input.templateId).eq("owner_id", user.id).is("deleted_at", null).maybeSingle();
  if (templateError || !template) return { ok: false, reason: dbErrorReason(templateError, "That template isn’t there any more.") };
  const { error } = await db.from("node_types").update({ template_id: input.templateId })
    .in("id", ids).eq("owner_id", user.id).is("template_id", null).is("walkthrough_id", null).is("deleted_at", null);
  if (error) return { ok: false, reason: dbErrorReason(error, FAILED) };
  revalidatePath("/", "layout");
  return { ok: true };
}
