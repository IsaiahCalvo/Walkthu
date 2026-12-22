import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashShareToken } from "@/lib/share-links-server";
import { handleServerRequest } from "./api-router";

const db = vi.hoisted(() => ({
  result: { data: null as unknown, error: null as unknown },
  eq: vi.fn(),
}));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: (...args: unknown[]) => {
          db.eq(...args);
          return { maybeSingle: async () => db.result };
        },
      }),
    }),
  }),
}));

async function check() {
  const res = await handleServerRequest(
    new Request("https://walkthru.kalvoe.com/api/_page-data/shared/tok_1/check"),
  );
  return { status: res?.status, body: await res!.json() };
}
const link = (over: object = {}) => ({
  revoked_at: null,
  expires_at: "2099-01-01T00:00:00Z",
  walkthroughs: { deleted_at: null },
  ...over,
});

describe("asking whether a view link still opens (#1017)", () => {
  beforeEach(() => db.eq.mockClear());
  afterEach(() => vi.clearAllMocks());

  it("says a live link is open, looked up by its hash", async () => {
    db.result = { data: link(), error: null };
    expect(await check()).toEqual({ status: 200, body: { open: true } });
    expect(db.eq).toHaveBeenCalledWith("token_hash", hashShareToken("tok_1"));
  });

  it.each([
    ["turned off", link({ revoked_at: "2026-12-22T00:00:00Z" })],
    ["run out", link({ expires_at: "2020-01-01T00:00:00Z" })],
    ["on a deleted walk", link({ walkthroughs: { deleted_at: "2026-12-22T00:00:00Z" } })],
    ["unknown", null],
  ])("says a link that is %s has ended", async (_name, data) => {
    db.result = { data, error: null };
    expect(await check()).toEqual({ status: 200, body: { open: false } });
  });

  it("does not call a link ended when the database fails", async () => {
    db.result = { data: null, error: { message: "timeout" } };
    expect((await check()).status).toBe(503);
  });
});
