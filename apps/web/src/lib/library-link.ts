// KAL-593: tie a Walkthru Category to the suite's shared library
// (public.library_entries in Survey's database), so the hand-off matches
// Categories by library id first, never by a guess. The rule is plain: the
// person's own "My library" entry with the exact same name, made if missing.
// Best effort: a Category still saves if the link fails (for example while the
// library_entry_id column is not live yet).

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
    .insert({ kind: "category", scope: "mine", name: clean, created_by: userId })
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
