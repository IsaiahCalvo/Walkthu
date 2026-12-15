import { beforeEach, expect, it, vi } from "vitest";
import { loadComments, pageEdits, postComment, saveShape, type Proposal } from "./pdfDocument";

const f = vi.hoisted(() => ({
  user: vi.fn(), rpc: vi.fn(), replay: vi.fn(), from: vi.fn(), filters: vi.fn(), reads: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({
  supabase: { auth: { getSession: f.user } },
  createMobileSupabaseReplayClient: f.replay,
}));
const scope = { userId: "me", walkthroughId: "walk", floorId: "west", assetId: "file", sourceAssetId: "file" };
const page = { floorId: "west", pageIndex: 1, assetId: "file", sourceAssetId: "file" };
const target = { ...scope, pageIndex: 1, imported: { assetId: "file", sourceAssetId: "file", sourceId: "4R", subtype: "Square" as const } };
const item: Proposal = { sourceId: "4R", box: { leftPct: .1, topPct: .1, widthPct: .2, heightPct: .2 },
  hidden: true, expectedRevision: 2, rotationDeg: 0 };
beforeEach(() => {
  vi.resetAllMocks();
  f.user.mockResolvedValue({ data: { session: { user: { id: "me" }, access_token: "fixture" } } });
  f.replay.mockReturnValue({ from: f.from, rpc: f.rpc });
  const query = { select: () => query, order: () => query, eq: filter, contains: filter, in: filter,
    then: (resolve: (value: unknown) => void) => resolve(f.reads()) };
  function filter(...args: unknown[]): typeof query { f.filters(...args); return query; }
  f.from.mockReturnValue(query);
});

it("saves only the requested shape and confirms the page, version and visibility", async () => {
  const row = { source_id: "4R", revision: 3, hidden: true };
  const response = (scope: object, result: object) => ({ data: { imported: [{ scope, rows: [result] }] } });
  f.rpc.mockResolvedValueOnce(response(page, row))
    .mockResolvedValueOnce(response({ ...page, pageIndex: 0 }, row))
    .mockResolvedValueOnce(response(page, { ...row, hidden: false }))
    .mockResolvedValueOnce(response(page, { ...row, revision: 4 }))
    .mockResolvedValueOnce({ error: { code: "40001" } });
  expect(await saveShape(scope, 1, item)).toBe(3);
  expect(f.rpc).toHaveBeenCalledWith("commit_selected_annotation_edits", expect.objectContaining({
    p_walkthrough_id: "walk", p_native_operations: [],
    p_imported_groups: [{ ...page, edits: [{ ...item.box, sourceId: "4R", expectedRevision: 2,
      rotationDeg: 0, hidden: true, style: {}, copySourceId: null }] }],
  }));
  for (let i = 0; i < 3; i++) await expect(saveShape(scope, 1, item)).rejects.toThrow(/confirm/);
  await expect(saveShape(scope, 1, item)).rejects.toThrow(/changed/);
});

it("refuses stale accounts, old files and truncated edit lists", async () => {
  await expect(saveShape(scope, 1, { ...item, copyOrigin: { ...scope, assetId: "old", sourcePageIndex: 0 } })).rejects.toThrow(/changed/);
  f.reads.mockReturnValue({ data: [], count: 2 });
  await expect(pageEdits(scope, 1)).rejects.toThrow(/all PDF edits/);
  f.user.mockResolvedValue({ data: { session: { user: { id: "other" }, access_token: "next" } } });
  await expect(postComment(target, "draft", "uuid", null)).rejects.toThrow(/original account/);
  await expect(saveShape(scope, 1, item)).rejects.toThrow(/original account/);
  expect(f.rpc).not.toHaveBeenCalled();
});

it("reopens a shape thread and its replies even though replies lack imported_mark", async () => {
  const root = { id: "root", body: "Entry" }, reply = { id: "reply", thread_id: root.id, body: "Yes" };
  f.reads.mockReturnValueOnce({ data: [root], count: 1 }).mockReturnValueOnce({ data: [reply], count: 1 });
  expect(await loadComments(target)).toEqual([root, reply]);
  expect(f.filters).toHaveBeenCalledWith("imported_mark", target.imported);
  expect(f.filters).toHaveBeenCalledWith("thread_id", ["root"]);
  f.rpc.mockResolvedValue({ data: root });
  await postComment(target, "Entry", "root", null);
  await postComment(target, "Yes", "reply", "root");
  expect(f.rpc).toHaveBeenCalledWith("add_imported_shape_comment", expect.objectContaining({ p_imported_mark: target.imported, p_id: "root" }));
  expect(f.rpc).toHaveBeenCalledWith("add_annotation_comment", expect.objectContaining({ p_thread_id: "root", p_annotation_id: null }));
});

it("anchors a native comment to one mark and reloads that mark only", async () => {
  const native = { ...scope, pageIndex: 1, annotationId: "saved" };
  f.rpc.mockResolvedValue({ data: { id: "one" } });
  await postComment(native, "Review", "one", null);
  expect(f.rpc).toHaveBeenCalledWith("add_annotation_comment", expect.objectContaining({ p_annotation_id: "saved", p_page_index: 1, p_thread_id: null }));
  f.reads.mockReturnValueOnce({ data: [{ id: "one" }], count: 1 });
  expect(await loadComments(native)).toEqual([{ id: "one" }]);
  expect(f.filters).toHaveBeenCalledWith("annotation_id", "saved");
  expect(f.replay).toHaveBeenCalledWith("fixture");
});
