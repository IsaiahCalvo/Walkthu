// Templates and their Categories, changed from the phone with the web's rules
// (apps/web/src/app/actions/template-actions.ts). The web's server actions run
// with the signed-in person's own Supabase session, so the same queries under
// the same row security work from here: each function below copies one action's
// checks, queries and order step by step. Two things only the web does: it
// re-reads an uploaded icon to check its bytes (the phone only ever uploads a
// PNG it made itself), and it reads developer accounts from a server list.
import { isMobileFeatureOn } from "@/lib/releaseChannel";
import { supabase } from "@/lib/supabase";
import { DEFAULT_FILL, pickUniqueRingColor, type LookPatch } from "@/lib/templateAppearance";

export const MAX_TEMPLATE_NAME_LENGTH = 80;
export const MAX_TEMPLATE_DESCRIPTION_LENGTH = 200;
const FREE_TEMPLATE_LIMIT = 1;
const ASSETS_BUCKET = "walkthrough-assets";
export const MAX_ICON_BYTES = 5 * 1024 * 1024;

const TEMPLATE_COLUMNS = "id,owner_id,organization_id,name,description,deleted_at";
const CATEGORY_COLUMNS =
  "id,owner_id,organization_id,template_id,walkthrough_id,client_id,version,name,color,fill_color,text_color,glyph,icon_storage_path,icon_mode,icon_offset_x,icon_offset_y,icon_scale,sort_order,deleted_at";

export const OFFLINE_REASON = "You’re offline. Try again when you’re connected.";

export type Failure = { ok: false; reason: string; /** The request never reached the server. */ offline?: boolean };
export type EditResult = { ok: true; id: string } | Failure;
export type CountResult = { ok: true; count: number } | Failure;

type DbError = { message?: string; code?: string } | null | undefined;

/**
 * A request that never reached the server. supabase-js reports a dropped
 * connection as an error with no Postgres code and a fetch message.
 */
export function isNetworkError(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof TypeError) return true;
  const { message = "", code } = error as { message?: string; code?: string };
  return !code && /network|fetch|timed? ?out|abort|connection/i.test(message);
}

function fail(error: unknown, fallback: string): Failure {
  if (isNetworkError(error)) return { ok: false, reason: OFFLINE_REASON, offline: true };
  const message = (error as { message?: string } | null)?.message;
  return { ok: false, reason: message || fallback };
}

async function guard<T extends { ok: boolean }>(run: () => Promise<T>, fallback: string): Promise<T | Failure> {
  try {
    return await run();
  } catch (error) {
    return fail(error, fallback);
  }
}

export function cleanTemplateName(value: string, label: "Template name" | "Category name"): { ok: true; value: string } | { ok: false; reason: string } {
  const trimmed = value.trim();
  if (!trimmed) return { ok: false, reason: `${label} cannot be blank.` };
  if (trimmed.length > MAX_TEMPLATE_NAME_LENGTH) {
    return { ok: false, reason: `${label} is too long (max ${MAX_TEMPLATE_NAME_LENGTH} chars).` };
  }
  return { ok: true, value: trimmed };
}

/** The live line under a name field while it is too long (the web's words). */
export function nameTooLongHint(value: string, label: "Template name" | "Category name"): string | null {
  const length = value.trim().length;
  return length > MAX_TEMPLATE_NAME_LENGTH ? `${label} is too long (${length}/${MAX_TEMPLATE_NAME_LENGTH} chars).` : null;
}

/** Blank is no description; the web keeps at most 200 characters. */
export function cleanDescription(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed.slice(0, MAX_TEMPLATE_DESCRIPTION_LENGTH) : null;
}

export function normalizeCategoryName(value: string): string {
  return value.trim().toLowerCase();
}

export function duplicateCategory(name: string, existing: readonly string[]): string | null {
  const key = normalizeCategoryName(name);
  return existing.some((other) => normalizeCategoryName(other) === key)
    ? `A category named "${name.trim()}" already exists in this template.`
    : null;
}

/** The account's plan, read as the web reads it (account-plan.ts). */
export function accountPlanFrom(appMetadata: Record<string, unknown> | null | undefined): string {
  const raw = appMetadata?.account_plan ?? appMetadata?.accountPlan;
  return raw === "pro" || raw === "enterprise" || raw === "developer" ? raw : "free";
}

/** Only the Free plan caps Templates; every paid plan has none (account-plan.ts). */
export function templateLimitFor(plan: unknown): number | null {
  return plan === "pro" || plan === "enterprise" || plan === "developer" ? null : FREE_TEMPLATE_LIMIT;
}

/** No "Upgrade": the store apps point at nothing sold outside them (Apple 3.1.1). */
export const TEMPLATE_LIMIT_REASON = `Free accounts are limited to ${FREE_TEMPLATE_LIMIT} template.`;

