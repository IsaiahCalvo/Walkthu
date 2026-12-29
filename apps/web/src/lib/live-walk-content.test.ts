import { describe, expect, it } from "vitest";
import type { MediaRecord, NoteRecord, WalkthroughDetails } from "@/lib/walkthroughs";
import { withLiveContent } from "./live-walk-content";

const note = (id: string, node_id: string | null, text: string, version = 1): NoteRecord => ({
  id, node_id, floor_id: null, walkthrough_id: "w", input_kind: "typed", text, version,
  updated_at: `2026-12-29T00:00:0${version}Z`,
});
const photo = (id: string, node_id: string | null, captured_at_ms: number): MediaRecord => ({
  id, kind: "photo", node_id, captured_at_ms, storage_path: `p/${id}`, signedUrl: `u/${id}`,
});
const walk = (notes: NoteRecord[], mediaAssets: MediaRecord[]) =>
  ({ id: "w", notes, mediaAssets, nodeContentAudit: {} }) as unknown as WalkthroughDetails;

describe("notes and photos another person saves on an open walk (KAL-1046)", () => {
  it("shows a changed note with its version, and a new one", () => {
    const next = withLiveContent(walk([note("a", "n1", "old")], []), {
      notes: [{ ...note("a", "n1", "new", 2), deleted: false }, { ...note("b", null, "whole walk"), deleted: false }],
    });
    expect(next.nodeNotes.n1).toMatchObject({ text: "new", version: 2 });
    expect(next.walkthroughNotes?.text).toBe("whole walk");
    expect(next.nodeContentAudit?.n1?.hasNotes).toBe(true);
  });

  it("adds a photo in its place by time and takes a removed one away", () => {
    const start = walk([], [photo("a", "n1", 1), photo("c", "n1", 3)]);
    const more = withLiveContent(start, { media: [{ ...photo("b", "n1", 2), deleted: false }] });
    expect(more.nodeMedia.n1.map(({ id }) => id)).toEqual(["a", "b", "c"]);
    expect(more.nodeContentAudit?.n1?.mediaCount).toBe(3);
    const less = withLiveContent(more, { media: [{ ...photo("a", "n1", 1), deleted: true }] });
    expect(less.nodeMedia.n1.map(({ id }) => id)).toEqual(["b", "c"]);
  });

  it("keeps the address a photo already has when the new row brings none", () => {
    const { signedUrl: _, ...row } = photo("a", "n1", 1);
    const next = withLiveContent(walk([], [photo("a", "n1", 1)]), { media: [{ ...row, deleted: false }] });
    expect(next.nodeMedia.n1[0].signedUrl).toBe("u/a");
  });
});
