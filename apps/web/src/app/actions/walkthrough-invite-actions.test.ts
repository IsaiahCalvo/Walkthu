// Share > Invite by email (#645): who may manage invites, what a new invite
// writes, that the email goes through Survey's sender, and that a removed
// invite is kept as a removed row.

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({
    id: "user-1",
    email: "owner@example.com",
    displayName: "Dana",
  })),
}));

const authorize = vi.hoisted(() => vi.fn());
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: authorize,
}));

type Result = { data: unknown; error: { message: string } | null };
type Call = { table: string; op: string; args: unknown[] };

const fake = vi.hoisted(() => {
  const state = {
    calls: [] as Call[],
    results: new Map<string, Result[]>(),
    rpc: vi.fn(async (_name: string, _args: unknown): Promise<Result> => ({ data: [], error: null })),
    invoke: vi.fn(async (_name: string, _options: unknown) => ({ data: { ok: true } as unknown, error: null as unknown })),
  };
  function next(table: string, op: string): Result {
    const queue = state.results.get(`${table}:${op}`);
    return queue?.shift() ?? { data: null, error: null };
  }
  function builder(table: string) {
    let op = "select";
    const chain: Record<string, unknown> = {};
    const record = (name: string) => (...args: unknown[]) => {
      if (name === "insert" || name === "update") op = name;
      state.calls.push({ table, op: name, args });
      return chain;
    };
    for (const name of ["select", "eq", "is", "order", "insert", "update"]) chain[name] = record(name);
    chain.single = async () => next(table, op);
    chain.maybeSingle = async () => next(table, op);
    chain.then = (resolve: (value: Result) => unknown) => resolve(next(table, op));
    return chain;
  }
  const client = {
    from: (table: string) => builder(table),
    rpc: state.rpc,
    functions: { invoke: state.invoke },
  };
  return { state, client };
});

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => fake.client),
}));

import {
  changeWalkthroughInviteRoleAction,
  inviteToWalkthroughAction,
  listWalkthroughInvitesAction,
  removeWalkthroughInviteAction,
  resendWalkthroughInviteAction,
} from "./walkthrough-invite-actions";

function queue(key: string, ...results: Result[]) {
  fake.state.results.set(key, results);
}

const ROW = {
  id: "inv-1",
  invitee_email: "friend@example.com",
  role: "editor",
  last_sent_at: null,
  send_count: 0,
  accepted_at: null,
  created_at: "2026-12-03T00:00:00Z",
};

beforeEach(() => {
  fake.state.calls = [];
  fake.state.results = new Map();
  fake.state.invoke.mockClear();
  fake.state.invoke.mockResolvedValue({ data: { ok: true }, error: null });
  authorize.mockReset();
  authorize.mockResolvedValue({ walkthroughId: "wt-1", canManage: true });
  process.env.NEXT_PUBLIC_APP_URL = "https://walkthru.tools/";
});