export function newId(): string {
  const cryptoApi = globalThis.crypto as Crypto | undefined;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function uniqueIds(ids: readonly string[]): string[] {
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
}

type TemplateRecord = {
  id: string;
  owner_id: string;
  organization_id: string | null;
  name: string;
  description: string | null;
};

export type CategoryRecord = {
  id: string;
  owner_id: string;
  organization_id: string | null;
  template_id: string | null;
  walkthrough_id: string | null;
  client_id: string;
  version: number;
  name: string;
  color: string | null;
  fill_color: string | null;
  text_color: string | null;
  glyph: string | null;
  icon_storage_path: string | null;
  icon_mode: "inset" | "fullbleed" | null;
  icon_offset_x: number | null;
  icon_offset_y: number | null;
  icon_scale: number | null;
  sort_order: number;
};

type CategorySnapshot = Pick<
  CategoryRecord,
  "name" | "color" | "fill_color" | "text_color" | "glyph" | "icon_storage_path" | "icon_mode" | "icon_offset_x" | "icon_offset_y" | "icon_scale" | "sort_order"
>;

function snapshotCategory(row: CategoryRecord): CategorySnapshot {
  return {
    name: row.name,
    color: row.color,
    fill_color: row.fill_color,
    text_color: row.text_color,
    glyph: row.glyph,
    icon_storage_path: row.icon_storage_path,
    icon_mode: row.icon_mode,
    icon_offset_x: row.icon_offset_x,
    icon_offset_y: row.icon_offset_y,
    icon_scale: row.icon_scale,
    sort_order: row.sort_order,
  };
}

/** The web's copyNodeTypeInsert: a copied Category keeps its whole look. */
export function copyCategoryInsert(input: {
  source: CategorySnapshot;
  ownerId: string;
  templateId: string;
  organizationId: string | null;
  name?: string;
  iconStoragePath?: string | null;
  sortOrder?: number;
  id?: string;
}) {
  return {
    id: input.id ?? newId(),
    owner_id: input.ownerId,
    organization_id: input.organizationId,
    template_id: input.templateId,
    walkthrough_id: null,
    client_id: newId(),
    version: 1,
    name: input.name ?? input.source.name,
    color: input.source.color,
    fill_color: input.source.fill_color,
    text_color: input.source.text_color,
    glyph: input.source.glyph,
    icon_storage_path: input.iconStoragePath === undefined ? input.source.icon_storage_path : input.iconStoragePath,
    icon_mode: input.source.icon_mode,
    icon_offset_x: input.source.icon_offset_x,
    icon_offset_y: input.source.icon_offset_y,
    icon_scale: input.source.icon_scale,
    sort_order: input.sortOrder ?? input.source.sort_order ?? 0,
    deleted_at: null,
  };
}

async function countOwnTemplates(userId: string): Promise<{ ok: true; count: number } | Failure> {
  const { count, error } = await supabase.from("templates")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", userId)
    .is("deleted_at", null);
  if (error) return fail(error, "Could not check your plan.");
  return { ok: true, count: count ?? 0 };
}

async function assertCanCreateTemplates(userId: string, plan: unknown, additional = 1): Promise<{ ok: true } | Failure> {
  const limit = templateLimitFor(plan);
  if (limit === null || additional <= 0) return { ok: true };
  const counted = await countOwnTemplates(userId);
  if (!counted.ok) return counted;
  return counted.count + additional > limit ? { ok: false, reason: TEMPLATE_LIMIT_REASON } : { ok: true };
}

async function nextSortOrder(userId: string, templateId: string): Promise<{ ok: true; value: number } | Failure> {
  const { data, error } = await supabase.from("node_types")
    .select("sort_order")
    .eq("template_id", templateId)
    .eq("owner_id", userId)
    .is("walkthrough_id", null)
    .is("deleted_at", null)
    .order("sort_order", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return fail(error, "Could not read the category order.");
  return { ok: true, value: ((data as { sort_order: number | null } | null)?.sort_order ?? -1) + 1 };
}

async function ownedTemplate(userId: string, templateId: string): Promise<{ ok: true; template: TemplateRecord } | Failure> {
  const { data, error } = await supabase.from("templates")
    .select(TEMPLATE_COLUMNS)
    .eq("id", templateId)
    .eq("owner_id", userId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return fail(error, "Template not found.");
  if (!data) return { ok: false, reason: "Template not found." };
  return { ok: true, template: data as TemplateRecord };
}

async function ownedCategories(userId: string, ids: string[]): Promise<{ ok: true; rows: CategoryRecord[] } | Failure> {
  const { data, error } = await supabase.from("node_types")
    .select(CATEGORY_COLUMNS)
    .in("id", ids)
    .eq("owner_id", userId)
    .is("walkthrough_id", null)
    .is("deleted_at", null)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) return fail(error, "Category not found.");
  return { ok: true, rows: (data ?? []) as CategoryRecord[] };
}

/** Someone else's icon file is copied into this person's folder (web copyIconForRecipient). */
async function copyIconForRecipient(ownerId: string, categoryId: string, sourcePath: string | null) {
  if (!sourcePath) return null;
  const fileName = sourcePath.split("/").pop() || `${newId()}.bin`;
  const destination = `${ownerId}/templates/node-types/${categoryId}/${fileName}`;
  try {
    const { error } = await supabase.storage.from(ASSETS_BUCKET).copy(sourcePath, destination);
    return error ? null : destination;
  } catch {
    return null;
  }
}

/** KAL-593, behind the suite flag as on the web: tie a Category to "My library". Best effort. */
async function linkCategoryToLibrary(categoryId: string, name: string, userId: string) {
  if (!isMobileFeatureOn("suite")) return;
  try {
    const clean = name.trim();
    if (!clean || clean.length > 120) return;
    const library = supabase.schema("public");
    const found = await library.from("library_entries")
      .select("id")
      .eq("kind", "category")
      .eq("scope", "mine")
      .eq("created_by", userId)
      .eq("name", clean)
      .is("removed_at", null)
      .limit(1)
      .maybeSingle();
    if (found.error) return;
    let entryId = (found.data as { id?: string } | null)?.id ?? null;
    if (!entryId) {
      const made = await library.from("library_entries")
        // The table gives no id of its own: every app makes its entry ids.
        .insert({ id: newId(), kind: "category", scope: "mine", name: clean, created_by: userId })
        .select("id")
        .single();
      if (made.error) return;
      entryId = (made.data as { id?: string } | null)?.id ?? null;
    }
    if (entryId) await supabase.from("node_types").update({ library_entry_id: entryId }).eq("id", categoryId);
  } catch {
    // The Category is saved either way.
  }
}

// ---------------------------------------------------------------- Templates

export async function createTemplate(userId: string, plan: unknown, rawName: string, rawDescription?: string | null): Promise<EditResult> {
  const name = cleanTemplateName(rawName, "Template name");
  if (!name.ok) return name;
  return guard(async (): Promise<EditResult> => {
    const quota = await assertCanCreateTemplates(userId, plan);
    if (!quota.ok) return quota;
    const { data, error } = await supabase.from("templates")
      .insert({ owner_id: userId, name: name.value, description: cleanDescription(rawDescription) })
      .select("id")
      .single();
    if (error || !data) return fail(error, "The template couldn’t be made.");
    return { ok: true, id: (data as { id: string }).id };
  }, "The template couldn’t be made.");
}

/** Rename and/or describe a template (web updateTemplateAction). */
export async function updateTemplate(userId: string, templateId: string, input: { name?: string; description?: string | null }): Promise<EditResult> {
  const patch: Record<string, string | null> = {};
  if (input.name !== undefined) {
    const name = cleanTemplateName(input.name, "Template name");
    if (!name.ok) return name;
    patch.name = name.value;
  }
  if (input.description !== undefined) patch.description = cleanDescription(input.description);
  if (Object.keys(patch).length === 0) return { ok: true, id: templateId };
  return guard(async (): Promise<EditResult> => {
    const { data, error } = await supabase.from("templates")
      .update(patch)
      .eq("id", templateId)
      .eq("owner_id", userId)
      .is("deleted_at", null)
      .select("id");
    if (error) return fail(error, "Could not save this template.");
    if (!data || (data as unknown[]).length === 0) {
      return {
        ok: false,
        reason: input.name !== undefined && input.description === undefined
          ? "Only the template owner can rename this template."
          : "Only the template owner can edit this template.",
      };
    }
    return { ok: true, id: templateId };
  }, "Could not save this template.");
}

export function renameTemplate(userId: string, templateId: string, rawName: string) {
  return updateTemplate(userId, templateId, { name: rawName });
}

/** Delete forever: Categories are let go of, then the template is marked deleted (web deleteTemplatesAction). */
export async function deleteTemplates(userId: string, ids: readonly string[]): Promise<CountResult> {
  const templateIds = uniqueIds(ids);
  if (templateIds.length === 0) return { ok: true, count: 0 };
  return guard(async (): Promise<CountResult> => {
    const { data, error } = await supabase.from("templates")
      .select(TEMPLATE_COLUMNS)
      .in("id", templateIds)
      .eq("owner_id", userId)
      .is("deleted_at", null)
      .order("created_at", { ascending: true });
    if (error) return fail(error, "Could not delete.");
    const ownedIds = ((data ?? []) as TemplateRecord[]).map((row) => row.id);
    if (ownedIds.length === 0) return { ok: true, count: 0 };
    const detached = await supabase.from("node_types")
      .update({ template_id: null })
      .in("template_id", ownedIds)
      .eq("owner_id", userId)
      .is("walkthrough_id", null)
      .is("deleted_at", null);
    if (detached.error) return fail(detached.error, "Could not delete.");
    const removed = await supabase.from("templates")
      .update({ deleted_at: new Date().toISOString() })
      .in("id", ownedIds)
      .eq("owner_id", userId)
      .is("deleted_at", null);
    if (removed.error) return fail(removed.error, "Could not delete.");
    return { ok: true, count: ownedIds.length };
  }, "Could not delete.");
}

/** Copy any readable template into one's own, "<name> copy" (web duplicateTemplatesAction). */
export async function duplicateTemplates(userId: string, plan: unknown, ids: readonly string[]): Promise<CountResult> {
  const templateIds = uniqueIds(ids);
  if (templateIds.length === 0) return { ok: true, count: 0 };
  return guard(async (): Promise<CountResult> => {
    const { data: templates, error } = await supabase.from("templates")
      .select(TEMPLATE_COLUMNS)
      .in("id", templateIds)
      .is("deleted_at", null)
      .order("created_at", { ascending: true });
    if (error) return fail(error, "Could not duplicate.");
    const sources = (templates ?? []) as TemplateRecord[];
    if (sources.length === 0) return { ok: true, count: 0 };
    const quota = await assertCanCreateTemplates(userId, plan, sources.length);
    if (!quota.ok) return quota;
    const { data: categories, error: categoriesError } = await supabase.from("node_types")
      .select(CATEGORY_COLUMNS)
      .in("template_id", sources.map((t) => t.id))
      .is("walkthrough_id", null)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (categoriesError) return fail(categoriesError, "Could not duplicate.");
    const byTemplate = new Map<string, CategoryRecord[]>();
    for (const row of (categories ?? []) as CategoryRecord[]) {
      if (!row.template_id) continue;
      byTemplate.set(row.template_id, [...(byTemplate.get(row.template_id) ?? []), row]);
    }
    // A copy of someone else's template is one's own, kept to oneself; a copy
    // of one's own keeps its Company.
    const copies = sources.map((template) => ({
      id: newId(),
      owner_id: userId,
      organization_id: template.owner_id === userId ? (template.organization_id ?? null) : null,
      name: `${template.name} copy`,
      description: template.description,
      deleted_at: null,
    }));
    const inserted = await supabase.from("templates").insert(copies);
    if (inserted.error) return fail(inserted.error, "Could not duplicate.");
    const rows = [];
    for (const [index, template] of sources.entries()) {
      const copy = copies[index]!;
      for (const category of byTemplate.get(template.id) ?? []) {
        const row = copyCategoryInsert({ source: category, ownerId: userId, templateId: copy.id, organizationId: copy.organization_id });
        if (category.owner_id !== userId && category.icon_storage_path) {
          row.icon_storage_path = (await copyIconForRecipient(userId, row.id, category.icon_storage_path)) ?? category.icon_storage_path;
        }
        rows.push(row);
      }
    }
    if (rows.length > 0) {
      const insertedCategories = await supabase.from("node_types").insert(rows);
      if (insertedCategories.error) return fail(insertedCategories.error, "Could not duplicate.");
    }
    return { ok: true, count: copies.length };
  }, "Could not duplicate.");
}

// --------------------------------------------------------------- Categories

/**
 * Add a Category: an unused ring picked from the presets and a white fill,
 * as the web's tile does (use-template-editor-actions.ts), then the server's
 * checks (createTemplateNodeTypeAction).
 */
export async function addCategory(userId: string, templateId: string, rawName: string, random: () => number = Math.random): Promise<EditResult> {
  const name = cleanTemplateName(rawName, "Category name");
  if (!name.ok) return name;
  return guard(async (): Promise<EditResult> => {
    const template = await ownedTemplate(userId, templateId);
    if (!template.ok) return template;
    const { data: rows, error } = await supabase.from("node_types")
      .select("id,name,color,sort_order")
      .eq("template_id", templateId)
      .eq("owner_id", userId)
      .is("walkthrough_id", null)
      .is("deleted_at", null)
      .order("sort_order", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) return fail(error, "The category couldn’t be added.");
    const existing = (rows ?? []) as Array<{ name: string | null; color: string | null; sort_order: number | null }>;
    const duplicate = duplicateCategory(name.value, existing.flatMap((row) => (row.name ? [row.name] : [])));
    if (duplicate) return { ok: false, reason: duplicate };
    const { data, error: insertError } = await supabase.from("node_types")
      .insert({
        owner_id: userId,
        organization_id: template.template.organization_id ?? null,
        template_id: templateId,
        walkthrough_id: null,
        client_id: newId(),
        name: name.value,
        color: pickUniqueRingColor(existing, random),
        fill_color: DEFAULT_FILL,
        sort_order: (existing[0]?.sort_order ?? -1) + 1,
      })
      .select("id")
      .single();
    if (insertError || !data) return fail(insertError, "The category couldn’t be added.");
    const id = (data as { id: string }).id;
    await linkCategoryToLibrary(id, name.value, userId);
    return { ok: true, id };
  }, "The category couldn’t be added.");
}

export type CategoryPatch = Partial<LookPatch> & { name?: string; icon_storage_path?: string | null };

/** Rename a Category and/or change its look (web updateTemplateNodeTypeAction, for template Categories). */
export async function updateCategory(userId: string, categoryId: string, input: CategoryPatch): Promise<EditResult> {
  const patch: Record<string, string | number | null> = {};
  for (const [key, value] of Object.entries(input)) {
    if (key !== "name" && value !== undefined) patch[key] = value as string | number | null;
  }
  if (input.icon_storage_path) {
    const expected = `${userId}/templates/node-types/${categoryId}/`;
    if (!input.icon_storage_path.startsWith(expected)) return { ok: false, reason: "Icon storage path does not match category." };
  }
  if (input.icon_mode === "fullbleed") {
    patch.color = null;
    patch.fill_color = null;
    patch.text_color = null;
  }
  let name: string | undefined;
  if (input.name !== undefined) {
    const cleaned = cleanTemplateName(input.name, "Category name");
    if (!cleaned.ok) return cleaned;
    name = cleaned.value;
    patch.name = name;
  }
  if (Object.keys(patch).length === 0) return { ok: true, id: categoryId };
  return guard(async (): Promise<EditResult> => {
    const { data: row, error } = await supabase.from("node_types")
      .select("id,owner_id,walkthrough_id,template_id")
      .eq("id", categoryId)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) return fail(error, "Category not found.");
    const category = row as { owner_id: string; walkthrough_id: string | null; template_id: string | null } | null;
    if (!category || category.walkthrough_id || category.owner_id !== userId) return { ok: false, reason: "Category not found." };
    if (name !== undefined && category.template_id) {
      const { data: siblings, error: siblingsError } = await supabase.from("node_types")
        .select("id,name")
        .eq("template_id", category.template_id)
        .eq("owner_id", category.owner_id)
        .is("walkthrough_id", null)
        .is("deleted_at", null);
      if (siblingsError) return fail(siblingsError, "Could not rename this category.");
      const others = ((siblings ?? []) as Array<{ id: string; name: string | null }>)
        .filter((sibling) => sibling.id !== categoryId)
        .flatMap((sibling) => (sibling.name ? [sibling.name] : []));
      const duplicate = duplicateCategory(name, others);
      if (duplicate) return { ok: false, reason: duplicate };
    }
    const { error: updateError } = await supabase.from("node_types")
      .update(patch)
      .eq("id", categoryId)
      .eq("owner_id", userId)
      .is("walkthrough_id", null)
      .is("deleted_at", null);
    if (updateError) return fail(updateError, "Could not edit this category.");
    if (name !== undefined) await linkCategoryToLibrary(categoryId, name, userId);
    return { ok: true, id: categoryId };
  }, "Could not edit this category.");
}

/** Save the order shown (web reorderTemplateNodeTypesAction). */
export async function reorderCategories(userId: string, templateId: string, orderedIds: readonly string[]): Promise<EditResult> {
  const ids = uniqueIds(orderedIds);
  if (ids.length !== orderedIds.filter(Boolean).length) return { ok: false, reason: "Category order contains duplicates." };
  return guard(async (): Promise<EditResult> => {
    const template = await ownedTemplate(userId, templateId);
    if (!template.ok) return template;
    const { data, error } = await supabase.from("node_types")
      .select("id")
      .eq("template_id", templateId)
      .eq("owner_id", userId)
      .is("walkthrough_id", null)
      .is("deleted_at", null);
    if (error) return fail(error, "Could not save the order.");
    const current = new Set(((data ?? []) as Array<{ id: string }>).map((row) => row.id));
    if (current.size !== ids.length || ids.some((id) => !current.has(id))) {
      return { ok: false, reason: "Category order is out of date. Refresh and try again." };
    }
    const updates = await Promise.all(ids.map((id, index) => supabase.from("node_types")
      .update({ sort_order: index })
      .eq("id", id)
      .eq("template_id", templateId)
      .eq("owner_id", userId)
      .is("walkthrough_id", null)
      .is("deleted_at", null)));
    const failed = updates.find((result) => result.error);
    if (failed?.error) return fail(failed.error, "Could not save the order.");
    return { ok: true, id: templateId };
  }, "Could not save the order.");
}

/** Delete forever: the Category leaves its template; walkthroughs that use it keep it (web deleteTemplateNodeTypesAction). */
export async function deleteCategories(userId: string, ids: readonly string[]): Promise<CountResult> {
  const categoryIds = uniqueIds(ids);
  if (categoryIds.length === 0) return { ok: true, count: 0 };
  return guard(async (): Promise<CountResult> => {
    const owned = await ownedCategories(userId, categoryIds);
    if (!owned.ok) return owned;
    const ownedIds = owned.rows.map((row) => row.id);
    if (ownedIds.length === 0) return { ok: true, count: 0 };
    const { error } = await supabase.from("node_types")
      .update({ template_id: null })
      .in("id", ownedIds)
      .eq("owner_id", userId)
      .is("walkthrough_id", null)
      .is("deleted_at", null);
    if (error) return fail(error, "Could not delete.");
    return { ok: true, count: ownedIds.length };
  }, "Could not delete.");
}

/** "<name> copy" at the end of the same template (web duplicateTemplateNodeTypesAction). */
export async function duplicateCategories(userId: string, ids: readonly string[]): Promise<CountResult> {
  const categoryIds = uniqueIds(ids);
  if (categoryIds.length === 0) return { ok: true, count: 0 };
  return guard(async (): Promise<CountResult> => {
    const owned = await ownedCategories(userId, categoryIds);
    if (!owned.ok) return owned;
    const nextByTemplate = new Map<string, number>();
    const copies = [];
    for (const row of owned.rows) {
      if (!row.template_id) continue;
      let sortOrder = nextByTemplate.get(row.template_id);
      if (sortOrder === undefined) {
        const next = await nextSortOrder(userId, row.template_id);
        if (!next.ok) return next;
        sortOrder = next.value;
      }
      copies.push(copyCategoryInsert({
        source: row,
        ownerId: userId,
        templateId: row.template_id,
        organizationId: row.organization_id ?? null,
        name: `${row.name} copy`,
        sortOrder,
      }));
      nextByTemplate.set(row.template_id, sortOrder + 1);
    }
    if (copies.length === 0) return { ok: true, count: 0 };
    const { error } = await supabase.from("node_types").insert(copies);
    if (error) return fail(error, "Could not duplicate.");
    return { ok: true, count: copies.length };
  }, "Could not duplicate.");
}

/** Copy or move Categories to the end of another of one's own templates (web copy/moveTemplateNodeTypesAction). */
export async function sendCategories(userId: string, mode: "copy" | "move", ids: readonly string[], destinationTemplateId: string): Promise<CountResult> {
  const categoryIds = uniqueIds(ids);
  if (!destinationTemplateId) return { ok: false, reason: "Choose a destination template." };
  if (categoryIds.length === 0) return { ok: true, count: 0 };
  const fallback = mode === "copy" ? "Could not copy." : "Could not move.";
  return guard(async (): Promise<CountResult> => {
    const destination = await ownedTemplate(userId, destinationTemplateId);
    if (!destination.ok) return destination;
    const owned = await ownedCategories(userId, categoryIds);
    if (!owned.ok) return owned;
    if (owned.rows.length === 0) return { ok: true, count: 0 };
    const next = await nextSortOrder(userId, destinationTemplateId);
    if (!next.ok) return next;
    const organizationId = destination.template.organization_id ?? null;
    if (mode === "copy") {
      const copies = owned.rows.map((row, index) => copyCategoryInsert({
        source: row, ownerId: userId, templateId: destinationTemplateId, organizationId, sortOrder: next.value + index,
      }));
      const { error } = await supabase.from("node_types").insert(copies);
      if (error) return fail(error, fallback);
      return { ok: true, count: copies.length };
    }
    const updates = await Promise.all(owned.rows.map((row, index) => supabase.from("node_types")
      .update({ template_id: destinationTemplateId, organization_id: organizationId, sort_order: next.value + index })
      .eq("id", row.id)
      .eq("owner_id", userId)
      .is("walkthrough_id", null)
      .is("deleted_at", null)));
    const failed = updates.find((result) => result.error);
    if (failed?.error) return fail(failed.error, fallback);
    return { ok: true, count: owned.rows.length };
  }, fallback);
}

// ------------------------------------------------------------------ Sharing

export function cleanRecipientEmail(value: string): { ok: true; value: string } | { ok: false; reason: string } {
  const email = value.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, reason: "Enter a full email address, like name@example.com." };
  }
  return { ok: true, value: email };
}

