import { describe, expect, it } from "vitest";
import {
  commentPieces,
  groupThreads,
  insertMention,
  mapCommentRow,
  matchPeople,
  mentionQueryAt,
  mentionsInText,
  mergeComment,
  personLabel,
  readImportedCommentMark,
  splitResolvedThreads,
  type AnnotationComment,
} from "./annotation-comments";

const comment = (id: string, createdAt: string, extra: Partial<AnnotationComment> = {}): AnnotationComment => ({
  id,
  walkthroughId: "w",
  threadId: null,
  annotationId: null,
  floorId: "f",
  pageIndex: 0,
  authorId: "a",
  body: id,
  mentions: [],
  createdAt,
  editedAt: null,
  deletedAt: null,
  resolvedAt: null,
  resolvedBy: null,
  ...extra,
});

describe("annotation comments", () => {
  it("takes a comment on a PDF's own pen marks and lines, and on no other kind", () => {
    const mark = (subtype: string) => ({ assetId: "a", sourceAssetId: "s", sourceId: "8R", subtype });
    for (const subtype of ["Square", "Ink", "Line", "PolyLine", "Highlight"]) {
      expect(readImportedCommentMark(mark(subtype))).toEqual(mark(subtype));
    }
    for (const subtype of ["Widget", "ink", "toString"]) expect(readImportedCommentMark(mark(subtype))).toBeNull();
  });

  it("maps database rows", () => {
    expect(
      mapCommentRow({ id: "1", walkthrough_id: "w", floor_id: "f", page_index: 2, body: "Hi", mentions: ["p"], created_at: "t", thread_id: null }),
    ).toMatchObject({ id: "1", pageIndex: 2, body: "Hi", mentions: ["p"], threadId: null, deletedAt: null });
  });

  it("groups replies under threads, newest activity first", () => {
    const list = [
      comment("a", "2026-01-01"),
      comment("b", "2026-01-02"),
      comment("a1", "2026-01-03", { threadId: "a" }),
      comment("gone", "2026-01-04", { deletedAt: "x" }),
    ];
    const threads = groupThreads(list);
    expect(threads.map((t) => t.id)).toEqual(["a", "b"]);
    expect(threads[0]!.replies.map((r) => r.id)).toEqual(["a1"]);
    const split = splitResolvedThreads(groupThreads([...list, comment("c", "2026-01-05", { resolvedAt: "x" })]));
    expect(split.resolved.map((t) => t.id)).toEqual(["c"]);
  });

  it("merges a changed comment in place and a new one in order", () => {
    const list = [comment("a", "2026-01-01"), comment("c", "2026-01-03")];
    expect(mergeComment(list, comment("b", "2026-01-02")).map((c) => c.id)).toEqual(["a", "b", "c"]);
    expect(mergeComment(list, { ...list[0]!, body: "new" })[0]!.body).toBe("new");
  });

  it("finds, inserts and shows @mentions", () => {
    const olive = { id: "o", name: "Olive", email: "olive@example.com" };
    const sam = { id: "s", name: null, email: "sam@example.com" };
    expect(personLabel(sam)).toBe("sam");
    expect(personLabel(null)).toBe("Former member");
    const at = mentionQueryAt("Hi @ol", 6)!;
    expect(at).toEqual({ start: 3, query: "ol" });
    expect(matchPeople([olive, sam], "ol").map((p) => p.id)).toEqual(["o"]);
    // A guest has no email to be told at.
    expect(matchPeople([olive, { id: "g", name: "Olga Guest", email: null }], "ol")).toEqual([olive]);
    const next = insertMention("Hi @ol", at, olive);
    expect(next.text).toBe("Hi @Olive ");
    expect(mentionsInText(next.text, [olive, sam])).toEqual(["o"]);
    expect(commentPieces("Hi @Olive see", ["o"], new Map([["o", olive]]))).toEqual([
      { text: "Hi " },
      { text: "@Olive", mention: true },
      { text: " see" },
    ]);
  });
});
