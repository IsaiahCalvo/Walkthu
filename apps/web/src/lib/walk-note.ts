import { noteToPlainText } from "@/lib/node-list-export";

type QueryResult = PromiseLike<{ data: unknown; error: unknown }>;
type NoteQuery = {
  select(columns: string): NoteQuery;
  eq(column: string, value: string): NoteQuery;
  is(column: string, value: null): NoteQuery;
  order(column: string, options: { ascending: boolean }): NoteQuery;
  limit(count: number): NoteQuery & QueryResult;
};
export type WalkNoteClient = { from(table: "notes"): NoteQuery };

/**
 * The walk's own note (the Notes panel: no node, no floor) as plain words, for
 * the PDF export (KAL-960). A note that can't be read is left out: the plan
 * still exports.
 */
export async function loadWalkNote(client: WalkNoteClient, walkthroughId: string): Promise<string> {
  try {
    const { data, error } = await client.from("notes").select("text")
      .eq("walkthrough_id", walkthroughId).is("deleted_at", null).is("node_id", null).is("floor_id", null)
      .order("updated_at", { ascending: false }).limit(1);
    if (error) return "";
    return noteToPlainText((data as { text: string }[] | null)?.[0]);
  } catch {
    return "";
  }
}