function missingShareTable(error: DbError) {
  const message = error?.message ?? "";
  return error?.code === "PGRST205" || (message.includes("template_share_invites") && message.toLowerCase().includes("schema cache"));
}

const SHARE_MIGRATION_REASON = "Template sharing needs the latest database migration.";

/** Share a template or one Category by email: it waits under the person's Shared with me (web shareTemplateLibraryItemAction). */
export async function shareTemplateItem(input: {
  userId: string;
  userEmail: string | null | undefined;
  kind: "template" | "category";
  id: string;
  recipientEmail: string;
}): Promise<EditResult> {
  const recipient = cleanRecipientEmail(input.recipientEmail);
  if (!recipient.ok) return recipient;
  if ((input.userEmail ?? "").trim().toLowerCase() === recipient.value) {
    return { ok: false, reason: "That's your own email. You already have this." };
  }
  return guard(async (): Promise<EditResult> => {
    let payload: Record<string, unknown>;
    let sourceTemplateId: string | null = null;
    let sourceNodeTypeId: string | null = null;
    if (input.kind === "template") {
      const template = await ownedTemplate(input.userId, input.id);
      if (!template.ok) return template;
      const { data, error } = await supabase.from("node_types")
        .select(CATEGORY_COLUMNS)
        .eq("template_id", input.id)
        .eq("owner_id", input.userId)
        .is("walkthrough_id", null)
        .is("deleted_at", null)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) return fail(error, "Could not share.");
      sourceTemplateId = template.template.id;
      payload = {
        kind: "template",
        template: { name: template.template.name, description: template.template.description },
        nodeTypes: ((data ?? []) as CategoryRecord[]).map(snapshotCategory),
      };
    } else {
      const { data, error } = await supabase.from("node_types")
        .select(CATEGORY_COLUMNS)
        .eq("id", input.id)
        .eq("owner_id", input.userId)
        .is("walkthrough_id", null)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) return fail(error, "Category not found.");
      if (!data) return { ok: false, reason: "Category not found." };
      const row = data as CategoryRecord;
      sourceTemplateId = row.template_id;
      sourceNodeTypeId = row.id;
      payload = { kind: "category", nodeType: snapshotCategory(row) };
    }
    // One pending share per item and person, as on the web.
    let pendingQuery = supabase.from("template_share_invites")
      .select("id")
      .eq("sender_id", input.userId)
      .eq("recipient_email", recipient.value)
      .eq("kind", input.kind)
      .eq("status", "pending")
      .limit(1);
    pendingQuery = sourceNodeTypeId
      ? pendingQuery.eq("source_node_type_id", sourceNodeTypeId)
      : pendingQuery.eq("source_template_id", sourceTemplateId ?? "");
    const pending = await pendingQuery;
    if (missingShareTable(pending.error)) return { ok: false, reason: SHARE_MIGRATION_REASON };
    if (pending.error) return fail(pending.error, "Could not share.");
    if ((pending.data ?? []).length > 0) {
      return { ok: false, reason: `${recipient.value} already has this waiting under Shared with me.` };
    }
    const shareId = newId();
    const { error } = await supabase.from("template_share_invites").insert({
      id: shareId,
      sender_id: input.userId,
      sender_email: input.userEmail ?? null,
      recipient_email: recipient.value,
      kind: input.kind,
      source_template_id: sourceTemplateId,
      source_node_type_id: sourceNodeTypeId,
      payload,
      status: "pending",
    });
    if (missingShareTable(error)) return { ok: false, reason: SHARE_MIGRATION_REASON };
    if (error) return fail(error, "Could not share.");
    return { ok: true, id: shareId };
  }, "Could not share.");
}

