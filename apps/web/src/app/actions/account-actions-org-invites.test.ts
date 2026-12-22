import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

type DbRow = Record<string, unknown> & { id: string };

type TestDb = {
  organizations: DbRow[];
  organization_members: DbRow[];
  organization_invites: DbRow[];
};

const mockState = vi.hoisted(() => ({
  user: {
    id: "owner-1",
    email: "owner@company.test",
    accountPlan: "enterprise",
    billingPlanId: "enterprise",
  },
  db: {
    organizations: [] as DbRow[],
    organization_members: [] as DbRow[],
    organization_invites: [] as DbRow[],
  },
  confirmedEmail: true,
  accountLookupFails: false,
  beforeAccept: undefined as (() => void) | undefined,
  sentEmails: [] as Array<{ to: string; organizationName: string; inviteUrl: string }>,
}));

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => mockState.user),
}));

vi.mock("@/lib/email-server", () => ({
  sendOrganizationInviteEmail: vi.fn(
    async (input: { to: string; organizationName: string; inviteUrl: string }) => {
      mockState.sentEmails.push(input);
      return { sent: true };
    },
  ),
}));

function createAdminQuery(table: keyof TestDb) {
  let operation: "select" | "upsert" | "update" = "select";
  let payload: Record<string, unknown> | null = null;
  let onConflict: string | undefined;
  let selectedOptions: { count?: "exact"; head?: boolean } | undefined;
  const filters: Array<(row: DbRow) => boolean> = [];

  const execute = async () => {
    const rows = mockState.db[table];
    if (operation === "upsert" && payload) {
      const conflictColumns = (onConflict ?? "").split(",").filter(Boolean);
      const existing =
        conflictColumns.length > 0
          ? rows.find((row) =>
              conflictColumns.every((column) => {
                const left = row[column];
                const right = payload![column];
                if (
                  (column === "invited_email" || column === "email") &&
                  typeof left === "string" &&
                  typeof right === "string"
                ) {
                  return left.toLowerCase() === right.toLowerCase();
                }
                return left === right;
              }),
            )
          : undefined;
      if (existing) {
        Object.assign(existing, payload);
        return { data: existing, error: null };
      }
      const created = {
        id: `${table}-${rows.length + 1}`,
        ...payload,
      } as DbRow;
      rows.push(created);
      return { data: created, error: null };
    }

    const matched = rows.filter((row) => filters.every((fn) => fn(row)));
    if (operation === "update" && payload) {
      for (const row of matched) Object.assign(row, payload);
      return { data: matched, error: null };
    }
    if (selectedOptions?.head) {
      return { data: null, count: matched.length, error: null };
    }
    const hydrated =
      table === "organization_invites"
        ? matched.map((row) => ({
            ...row,
            organizations:
              mockState.db.organizations.find(
                (org) => org.id === row.organization_id,
              ) ?? null,
          }))
        : matched;
    return { data: hydrated, error: null };
  };

  const query = {
    select: vi.fn(
      (_columns?: string, options?: { count?: "exact"; head?: boolean }) => {
        selectedOptions = options;
        return query;
      },
    ),
    upsert: vi.fn(
      (nextPayload: Record<string, unknown>, options?: { onConflict?: string }) => {
        operation = "upsert";
        payload = nextPayload;
        onConflict = options?.onConflict;
        return query;
      },
    ),
    update: vi.fn((nextPayload: Record<string, unknown>) => {
      operation = "update";
      payload = nextPayload;
      return query;
    }),
    eq: vi.fn((column: string, value: unknown) => {
      filters.push((row) => {
        const current = row[column];
        if (
          (column === "invited_email" || column === "email") &&
          typeof current === "string" &&
          typeof value === "string"
        ) {
          return current.toLowerCase() === value.toLowerCase();
        }
        return current === value;
      });
      return query;
    }),
    neq: vi.fn((column: string, value: unknown) => {
      filters.push((row) => row[column] !== value);
      return query;
    }),
    maybeSingle: vi.fn(async () => {
      const result = await execute();
      return {
        data: Array.isArray(result.data) ? (result.data[0] ?? null) : result.data,
        error: result.error,
      };
    }),
    then: (
      resolve: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => execute().then(resolve, reject),
  };

  return query;
}

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(() => ({
    from: (table: keyof TestDb) => createAdminQuery(table),
    auth: { admin: { getUserById: async () => mockState.accountLookupFails ? { data: { user: null }, error: { message: "down" } } : ({
      data: { user: { email: mockState.user.email, email_confirmed_at: mockState.confirmedEmail ? "2026-12-01" : null } },
      error: null,
    }) } },
    rpc: async (name: string, { p_token, p_actor_id }: { p_token: string; p_actor_id: string }) => {
      expect(name).toBe("accept_organization_invite");
      mockState.beforeAccept?.();
      const invite = mockState.db.organization_invites.find((row) => row.token === p_token &&
        row.status === "pending" && Date.parse(String(row.expires_at)) > Date.now());
      if (!invite) return { data: false, error: null };
      invite.status = "accepted";
      const member = mockState.db.organization_members.find((row) =>
        row.organization_id === invite.organization_id && row.user_id === p_actor_id);
      const role = member?.role === "owner" || (member?.role === "admin" && member.status === "active")
        ? member.role : invite.role;
      await createAdminQuery("organization_members").upsert({
        organization_id: invite.organization_id, user_id: p_actor_id, email: mockState.user.email,
        role, status: "active",
      }, { onConflict: "organization_id,user_id" });
      return { data: true, error: null };
    },
  })),
}));

