// Making a Template and its Categories on the phone, with the web's rules
// (apps/web/src/app/actions/template-actions.ts): names trimmed, 80
// characters at most, no two Categories with the same name in a Template,
// and the Free plan's one-Template limit.
import { supabase } from "@/lib/supabase";

export const MAX_TEMPLATE_NAME_LENGTH = 80;
const FREE_TEMPLATE_LIMIT = 1;

export type EditResult = { ok: true; id: string } | { ok: false; reason: string };

export function cleanTemplateName(value: string, label: "Template name" | "Category name"): { ok: true; value: string } | { ok: false; reason: string } {
  const trimmed = value.trim();
  if (!trimmed) return { ok: false, reason: `${label} cannot be blank.` };
  if (trimmed.length > MAX_TEMPLATE_NAME_LENGTH) {
    return { ok: false, reason: `${label} is too long (max ${MAX_TEMPLATE_NAME_LENGTH} chars).` };
  }
  return { ok: true, value: trimmed };
}

export function duplicateCategory(name: string, existing: readonly string[]): string | null {
  const key = name.trim().toLowerCase();
  return existing.some((other) => other.trim().toLowerCase() === key)
    ? `A category named "${name.trim()}" already exists in this template.`
    : null;
}

/** Only the Free plan caps Templates; every paid plan has none (account-plan.ts). */
export function templateLimitFor(plan: unknown): number | null {
  return plan === undefined || plan === null || plan === "free" ? FREE_TEMPLATE_LIMIT : null;
}

export function newId(): string {
  const cryptoApi = globalThis.crypto as Crypto | undefined;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export async function createTemplate(userId: string, plan: unknown, rawName: string): Promise<EditResult> {
  const name = cleanTemplateName(rawName, "Template name");
  if (!name.ok) return name;
  const limit = templateLimitFor(plan);
  if (limit !== null) {
    const { count, error } = await supabase.from("templates")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", userId)
      .is("deleted_at", null);
    if (error) return { ok: false, reason: "The template couldn't be made. Check your connection and try again." };
    if ((count ?? 0) >= limit) {
      return { ok: false, reason: `Free accounts are limited to ${limit} template. Upgrade to Pro for unlimited templates.` };
    }
  }
  const { data, error } = await supabase.from("templates")
    .insert({ owner_id: userId, name: name.value, description: null })
    .select("id")
    .single();
  if (error || !data) return { ok: false, reason: "The template couldn't be made. Check your connection and try again." };
  return { ok: true, id: data.id as string };
}

export async function addCategory(userId: string, templateId: string, rawName: string): Promise<EditResult> {
  const name = cleanTemplateName(rawName, "Category name");
  if (!name.ok) return name;
  const { data: template, error: templateError } = await supabase.from("templates")
    .select("id,organization_id")
    .eq("id", templateId)
    .eq("owner_id", userId)
    .is("deleted_at", null)
    .maybeSingle();
  if (templateError) return { ok: false, reason: "The category couldn't be added. Check your connection and try again." };
  if (!template) return { ok: false, reason: "Only the template's owner can add categories." };
  const { data: rows, error: rowsError } = await supabase.from("node_types")
    .select("name,sort_order")
    .eq("template_id", templateId)
    .is("walkthrough_id", null)
    .is("deleted_at", null)
    .order("sort_order", { ascending: false });
  if (rowsError) return { ok: false, reason: "The category couldn't be added. Check your connection and try again." };
  const existing = (rows ?? []) as Array<{ name: string | null; sort_order: number | null }>;
  const duplicate = duplicateCategory(name.value, existing.flatMap((row) => (row.name ? [row.name] : [])));
  if (duplicate) return { ok: false, reason: duplicate };
  const { data, error } = await supabase.from("node_types")
    .insert({
      owner_id: userId,
      organization_id: (template as { organization_id?: string | null }).organization_id ?? null,
      template_id: templateId,
      walkthrough_id: null,
      client_id: newId(),
      name: name.value,
      color: null,
      fill_color: "#ffffff",
      sort_order: (existing[0]?.sort_order ?? -1) + 1,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, reason: "The category couldn't be added. Check your connection and try again." };
  return { ok: true, id: data.id as string };
}

/** Keep descriptions, memberships and categories unchanged on rename. */
export async function renameTemplate(userId: string, templateId: string, rawName: string): Promise<EditResult> {
  const name = cleanTemplateName(rawName, "Template name");
  if (!name.ok) return name;
  const { data, error } = await supabase.from("templates")
    .update({ name: name.value })
    .eq("id", templateId)
    .eq("owner_id", userId)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, reason: "Could not rename this template. Check your connection and try again." };
  return data ? { ok: true, id: data.id } : { ok: false, reason: "Only the owner can rename an active template." };
}

export async function editCategoryAppearance(
  userId: string, templateId: string, categoryId: string, rawColor: string, glyph?: string,
): Promise<EditResult> {
  const color = rawColor.trim().toLowerCase() || null;
  if (color && !/^#[0-9a-f]{6}$/.test(color)) return { ok: false, reason: "Use a hex color like #2563eb." };
  const symbol = glyph?.trim();
  if (symbol && (symbol.length > 2 || /[\uD800-\uDFFF]/u.test(symbol))) {
    return { ok: false, reason: "Use one symbol or up to two letters." };
  }
  const { data, error } = await supabase.from("node_types")
    .update({ color, ...(glyph === undefined ? {} : { glyph: symbol || null }) })
    .eq("id", categoryId)
    .eq("template_id", templateId)
    .eq("owner_id", userId)
    .is("walkthrough_id", null)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, reason: "Could not edit this category. Check your connection and try again." };
  return data ? { ok: true, id: data.id } : { ok: false, reason: "Only the owner can edit an active template category." };
}
