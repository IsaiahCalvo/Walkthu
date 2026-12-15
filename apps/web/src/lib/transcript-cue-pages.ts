type CueResult<T> = { data: T[] | null; error: unknown };

// Supabase caps each response at 1,000 rows, even for a larger limit.
// Callers sort by cue index and id so equal start times cannot skip a row.
const PAGE_SIZE = 1_000;

export async function readCuePages<T>(
  fetchPage: (start: number, end: number) => PromiseLike<CueResult<T>>,
  maxRows = Infinity,
): Promise<CueResult<T>> {
  const rows: T[] = [];
  for (;;) {
    const start = rows.length;
    const { data, error } = await fetchPage(start, start + PAGE_SIZE - 1);
    if (error || !Array.isArray(data)) return { data: null, error: error ?? new Error("Missing transcript cues") };
    if (start + data.length > maxRows) return { data: null, error: new Error("Transcript exceeds the cue limit") };
    rows.push(...data);
    if (data.length < PAGE_SIZE) return { data: rows, error: null };
  }
}