import {
  acceptOrganizationInviteAction,
  inviteOrganizationMemberAction,
} from "./account-actions";

describe("Company invites, owner protection, and seat math (#589, #590)", () => {
  const futureExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  beforeEach(() => {
    mockState.user = {
      id: "owner-1",
      email: "owner@company.test",
      accountPlan: "enterprise",
      billingPlanId: "enterprise",
    };
    mockState.sentEmails = [];
    mockState.confirmedEmail = true;
    mockState.accountLookupFails = false;
    mockState.beforeAccept = undefined;
    mockState.db = {
      organizations: [
        {
          id: "org-1",
          name: "Acme Corp",
          seat_count: 3,
        },
      ],
      organization_members: [
        {
          id: "mem-owner",
          organization_id: "org-1",
          user_id: "owner-1",
          email: "owner@company.test",
          role: "owner",
          status: "active",
        },
      ],
      organization_invites: [],
    };
  });

  it.each(["unconfirmed", "revoked", "expired"])("keeps a %s invite from adding a member", async (condition) => {
    const invite = {
      id: "invite", organization_id: "org-1", invited_email: "new@company.test",
      role: "member", status: "pending", token: "token", expires_at: futureExpiry,
    };
    mockState.db.organization_invites.push(invite);
    mockState.user = { ...mockState.user, id: "new-user", email: "new@company.test" };
    if (condition === "unconfirmed") mockState.confirmedEmail = false;
    if (condition === "revoked") mockState.beforeAccept = () => { invite.status = "revoked"; };
    if (condition === "expired") mockState.beforeAccept = () => { invite.expires_at = "2025-01-01T00:00:00Z"; };

    expect(await acceptOrganizationInviteAction("token")).toMatchObject({
      ok: false, reason: expect.stringMatching(condition === "unconfirmed" ? /confirm your email/i : /no longer available/i),
    });
    expect(mockState.db.organization_members.map((row) => row.user_id)).toEqual(["owner-1"]);
    expect(invite.status).toBe(condition === "revoked" ? "revoked" : "pending");
  });

  it("doesn't blame the email when the account couldn't be checked (#1084)", async () => {
    mockState.accountLookupFails = true;
    expect(await acceptOrganizationInviteAction("token")).toEqual({
      ok: false, reason: "Couldn't check your account. Try again in a moment.",
    });
  });

  it("inviting a pending address again sends the same invite, so the first link still opens", async () => {
    const first = await inviteOrganizationMemberAction({ organizationId: "org-1", email: "olive@company.test", role: "member" });
    expect(first.ok).toBe(true);
    const firstToken = mockState.db.organization_invites[0].token;

    const again = await inviteOrganizationMemberAction({ organizationId: "org-1", email: "Olive@company.test", role: "admin" });
    expect(again).toMatchObject({ ok: true, inviteUrl: `/invites/${firstToken}` });
    expect(mockState.db.organization_invites).toHaveLength(1);
    expect(mockState.db.organization_invites[0]).toMatchObject({ token: firstToken, role: "admin", status: "pending" });
    expect(mockState.sentEmails).toHaveLength(2);

    // One seat left after the owner and this invite: re-sending doesn't take a second one.
    mockState.db.organizations[0].seat_count = 2;
    expect((await inviteOrganizationMemberAction({ organizationId: "org-1", email: "olive@company.test", role: "member" })).ok).toBe(true);
  });

  it("an ended invite gets a new link when invited again", async () => {
    mockState.db.organization_invites.push({
      id: "old", organization_id: "org-1", invited_email: "olive@company.test",
      role: "member", status: "pending", token: "old-token", expires_at: "2025-01-01T00:00:00Z",
    });
    const result = await inviteOrganizationMemberAction({ organizationId: "org-1", email: "olive@company.test", role: "member" });
    expect(result.ok).toBe(true);
    expect(mockState.db.organization_invites[0].token).not.toBe("old-token");
  });

  it("an ended invite holds no seat", async () => {
    // Owner plus one ended invite on a 2-seat team: a new person still fits.
    mockState.db.organizations[0].seat_count = 2;
    mockState.db.organization_invites.push({
      id: "ended", organization_id: "org-1", invited_email: "gone@company.test",
      role: "member", status: "pending", token: "ended-token", expires_at: "2025-01-01T00:00:00Z",
    });
    const result = await inviteOrganizationMemberAction({ organizationId: "org-1", email: "new@company.test", role: "member" });
    expect(result.ok).toBe(true);
    expect(result.ok && result.resent).toBe(false);
  });

  it("uses the walk invite's words for a bad address", async () => {
    expect(await inviteOrganizationMemberAction({ organizationId: "org-1", email: "olive", role: "member" }))
      .toEqual({ ok: false, reason: "Enter a full email address, like name@example.com." });
  });

  it("blocks inviting an email that already belongs to an active Company member (#589)", async () => {
    const result = await inviteOrganizationMemberAction({
      organizationId: "org-1",
      email: "OWNER@company.test",
      role: "member",
    });

    expect(result).toEqual({
      ok: false,
      reason: expect.stringMatching(/already a member/i),
    });
    expect(mockState.db.organization_invites).toHaveLength(0);
    expect(mockState.sentEmails).toHaveLength(0);
  });

  it("never downgrades an existing owner or admin when accepting a pending invite (#589)", async () => {
    mockState.db.organization_members.push({
      id: "mem-admin",
      organization_id: "org-1",
      user_id: "admin-1",
      email: "admin@company.test",
      role: "admin",
      status: "active",
    });
    mockState.db.organization_invites.push(
      {
        id: "inv-owner",
        organization_id: "org-1",
        invited_email: "owner@company.test",
        role: "member",
        token: "tok-owner",
        status: "pending",
        expires_at: futureExpiry,
      },
      {
        id: "inv-admin",
        organization_id: "org-1",
        invited_email: "admin@company.test",
        role: "member",
        token: "tok-admin",
        status: "pending",
        expires_at: futureExpiry,
      },
    );

    const ownerAccept = await acceptOrganizationInviteAction("tok-owner");
    expect(ownerAccept).toEqual({ ok: true, organizationName: "Acme Corp" });
    expect(
      mockState.db.organization_members.find((m) => m.user_id === "owner-1")?.role,
    ).toBe("owner");

    mockState.user = {
      id: "admin-1",
      email: "admin@company.test",
      accountPlan: "enterprise",
      billingPlanId: "enterprise",
    };
    const adminAccept = await acceptOrganizationInviteAction("tok-admin");
    expect(adminAccept).toEqual({ ok: true, organizationName: "Acme Corp" });
    expect(
      mockState.db.organization_members.find((m) => m.user_id === "admin-1")?.role,
    ).toBe("admin");
  });

  it("allows accepting the invite that fills the last paid seat (#590)", async () => {
    // 3 paid seats, 2 active members, 1 pending invite -> 0 open seats before accept.
    mockState.db.organization_members.push({
      id: "mem-2",
      organization_id: "org-1",
      user_id: "member-2",
      email: "member2@company.test",
      role: "member",
      status: "active",
    });
    mockState.db.organization_invites.push({
      id: "inv-last-seat",
      organization_id: "org-1",
      invited_email: "member3@company.test",
      role: "member",
      token: "tok-last-seat",
      status: "pending",
      expires_at: futureExpiry,
    });

    // Inviting another person while all 3 seats are spoken for must still fail.
    const extraInvite = await inviteOrganizationMemberAction({
      organizationId: "org-1",
      email: "member4@company.test",
      role: "member",
    });
    expect(extraInvite).toEqual({
      ok: false,
      reason: expect.stringMatching(/No open Enterprise seats/i),
    });

    // Accepting the reserved last-seat invite must succeed.
    mockState.user = {
      id: "member-3",
      email: "member3@company.test",
      accountPlan: "free",
      billingPlanId: "free",
    };
    const accepted = await acceptOrganizationInviteAction("tok-last-seat");
    expect(accepted).toEqual({ ok: true, organizationName: "Acme Corp" });
    expect(
      mockState.db.organization_members.find((m) => m.user_id === "member-3"),
    ).toMatchObject({
      organization_id: "org-1",
      role: "member",
      status: "active",
    });
    expect(
      mockState.db.organization_invites.find((i) => i.id === "inv-last-seat")
        ?.status,
    ).toBe("accepted");
  });

  it("still enforces seat limits on accept when all paid seats are already active (#590)", async () => {
    mockState.db.organization_members.push(
      {
        id: "mem-2",
        organization_id: "org-1",
        user_id: "member-2",
        email: "member2@company.test",
        role: "member",
        status: "active",
      },
      {
        id: "mem-3",
        organization_id: "org-1",
        user_id: "member-3",
        email: "member3@company.test",
        role: "member",
        status: "active",
      },
    );
    mockState.db.organization_invites.push({
      id: "inv-over-limit",
      organization_id: "org-1",
      invited_email: "member4@company.test",
      role: "member",
      token: "tok-over-limit",
      status: "pending",
      expires_at: futureExpiry,
    });

    mockState.user = {
      id: "member-4",
      email: "member4@company.test",
      accountPlan: "free",
      billingPlanId: "free",
    };
    const result = await acceptOrganizationInviteAction("tok-over-limit");
    expect(result).toEqual({
      ok: false,
      reason: expect.stringMatching(/No open Enterprise seats/i),
    });
    expect(
      mockState.db.organization_members.find((m) => m.user_id === "member-4"),
    ).toBeUndefined();
  });

  it("allows re-inviting a previously removed member (#589) and still counts other pending invites on accept (#590)", async () => {
    mockState.db.organization_members.push(
      {
        id: "mem-2",
        organization_id: "org-1",
        user_id: "member-2",
        email: "member2@company.test",
        role: "member",
        status: "active",
      },
      {
        id: "mem-removed",
        organization_id: "org-1",
        user_id: "member-removed",
        email: "former@company.test",
        role: "admin",
        status: "removed",
      },
    );

    const reinvite = await inviteOrganizationMemberAction({
      organizationId: "org-1",
      email: "former@company.test",
      role: "member",
    });
    expect(reinvite).toMatchObject({ ok: true, email: "former@company.test" });

    // Simulate a second pending invite already occupying the remaining seat alongside the first.
    mockState.db.organization_invites.push({
      id: "inv-other",
      organization_id: "org-1",
      invited_email: "other@company.test",
      role: "member",
      token: "tok-other",
      status: "pending",
      expires_at: futureExpiry,
    });

    mockState.user = {
      id: "other-user",
      email: "other@company.test",
      accountPlan: "free",
      billingPlanId: "free",
    };
    const overbooked = await acceptOrganizationInviteAction("tok-other");
    expect(overbooked).toEqual({
      ok: false,
      reason: expect.stringMatching(/No open Enterprise seats/i),
    });
  });
});
