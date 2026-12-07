import type { TranscriptionJobSupabase } from "@/lib/transcription-job-worker";

type WalkNodeLabelsSupabase = {
  from: (table: string) => {
    select: (columns: string) => WalkNodeLabelQuery;
  };
};
type WalkNodeLabelQuery = PromiseLike<{ error: unknown; data: unknown }> & {
  eq: (column: string, value: unknown) => WalkNodeLabelQuery;
  is: (column: string, value: unknown) => WalkNodeLabelQuery;
  in: (column: string, values: string[]) => WalkNodeLabelQuery;
};

const MAX_HINTS = 60;

/**
 * Words this walk is likely to hold: its Categories, then its Node titles.
 * They go to the transcription engine so it spells them the walk's way
 * ("PTZ", "IDF-2") instead of guessing. Any read error gives no hints; the
 * transcript still runs.
 */
export async function loadWalkWordHints(
  supabase: TranscriptionJobSupabase,
  walkthroughId: string,
): Promise<string[]> {
  const labels = await loadWalkNodeLabels(supabase, walkthroughId);
  return walkWordHints(labels);
}

export async function loadWalkNodeLabels(
  supabase: WalkNodeLabelsSupabase,
  walkthroughId: string,
): Promise<{ categories: string[]; titles: string[] }> {
  try {
    const nodes = await supabase
      .from("nodes")
      .select("title,node_type_id")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null);
    if (nodes.error || !Array.isArray(nodes.data)) return { categories: [], titles: [] };
    const rows = nodes.data as Array<{ title?: unknown; node_type_id?: unknown }>;

    const typeIds = [
      ...new Set(
        rows
          .map((row) => row.node_type_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    ];
    let categories: string[] = [];
    if (typeIds.length > 0) {
      const types = await supabase.from("node_types").select("name").in("id", typeIds);
      if (!types.error && Array.isArray(types.data)) {
        categories = (types.data as Array<{ name?: unknown }>)
          .map((row) => row.name)
          .filter((name): name is string => typeof name === "string");
      }
    }

    const titles = rows
      .map((row) => row.title)
      .filter((title): title is string => typeof title === "string");
    return { categories, titles };
  } catch {
    return { categories: [], titles: [] };
  }
}

/** Categories first (fewer, and they repeat), then Node titles; no plain numbers, no repeats. */
export function walkWordHints(input: { categories: string[]; titles: string[] }): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...input.categories, ...input.titles]) {
    const word = raw.replace(/\s+/g, " ").trim();
    const key = word.toLowerCase();
    if (!word || !/[a-z]/i.test(word) || seen.has(key)) continue;
    seen.add(key);
    out.push(word);
    if (out.length >= MAX_HINTS) break;
  }
  return out;
}