describe("Invite by email", () => {
  it("only someone who manages the walk sees its invites", async () => {
    authorize.mockResolvedValue(null);
    const result = await listWalkthroughInvitesAction({ walkthroughId: "wt-1" });
    expect(result).toEqual({ ok: false, reason: "Walkthrough not found." });
    expect(authorize).toHaveBeenCalledWith(expect.objectContaining({ permission: "manage" }));
    expect(fake.state.calls).toEqual([]);
  });

  it("lists live invites as invited or joined", async () => {
    queue("walkthrough_shares:select", {
      data: [ROW, { ...ROW, id: "inv-2", role: "viewer", accepted_at: "2026-12-03T01:00:00Z" }],
      error: null,
    });
    const result = await listWalkthroughInvitesAction({ walkthroughId: "wt-1" });
    expect(result.ok && result.invites.map((i) => [i.role, i.state])).toEqual([
      ["editor", "invited"],
      ["viewer", "joined"],
    ]);
    expect(fake.state.calls).toContainEqual({ table: "walkthrough_shares", op: "is", args: ["revoked_at", null] });
  });

  it("says when the owner and each person who joined last opened the walk", async () => {
    const joined = { ...ROW, accepted_at: "2026-12-03T01:00:00Z" };
    const invites = { data: [ROW, { ...joined, id: "inv-2" }, { ...joined, id: "inv-3" }], error: null };
    queue("walkthrough_shares:select", invites, invites);
    fake.state.rpc.mockResolvedValueOnce({
      data: [
        { share_id: null, last_opened_at: "2026-12-20T00:00:00Z" },
        { share_id: "inv-2", last_opened_at: "2026-12-19T00:00:00Z" },
      ],
      error: null,
    });
    const result = await listWalkthroughInvitesAction({ walkthroughId: "wt-1" });
    expect(fake.state.rpc).toHaveBeenCalledWith("walkthrough_member_activity", { p_walkthrough_id: "wt-1" });
    if (!result.ok) throw new Error(result.reason);
    expect(result.owner.lastOpenedAt).toBe("2026-12-20T00:00:00Z");
    // Joined before opens were kept: joining was an open.
    expect(result.invites.map((i) => i.lastOpenedAt)).toEqual([undefined, "2026-12-19T00:00:00Z", "2026-12-03T01:00:00Z"]);

    // The list still loads when the times can't be read.
    fake.state.rpc.mockRejectedValueOnce(new Error("no signal"));
    const without = await listWalkthroughInvitesAction({ walkthroughId: "wt-1" });
    expect(without.ok && [without.owner.lastOpenedAt, without.invites[1].lastOpenedAt]).toEqual([undefined, undefined]);
  });

  it("lists an unopened invite past its end date as expired, wherever it sits in the list", async () => {
    // .map(inviteFromRow) once passed the row's index as "now", so nothing
    // ever counted as ended (invites retest Dec 8, W1).
    queue("walkthrough_shares:select", {
      data: [
        { ...ROW, expires_at: "2099-01-01T00:00:00Z" },
        { ...ROW, id: "inv-2", expires_at: "2026-12-05T00:00:00Z" },
        { ...ROW, id: "inv-3", expires_at: "2026-12-05T00:00:00Z" },
      ],
      error: null,
    });
    const result = await listWalkthroughInvitesAction({ walkthroughId: "wt-1" });
    expect(result.ok && result.invites.map((i) => i.state)).toEqual(["invited", "expired", "expired"]);
  });

  it("refuses a bad address and your own address before touching the database", async () => {
    const bad = await inviteToWalkthroughAction({ walkthroughId: "wt-1", email: "nope", role: "viewer" });
    expect(bad.ok).toBe(false);
    const self = await inviteToWalkthroughAction({
      walkthroughId: "wt-1",
      email: " Owner@Example.com ",
      role: "viewer",
    });
    expect(self).toEqual({ ok: false, reason: "That's your own email. You already have this walk." });
    expect(fake.state.calls).toEqual([]);
  });

  it("writes a new invite in lower case and emails it through Survey", async () => {
    queue("walkthrough_shares:select", { data: [], error: null });
    queue("walkthrough_shares:insert", { data: ROW, error: null });
    queue("walkthroughs:select", { data: { name: "Collier NYC" }, error: null });
    queue("walkthrough_shares:update", {
      data: { ...ROW, last_sent_at: "2026-12-03T00:00:01Z", send_count: 1 },
      error: null,
    });

    const result = await inviteToWalkthroughAction({
      walkthroughId: "wt-1",
      email: "Friend@Example.com",
      role: "editor",
    });

    expect(result).toMatchObject({ ok: true, emailSent: true, invite: { sendCount: 1, role: "editor" } });
    const insert = fake.state.calls.find((c) => c.op === "insert");
    expect(insert?.args[0]).toEqual({
      walkthrough_id: "wt-1",
      owner_id: "user-1",
      invitee_email: "friend@example.com",
      role: "editor",
      expires_at: expect.any(String),
    });
    // Unopened invites end after 7 days.
    const expires = Date.parse(String((insert?.args[0] as { expires_at: string }).expires_at));
    expect(Math.round((expires - Date.now()) / 86_400_000)).toBe(7);
    expect(fake.state.invoke).toHaveBeenCalledWith("send-email", {
      body: {
        to: "friend@example.com",
        subject: "Dana shared Collier NYC with you on Walkthru",
        template: "walkthru-invite",
        data: {
          inviteId: "inv-1",
          inviterName: "Dana",
          walkthroughName: "Collier NYC",
          role: "Editor",
          inviteUrl: "https://walkthru.kalvoe.com/walkthroughs/wt-1",
        },
      },
    });
  });

  it("puts the inviter's message in the email, trimmed and capped as in Survey", async () => {
    queue("walkthrough_shares:select", { data: [], error: null });
    queue("walkthrough_shares:insert", { data: ROW, error: null });
    queue("walkthroughs:select", { data: { name: "Collier NYC" }, error: null });
    queue("walkthrough_shares:update", { data: ROW, error: null });

    await inviteToWalkthroughAction({
      walkthroughId: "wt-1",
      email: "friend@example.com",
      role: "viewer",
      message: `  ${"a".repeat(600)}  `,
    });

    const body = (fake.state.invoke.mock.calls[0][1] as { body: { data: { message?: string } } }).body;
    expect(body.data.message).toBe("a".repeat(500));
  });

  it("keeps the invite but says so when the email can't go out", async () => {
    queue("walkthrough_shares:select", { data: [], error: null });
    queue("walkthrough_shares:insert", { data: ROW, error: null });
    fake.state.invoke.mockResolvedValue({ data: null, error: { context: { status: 429 } } });

    const result = await inviteToWalkthroughAction({
      walkthroughId: "wt-1",
      email: "friend@example.com",
      role: "viewer",
    });
    expect(result).toMatchObject({ ok: true, emailSent: false });
    expect(result.ok && result.emailNote).toContain("too many emails this hour");
    expect(fake.state.calls.filter((c) => c.op === "update")).toEqual([]);
  });

  it("doesn't invite the same address twice", async () => {
    queue("walkthrough_shares:select", {
      data: [{ ...ROW, invitee_email: "FRIEND@example.com", revoked_at: null }],
      error: null,
    });
    const result = await inviteToWalkthroughAction({
      walkthroughId: "wt-1",
      email: "friend@example.com",
      role: "viewer",
    });
    expect(result.ok).toBe(false);
    expect(fake.state.invoke).not.toHaveBeenCalled();
  });

  it("brings a removed invite back instead of making a second row", async () => {
    queue("walkthrough_shares:select", {
      data: [{ ...ROW, revoked_at: "2026-12-01T00:00:00Z" }],
      error: null,
    });
    queue("walkthrough_shares:update", { data: ROW, error: null }, { data: ROW, error: null });
    const result = await inviteToWalkthroughAction({
      walkthroughId: "wt-1",
      email: "friend@example.com",
      role: "viewer",
    });
    expect(result.ok).toBe(true);
    expect(fake.state.calls.some((c) => c.op === "insert")).toBe(false);
    const revive = fake.state.calls.find((c) => c.op === "update");
    expect(revive?.args[0]).toMatchObject({
      role: "viewer",
      revoked_at: null,
      accepted_at: null,
      expires_at: expect.any(String),
    });
  });

  it("waits a minute before sending the same invite again", async () => {
    queue("walkthrough_shares:select", {
      data: { ...ROW, walkthrough_id: "wt-1", revoked_at: null, last_sent_at: new Date().toISOString() },
      error: null,
    });
    const result = await resendWalkthroughInviteAction({ inviteId: "inv-1" });
    expect(result.ok).toBe(false);
    expect(fake.state.invoke).not.toHaveBeenCalled();
  });

  it("a removed invite can't be resent, changed or removed again", async () => {
    for (const run of [
      () => resendWalkthroughInviteAction({ inviteId: "inv-1" }),
      () => changeWalkthroughInviteRoleAction({ inviteId: "inv-1", role: "editor" }),
      () => removeWalkthroughInviteAction({ inviteId: "inv-1" }),
    ]) {
      queue("walkthrough_shares:select", {
        data: { ...ROW, walkthrough_id: "wt-1", revoked_at: "2026-12-01T00:00:00Z" },
        error: null,
      });
      expect(await run()).toEqual({ ok: false, reason: "That invite was removed." });
    }
    expect(fake.state.calls.some((c) => c.op === "update")).toBe(false);
  });

  it("someone who doesn't manage the walk can't change or remove its invites", async () => {
    authorize.mockResolvedValue(null);
    queue("walkthrough_shares:select", {
      data: { ...ROW, walkthrough_id: "wt-1", revoked_at: null },
      error: null,
    });
    expect(await removeWalkthroughInviteAction({ inviteId: "inv-1" })).toEqual({
      ok: false,
      reason: "That invite was removed.",
    });
    expect(fake.state.calls.some((c) => c.op === "update")).toBe(false);
  });

  it("removing marks the invite removed and keeps the row", async () => {
    queue("walkthrough_shares:select", {
      data: { ...ROW, walkthrough_id: "wt-1", revoked_at: null },
      error: null,
    });
    expect(await removeWalkthroughInviteAction({ inviteId: "inv-1" })).toEqual({ ok: true });
    const update = fake.state.calls.find((c) => c.op === "update");
    expect(update?.args[0]).toMatchObject({ revoked_at: expect.any(String) });
    expect(fake.state.calls.some((c) => c.op === "delete")).toBe(false);
  });
});