export type IncomingShare = {
  id: string;
  kind: "template" | "category";
  senderEmail: string | null;
  title: string;
  createdAt: string | null;
};

type ShareRow = {
  id: string;
  sender_email?: string | null;
  kind: "template" | "category";
  payload: { kind: "template"; template: { name: string; description: string | null }; nodeTypes: CategorySnapshot[] }
    | { kind: "category"; nodeType: CategorySnapshot };
  created_at?: string | null;
};

/** What waits under Shared with me (web listTemplateLibrarySharesAction). */
export async function listIncomingShares(userEmail: string | null | undefined): Promise<{ ok: true; shares: IncomingShare[] } | Failure> {
  const recipient = (userEmail ?? "").trim().toLowerCase();
  if (!recipient) return { ok: true, shares: [] };
  return guard(async (): Promise<{ ok: true; shares: IncomingShare[] } | Failure> => {
    const { data, error } = await supabase.from("template_share_invites")
      .select("id,sender_email,kind,payload,created_at")
      .eq("recipient_email", recipient)
      .eq("status", "pending")
      .order("created_at", { ascending: false });
    if (missingShareTable(error)) return { ok: true, shares: [] };
    if (error) return fail(error, "Could not load shares.");
    const shares = ((data ?? []) as ShareRow[])
      .filter((share) => share.payload && share.payload.kind === share.kind)
      .map((share) => ({
        id: share.id,
        kind: share.kind,
        senderEmail: share.sender_email ?? null,
        title: share.payload.kind === "template" ? share.payload.template.name : share.payload.nodeType.name,
        createdAt: share.created_at ?? null,
      }));
    return { ok: true, shares };
  }, "Could not load shares.");
}

