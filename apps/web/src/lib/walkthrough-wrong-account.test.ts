import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));

import { isWrongAccountForWalkthrough } from "./walkthrough-wrong-account";

const WALK = "11111111-1111-4111-8111-111111111111";
const NOW = Date.parse("2026-12-08T00:00:00Z");
const LATER = "2026-12-15T00:00:00Z";

type Walk = { deleted_at: string | null } | null;

function client(rows: unknown[] | null, opts: { walk?: Walk; error?: unknown; walkError?: unknown } = {}) {
  const walk: Walk = opts.walk === undefined ? { deleted_at: null } : opts.walk;
  const calls: unknown[][] = [];
  const query = (table: string) => {
    const q = {
      select: (...a: unknown[]) => (calls.push([table, "select", ...a]), q),
      eq: (...a: unknown[]) => (calls.push([table, "eq", ...a]), q),
      maybeSingle: async () => (calls.push([table, "maybeSingle"]), { data: walk, error: opts.walkError ?? null }),
      limit: async (...a: unknown[]) => (calls.push([table, "limit", ...a]), { data: rows, error: opts.error ?? null }),
    };
    return q;
  };
  const make = () => ({ from: (t: string) => query(t) }) as never;
  return { calls, make };
}

const share = (email: string, extra: Record<string, string | null> = {}) => ({
  invitee_email: email,
  expires_at: LATER,
  revoked_at: null,
  accepted_at: null,
  ...extra,
});

describe("isWrongAccountForWalkthrough", () => {
  it("is true when the walk has a live unopened invite for another email", async () => {
    const c = client([share("Fran@Example.com")]);
    expect(await isWrongAccountForWalkthrough(WALK, "dana@example.com", NOW, c.make)).toBe(true);
    expect(c.calls).toEqual([
      ["walkthroughs", "select", "deleted_at"],
      ["walkthroughs", "eq", "id", WALK],
      ["walkthroughs", "maybeSingle"],
      ["walkthrough_shares", "select", "invitee_email, expires_at, revoked_at, accepted_at"],
      ["walkthrough_shares", "eq", "walkthrough_id", WALK],
      ["walkthrough_shares", "limit", 200],
    ]);
  });

  it("is false for a deleted walk, even with a live invite on it (#964)", async () => {
    const c = client([share("fran@example.com")], { walk: { deleted_at: "2026-12-07T00:00:00Z" } });
    expect(await isWrongAccountForWalkthrough(WALK, "dana@example.com", NOW, c.make)).toBe(false);
    expect(c.calls.some((call) => call[0] === "walkthrough_shares")).toBe(false);
  });

  it("is false for a walk that isn't there at all", async () => {
    expect(await isWrongAccountForWalkthrough(WALK, "dana@example.com", NOW,
      client([share("fran@example.com")], { walk: null }).make)).toBe(false);
  });

  it("is false when this account's own invite was removed, while another is live (#964)", async () => {
    const rows = [share("dana@example.com", { revoked_at: "2026-12-07T00:00:00Z" }), share("fran@example.com")];
    expect(await isWrongAccountForWalkthrough(WALK, "Dana@Example.com", NOW, client(rows).make)).toBe(false);
  });

  it("is false when this account's own invite expired or was opened, while another is live", async () => {
    const expired = [share("dana@example.com", { expires_at: "2026-12-01T00:00:00Z" }), share("fran@example.com")];
    const opened = [share("dana@example.com", { accepted_at: "2026-12-05T00:00:00Z" }), share("fran@example.com")];
    expect(await isWrongAccountForWalkthrough(WALK, "dana@example.com", NOW, client(expired).make)).toBe(false);
    expect(await isWrongAccountForWalkthrough(WALK, "dana@example.com", NOW, client(opened).make)).toBe(false);
  });

  it("is false for an invite to this same email, or when no other invite is live", async () => {
    expect(await isWrongAccountForWalkthrough(WALK, "fran@example.com", NOW,
      client([share("fran@example.com", { expires_at: null })]).make)).toBe(false);
    expect(await isWrongAccountForWalkthrough(WALK, "dana@example.com", NOW,
      client([share("fran@example.com", { expires_at: "2026-12-01T00:00:00Z" })]).make)).toBe(false);
    expect(await isWrongAccountForWalkthrough(WALK, "dana@example.com", NOW,
      client([share("fran@example.com", { revoked_at: "2026-12-07T00:00:00Z" })]).make)).toBe(false);
    expect(await isWrongAccountForWalkthrough(WALK, "dana@example.com", NOW,
      client([share("fran@example.com", { accepted_at: "2026-12-07T00:00:00Z" })]).make)).toBe(false);
    expect(await isWrongAccountForWalkthrough(WALK, "dana@example.com", NOW, client([]).make)).toBe(false);
  });

  it("falls back to not found on any doubt", async () => {
    expect(await isWrongAccountForWalkthrough("not-a-uuid", "d@x.co", NOW, client([share("f@x.co")]).make)).toBe(false);
    expect(await isWrongAccountForWalkthrough(WALK, "d@x.co", NOW, client(null, { error: { message: "x" } }).make)).toBe(false);
    expect(await isWrongAccountForWalkthrough(WALK, "d@x.co", NOW, client([share("f@x.co")], { walkError: { message: "x" } }).make)).toBe(false);
    expect(await isWrongAccountForWalkthrough(WALK, "d@x.co", NOW, () => { throw new Error("no key"); })).toBe(false);
  });
});
