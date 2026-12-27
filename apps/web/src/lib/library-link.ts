// KAL-593: tie a Walkthru Category to the suite's shared library
// (public.library_entries in Survey's database), so the hand-off matches
// Categories by library id first, never by a guess. The rule is plain: the
// person's own "My library" entry with the exact same name, made if missing.
// Best effort: a Category still saves if the link fails (for example while the
// library_entry_id column is not live yet).
import { isWebFeatureOn } from "@/lib/release-channel";

type Query = {
  select: (columns: string) => Query;
  insert: (row: Record<string, unknown>) => Query;
  update: (row: Record<string, unknown>) => Query;
  eq: (column: string, value: unknown) => Query;
  is: (column: string, value: null) => Query;
  limit: (n: number) => Query;
  maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }>;
  single: () => PromiseLike<{ data: unknown; error: unknown }>;
  then: PromiseLike<{ error: unknown }>["then"];
};
type BulkQuery = PromiseLike<{ data: unknown; error: unknown }> & {
  eq: (column: string, value: unknown) => BulkQuery;
  is: (column: string, value: null) => BulkQuery;
};
type BulkClient = {
  schema: (name: string) => {
    from: (table: string) => {
      select: (columns: string) => BulkQuery;
      insert: (rows: Record<string, unknown>[]) => PromiseLike<{ error: unknown }>;
    };
  };
};
type LinkClient = {
  from: (table: string) => Query;
  schema: (name: string) => { from: (table: string) => Query };
};

export async function findOrMakeLibraryCategory(
  supabase: LinkClient,
  { name, userId }: { name: string; userId: string },
): Promise<string | null> {
  const clean = name.trim();
  if (!clean || clean.length > 120) return null;
  const library = supabase.schema("public");
  const found = await library
    .from("library_entries")
    .select("id")
    .eq("kind", "category")
    .eq("scope", "mine")
    .eq("created_by", userId)
    .eq("name", clean)
    .is("removed_at", null)
    .limit(1)
    .maybeSingle();
  if (found.error) return null;
  const foundId = (found.data as { id?: string } | null)?.id;
  if (foundId) return foundId;
  const made = await library
    .from("library_entries")
    // The table gives no id of its own: every app makes its entry ids.
    .insert({ id: crypto.randomUUID(), kind: "category", scope: "mine", name: clean, created_by: userId })
    .select("id")
    .single();
  if (made.error) return null;
  return (made.data as { id?: string } | null)?.id ?? null;
}

export async function linkCategoryToLibrary(
  supabase: LinkClient,
  { nodeTypeId, name, userId }: { nodeTypeId: string; name: string; userId: string },
): Promise<string | null> {
  try {
    const entryId = await findOrMakeLibraryCategory(supabase, { name, userId });
    if (!entryId) return null;
    const { error } = await supabase
      .from("node_types")
      .update({ library_entry_id: entryId })
      .eq("id", nodeTypeId);
    return error ? null : entryId;
  } catch {
    return null;
  }
}

/**
 * Copied Categories, each tied to the person's own library entry of the same
 * name (made if missing), in two calls however many there are. The rows come
 * back as they were if the library can't be reached.
 */
export async function withLibraryLinks<Row extends { name: string }>(
  db: unknown,
  rows: readonly Row[],
  userId: string,
): Promise<Array<Row & { library_entry_id?: string }>> {
  const plain = [...rows];
  const names = [...new Set(rows.map((row) => row.name.trim()))].filter((name) => name && name.length <= 120);
  if (!names.length || !isWebFeatureOn("suite")) return plain;
  try {
    const table = () => (db as BulkClient).schema("public").from("library_entries");
    const found = await table()
      .select("id,name")
      .eq("kind", "category")
      .eq("scope", "mine")
      .eq("created_by", userId)
      .is("removed_at", null);
    if (found.error) return plain;
    const idByName = new Map(((found.data ?? []) as Array<{ id: string; name: string }>).map((entry) => [entry.name, entry.id]));
    const missing = names.filter((name) => !idByName.has(name)).map((name) => ({
      id: crypto.randomUUID(), kind: "category", scope: "mine", name, created_by: userId,
    }));
    if (missing.length && !(await table().insert(missing)).error) {
      for (const entry of missing) idByName.set(entry.name, entry.id);
    }
    return rows.map((row) => {
      const id = idByName.get(row.name.trim());
      return id ? { ...row, library_entry_id: id } : row;
    });
  } catch {
    return plain;
  }
}