type AcceptResult = { ok: true; templateId: string; categoryId: string | null } | Failure;

/** Accept a share: a template becomes one's own; a Category goes into the template picked (web acceptTemplateLibraryShareAction). */
export async function acceptShare(input: {
  userId: string;
  userEmail: string | null | undefined;
  plan: unknown;
  shareId: string;
  destinationTemplateId?: string;
}): Promise<AcceptResult> {
  const shareId = input.shareId.trim();
  const recipient = (input.userEmail ?? "").trim().toLowerCase();
  if (!shareId) return { ok: false, reason: "Missing share." };
  if (!recipient) return { ok: false, reason: "Your account has no email." };
  return guard(async (): Promise<AcceptResult> => {
    const { data, error } = await supabase.from("template_share_invites")
      .select("id,sender_id,recipient_email,kind,payload,status")
      .eq("id", shareId)
      .eq("recipient_email", recipient)
      .eq("status", "pending")
      .maybeSingle();
    if (missingShareTable(error)) return { ok: false, reason: SHARE_MIGRATION_REASON };
    if (error) return fail(error, "Share not found.");
    if (!data) return { ok: false, reason: "Share not found." };
    const share = data as ShareRow;
    const payload = share.payload;
    if (!payload || payload.kind !== share.kind) return { ok: false, reason: "Share payload is invalid." };
    let templateId: string;
    let categoryId: string | null = null;
    if (payload.kind === "template") {
      const quota = await assertCanCreateTemplates(input.userId, input.plan);
      if (!quota.ok) return quota;
      templateId = newId();
      const made = await supabase.from("templates").insert({
        id: templateId,
        owner_id: input.userId,
        organization_id: null,
        name: payload.template.name,
        description: payload.template.description,
        deleted_at: null,
      });
      if (made.error) return fail(made.error, "Could not accept.");
      const rows = [];
      for (const snapshot of payload.nodeTypes) {
        const id = newId();
        const iconStoragePath = await copyIconForRecipient(input.userId, id, snapshot.icon_storage_path);
        rows.push(copyCategoryInsert({
          id, source: snapshot, ownerId: input.userId, templateId, organizationId: null, iconStoragePath,
          sortOrder: snapshot.sort_order ?? rows.length,
        }));
      }
      if (rows.length > 0) {
        const insertedRows = await supabase.from("node_types").insert(rows);
        if (insertedRows.error) return fail(insertedRows.error, "Could not accept.");
      }
    } else {
      if (!input.destinationTemplateId) return { ok: false, reason: "Choose a destination template." };
      const destination = await ownedTemplate(input.userId, input.destinationTemplateId);
      if (!destination.ok) return destination;
      templateId = destination.template.id;
      categoryId = newId();
      const iconStoragePath = await copyIconForRecipient(input.userId, categoryId, payload.nodeType.icon_storage_path);
      const next = await nextSortOrder(input.userId, templateId);
      if (!next.ok) return next;
      const inserted = await supabase.from("node_types").insert(copyCategoryInsert({
        id: categoryId,
        source: payload.nodeType,
        ownerId: input.userId,
        templateId,
        organizationId: destination.template.organization_id ?? null,
        iconStoragePath,
        sortOrder: next.value,
      }));
      if (inserted.error) return fail(inserted.error, "Could not accept.");
    }
    const accepted = await supabase.from("template_share_invites")
      .update({ status: "accepted", accepted_by: input.userId, accepted_at: new Date().toISOString() })
      .eq("id", share.id)
      .eq("recipient_email", recipient)
      .eq("status", "pending");
    if (accepted.error) return fail(accepted.error, "Could not accept.");
    return { ok: true, templateId, categoryId };
  }, "Could not accept.");
}

