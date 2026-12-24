/**
 * The Types under a template's Category (Camera: PTZ, Fisheye), as Survey's
 * Categories carry them. They sit on the Category's own row, in order.
 */
export type CategoryType = { id: string; name: string };

export const MAX_CATEGORY_TYPE_NAME = 120;
export const MAX_CATEGORY_TYPES = 100;

/** What the database says while node_types.category_types isn't there yet. */
export function isMissingTypesColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  return Boolean(error && ["42703", "PGRST204"].includes(error.code ?? "") && error.message?.includes("category_types"));
}

export function categoryTypesOf(value: unknown): CategoryType[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    const { id, name } = (row ?? {}) as Partial<CategoryType>;
    return typeof id === "string" && id && typeof name === "string" && name.trim() ? [{ id, name }] : [];
  });
}

export const cleanTypeName = (name: string) => name.replace(/\s+/g, " ").trim();

/** Why a Type's name can't be used on this Category, or null. */
export function categoryTypeProblem(types: readonly CategoryType[], name: string, ownId?: string): string | null {
  const want = cleanTypeName(name);
  if (!want) return "Type a name first.";
  if (want.length > MAX_CATEGORY_TYPE_NAME) return `Use ${MAX_CATEGORY_TYPE_NAME} letters or fewer.`;
  const taken = types.some((type) => type.id !== ownId && type.name.toLocaleLowerCase() === want.toLocaleLowerCase());
  return taken ? `"${want}" is already a Type of this Category.` : null;
}

/** The whole list as it may be saved, or why it can't be. */
export function checkCategoryTypes(value: unknown): { ok: true; types: CategoryType[] } | { ok: false; reason: string } {
  const types = categoryTypesOf(value).map(({ id, name }) => ({ id: id.slice(0, 64), name: cleanTypeName(name) }));
  if (types.length > MAX_CATEGORY_TYPES) return { ok: false, reason: `A Category holds up to ${MAX_CATEGORY_TYPES} Types.` };
  for (const [at, type] of types.entries()) {
    const reason = categoryTypeProblem(types.slice(0, at), type.name);
    if (reason) return { ok: false, reason };
  }
  return { ok: true, types };
}

type TypesClient = {
  from: (table: "node_types") => {
    select: (columns: string) => { in: (column: string, values: string[]) => PromiseLike<{ data: unknown; error: unknown }> };
    update: (row: { category_types: CategoryType[] }) => { eq: (column: string, value: string) => PromiseLike<{ error: unknown }> };
  };
};

/** The Types of these Categories, by Category. None while they can't be read. */
export async function readCategoryTypes(db: unknown, ids: string[]): Promise<Map<string, CategoryType[]>> {
  const found = new Map<string, CategoryType[]>();
  if (ids.length === 0) return found;
  const { data, error } = await (db as TypesClient).from("node_types").select("id,category_types").in("id", ids);
  if (error) return found;
  for (const row of (data as Array<{ id: string; category_types?: unknown }> | null) ?? []) {
    const types = categoryTypesOf(row.category_types);
    if (types.length) found.set(row.id, types);
  }
  return found;
}

/** Gives copied Categories the Types of the ones they came from. */
export async function copyCategoryTypes(db: unknown, copies: ReadonlyArray<{ from: string; to: string }>): Promise<void> {
  const types = await readCategoryTypes(db, copies.map(({ from }) => from));
  await writeCategoryTypes(db, copies.map(({ from, to }) => ({ id: to, types: types.get(from) })));
}

export async function writeCategoryTypes(db: unknown, rows: ReadonlyArray<{ id: string; types: CategoryType[] | undefined }>): Promise<void> {
  await Promise.all(rows.map(({ id, types }) =>
    types?.length ? (db as TypesClient).from("node_types").update({ category_types: types }).eq("id", id) : null));
}
