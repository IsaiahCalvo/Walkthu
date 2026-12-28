// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const rows: Record<string, unknown>[] = [];
const notify = vi.fn(async () => ({ sent: 0 }));
vi.mock("@/app/actions/annotation-comment-actions", () => ({ notifyCommentMentionsAction: (...args: unknown[]) => notify(...(args as [])) }));
vi.mock("@/lib/env", () => ({ getPublicSupabaseEnv: () => ({ url: "u", publishableKey: "k", dbSchema: "walkthru" }) }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => {
    const query: Record<string, unknown> = {};
    for (const name of ["select", "eq", "order"]) query[name] = () => query;
    query.range = async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null });
    return {
      auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
      from: () => query,
      rpc: (fn: string, args: Record<string, unknown>) => rpc(fn, args),
      channel: () => ({ on() { return this; }, subscribe() { return this; } }),
      removeChannel: async () => undefined,
    };
  },
}));

import {
  getCommentsSnapshot as getCommentsForTest,
  nameAuthors,
  postComment,
  resetCommentsStore,
  startComments,
} from "./comments-store";

const W = "00000000-0000-4000-8000-000000000001";
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const input = { walkthroughId: W, floorId: "f", pageIndex: 0, body: "Hi", annotationId: null, threadId: null, mentions: [] };

beforeEach(() => {
  window.localStorage.clear();
  resetCommentsStore();
  rows.length = 0;
  rpc.mockImplementation(async (fn: string, args: Record<string, unknown>) => {
    if (fn === "annotation_comment_people") return { data: [{ user_id: "me", name: "Me", email: null }], error: null };
    if (fn === "add_annotation_comment") {
      return {
        data: { id: args.p_id, walkthrough_id: W, floor_id: "f", page_index: 0, body: args.p_body, author_id: "me", created_at: "2026-11-16T00:00:00Z" },
        error: null,
      };
    }
    return { data: null, error: null };
  });
});

afterEach(() => vi.clearAllMocks());

describe("comments store", () => {
  it("posts a comment and shows it at once", async () => {
    startComments(W);
    await flush();
    expect(getCommentsForTest(W).people).toEqual([{ id: "me", name: "Me", email: null }]);
    const promise = postComment(input);
    expect(getCommentsForTest(W).comments[0]).toMatchObject({ body: "Hi", pending: true, authorId: "me" });
    expect(await promise).toBeNull();
    expect(getCommentsForTest(W).comments[0]).toMatchObject({ body: "Hi" });
    expect(getCommentsForTest(W).comments[0]!.pending).toBeUndefined();
  });

  it("reads the people again, once, for a mark by someone who came later", async () => {
    startComments(W);
    await flush();
    const asks = () => rpc.mock.calls.filter(([fn]) => fn === "annotation_comment_people").length;
    expect(asks()).toBe(1);
    await nameAuthors(W, ["me", null]);
    expect(asks()).toBe(1);
    rpc.mockImplementationOnce(async () => ({ data: [{ user_id: "me", name: "Me" }, { user_id: "gus", name: "Gus" }], error: null }));
    await nameAuthors(W, ["gus", "gone"]);
    expect(getCommentsForTest(W).people.map(({ name }) => name)).toEqual(["Me", "Gus"]);
    await nameAuthors(W, ["gus", "gone"]);
    expect(asks()).toBe(2);
  });

  it("keeps a page comment's spot, and still posts its words on a database that can't", async () => {
    startComments(W);
    await flush();
    const pin = { x: 0.25, y: 0.5 };
    rpc.mockImplementationOnce(async (_fn, args) => ({
      data: { id: args.p_id, walkthrough_id: W, floor_id: "f", page_index: 0, body: args.p_body, author_id: "me", created_at: "2026-11-16T00:00:00Z", pin_x: args.p_pin_x, pin_y: args.p_pin_y },
      error: null,
    }));
    expect(await postComment({ ...input, pin })).toBeNull();
    expect(rpc).toHaveBeenLastCalledWith("add_page_comment_pin", expect.objectContaining({ p_pin_x: 0.25, p_pin_y: 0.5, p_body: "Hi" }));
    expect(getCommentsForTest(W).comments[0]).toMatchObject({ body: "Hi", pin });

    rpc.mockImplementationOnce(async () => ({ data: null, error: { code: "PGRST202", message: "no such function" } }));
    expect(await postComment({ ...input, body: "Second", pin })).toBeNull();
    expect(rpc).toHaveBeenLastCalledWith("add_annotation_comment", expect.objectContaining({ p_body: "Second" }));
    expect(getCommentsForTest(W).comments.find((c) => c.body === "Second")).toMatchObject({ pin: null });
  });

  it("knows a database without spots by the rows it sends", async () => {
    rows.push({ id: "a", walkthrough_id: W, floor_id: "f", page_index: 0, body: "Old", author_id: "me", created_at: "2026-11-16T00:00:00Z" });
    startComments(W);
    await flush();
    expect(getCommentsForTest(W).keepsPins).toBe(false);
  });

  it("keeps a comment made offline and sends the same one when back online", async () => {
    startComments(W);
    await flush();
    rpc.mockImplementationOnce(async () => ({ data: null, error: { message: "Failed to fetch", code: "" } }));
    expect(await postComment(input)).toBeNull();
    expect(getCommentsForTest(W).comments[0]!.pending).toBe(true);
    const saved = JSON.parse(window.localStorage.getItem(`walkthru:comment-outbox:${W}`)!);
    expect(saved).toHaveLength(1);
    window.dispatchEvent(new Event("online"));
    await flush();
    const sends = rpc.mock.calls.filter(([fn]) => fn === "add_annotation_comment");
    expect(sends).toHaveLength(2);
    expect(sends[1]![1].p_id).toBe(saved[0].id);
    expect(window.localStorage.getItem(`walkthru:comment-outbox:${W}`)).toBeNull();
  });

  it("drops a refused comment and says why", async () => {
    startComments(W);
    await flush();
    rpc.mockImplementationOnce(async () => ({ data: null, error: { message: "Walkthrough not found", code: "42501" } }));
    expect(await postComment(input)).toBe("Walkthrough not found");
    expect(getCommentsForTest(W).comments).toHaveLength(0);
  });
});

describe("mention emails", () => {
  it("asks for the email once a comment that mentions someone is posted", async () => {
    startComments(W);
    await flush();
    await postComment({ ...input, mentions: ["00000000-0000-4000-8000-0000000000bb"] });
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ walkthroughId: W }));
    notify.mockClear();
    await postComment(input);
    expect(notify).not.toHaveBeenCalled();
  });
});