// -------------------------------------------------------------------- Icons

/** Where a Category's icon is kept: the folder the web's signed upload uses. */
export function categoryIconPath(userId: string, categoryId: string, id = newId()): string {
  return `${userId}/templates/node-types/${categoryId}/${id}.png`;
}

/**
 * Upload a PNG the phone made from a picked image into the Category's own
 * folder (row security only lets one write under one's own id, within the
 * plan's storage), then point the Category at it with its framing reset.
 */
export async function uploadCategoryIcon(userId: string, categoryId: string, bytes: ArrayBuffer): Promise<EditResult> {
  if (bytes.byteLength <= 0) return { ok: false, reason: "Image is empty." };
  if (bytes.byteLength > MAX_ICON_BYTES) return { ok: false, reason: "Image is too large. Use 5 MB or less." };
  return guard(async (): Promise<EditResult> => {
    const path = categoryIconPath(userId, categoryId);
    const { error } = await supabase.storage.from(ASSETS_BUCKET).upload(path, bytes, { contentType: "image/png", upsert: false });
    if (error) return fail(error, "Upload failed.");
    const saved = await updateCategory(userId, categoryId, { icon_storage_path: path, icon_offset_x: 0, icon_offset_y: 0, icon_scale: 1 });
    if (!saved.ok) {
      await supabase.storage.from(ASSETS_BUCKET).remove([path]).catch(() => undefined);
      return saved;
    }
    return { ok: true, id: path };
  }, "Upload failed.");
}

/** Signed addresses for icons, an hour long, keyed by storage path. */
export async function signIconUrls(paths: readonly string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return {};
  try {
    const { data, error } = await supabase.storage.from(ASSETS_BUCKET).createSignedUrls(unique, 3600);
    if (error || !data) return {};
    const out: Record<string, string> = {};
    for (const entry of data) if (entry.path && entry.signedUrl) out[entry.path] = entry.signedUrl;
    return out;
  } catch {
    return {};
  }
}
