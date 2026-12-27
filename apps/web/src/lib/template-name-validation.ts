export const MAX_TEMPLATE_NAME_LENGTH = 80;

export function validateTemplateOrCategoryName(
  value: string,
  label: "Template name" | "Category name",
): { ok: true; value: string } | { ok: false; reason: string } {
  const trimmed = value.trim();
  if (!trimmed) return { ok: false, reason: `${label} cannot be blank.` };
  if (trimmed.length > MAX_TEMPLATE_NAME_LENGTH) {
    return {
      ok: false,
      reason: `${label} is too long (max ${MAX_TEMPLATE_NAME_LENGTH} chars).`,
    };
  }
  return { ok: true, value: trimmed };
}

export function normalizeCategoryName(value: string): string {
  return value.trim().toLowerCase();
}

export function duplicateCategoryNameReason(name: string): string {
  return `A category named "${name.trim()}" already exists in this template.`;
}

export function duplicateWalkCategoryReason(name: string): string {
  return `This walkthrough already has a Category named "${name.trim()}".`;
}

export const CATEGORY_MOVE_NAME_TAKEN = "That template already has a Category with this name.";

/** A copy's name: its own if free, else "Camera copy", "Camera copy 2", as Survey numbers them. `taken` learns it. */
export function freeCategoryName(name: string, taken: Set<string>): string {
  const base = name.trim();
  let free = base;
  for (let n = 1; taken.has(normalizeCategoryName(free)); n += 1) free = n === 1 ? `${base} copy` : `${base} copy ${n}`;
  taken.add(normalizeCategoryName(free));
  return free;
}
