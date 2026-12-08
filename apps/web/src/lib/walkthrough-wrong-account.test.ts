import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));

import { isWrongAccountForWalkthrough } from "./walkthrough-wrong-account";

const WALK = "11111111-1111-4111-8111-111111111111";
const NOW = Date.parse("2026-12-08T00:00:00Z");

function client(rows: unknown[] | null, error: unknown = null) {
  const calls: unknown[][] = [];
  const q = {
    select: (...a: unknown[]) => (calls.push(["select", ...a]), q),
    eq: (...a: unknown[]) => (calls.push(["eq", ...a]), q),
    is: (...a: unknown[]) => (calls.push(["is", ...a]), q),
    limit: async (...a: unknown[]) => (calls.push(["limit", ...a]), { data: rows, error }),
  };
  const make = () => ({ from: (t: string) => (calls.push(["from", t]), q) }) as never;
  return { calls, make };
}

describe("isWrongAccountForWalkthrough", () => {
  it("is true when the walk has a live unopened invite for another email", async () => {
    const c = client([{ invitee_email: "Fran@Example.com", expires_at: "2026-12-15T00:00:00Z" }]);
    expect(await isWrongAccountForWalkthrough(WALK, "dana@example.com", NOW, c.make)).toBe(true);
    expect(c.calls).toEqual([
      ["from", "walkthrough_shares"],
      ["select", "invitee_email, expires_at"],
      ["eq", "walkthrough_id", WALK],
      ["is", "revoked_at", null],
      ["is", "accepted_at", null],
      ["limit", 50],
    ]);
  });

  it("is false for an invite to this same email, an expired invite or none", async () => {
    expect(await isWrongAccountForWalkthrough(WALK, "fran@example.com", NOW,
      client([{ invitee_email: "fran@example.com", expires_at: null }]).make)).toBe(false);
    expect(await isWrongAccountForWalkthrough(WALK, "dana@example.com", NOW,
      client([{ invitee_email: "fran@example.com", expires_at: "2026-12-01T00:00:00Z" }]).make)).toBe(false);
    expect(await isWrongAccountForWalkthrough(WALK, "dana@example.com", NOW, client([]).make)).toBe(false);
  });

  it("falls back to not found on any doubt", async () => {
    expect(await isWrongAccountForWalkthrough("not-a-uuid", "d@x.co", NOW, client([{ invitee_email: "f@x.co" }]).make)).toBe(false);
    expect(await isWrongAccountForWalkthrough(WALK, "d@x.co", NOW, client(null, { message: "x" }).make)).toBe(false);
    expect(await isWrongAccountForWalkthrough(WALK, "d@x.co", NOW, () => { throw new Error("no key"); })).toBe(false);
  });
});
