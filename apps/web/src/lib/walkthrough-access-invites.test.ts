// Email invites (#645): an Editor invite writes, a Viewer invite only reads,
// neither manages, and a failed lookup never blocks other access.
import { describe, expect, it, vi } from "vitest";

import {
  resolveWalkthroughAccess,
  type WalkthroughAccessSupabase,
} from "./walkthrough-access";

function withRoles(
  supabase: WalkthroughAccessSupabase,
  roles: { guest?: string | null; invite?: string | null; inviteError?: boolean },
) {
  const rpc = vi.fn(async (fn: string) => {
    if (fn === "current_user_walkthrough_share_role" && roles.inviteError) {
      return { data: null, error: { message: "function does not exist" } };
    }
    return {
      data: fn === "current_user_walkthrough_guest_role" ? (roles.guest ?? null) : (roles.invite ?? null),
      error: null,
    };
  });
  return { supabase: { ...supabase, rpc } as WalkthroughAccessSupabase, rpc };
}

const personal = (actorId: string) =>
  fakeSupabase({ actorId, walkthrough: { id: "w-1", owner_id: "user-owner", organization_id: null } });
const company = (actorId: string) =>
  fakeSupabase({
    actorId,
    walkthrough: { id: "w-org", owner_id: "user-creator", organization_id: "org-1" },
    membership: null,
  });

describe("resolveWalkthroughAccess for email invites", () => {
  it("lets an Editor invite read and write without managing", async () => {
    const { supabase, rpc } = withRoles(personal("user-friend"), { invite: "editor" });
    await expect(resolveWalkthroughAccess({ supabase, walkthroughId: "w-1" })).resolves.toMatchObject({
      actorRole: "editor",
      canRead: true,
      canWrite: true,
      canManage: false,
    });
    expect(rpc).toHaveBeenCalledWith("current_user_walkthrough_share_role", { p_walkthrough_id: "w-1" });
  });

  it("lets a Viewer invite read only", async () => {
    const { supabase } = withRoles(personal("user-friend"), { invite: "viewer" });
    await expect(resolveWalkthroughAccess({ supabase, walkthroughId: "w-1" })).resolves.toMatchObject({
      actorRole: "viewer",
      canRead: true,
      canWrite: false,
      canManage: false,
    });
  });

  it("works the same on a Company walk", async () => {
    const { supabase } = withRoles(company("user-friend"), { invite: "viewer" });
    await expect(resolveWalkthroughAccess({ supabase, walkthroughId: "w-org" })).resolves.toMatchObject({
      actorRole: "viewer",
      canWrite: false,
      canManage: false,
    });
  });

  it("a live guest link wins over a Viewer invite", async () => {
    const { supabase } = withRoles(personal("user-friend"), { guest: "editor", invite: "viewer" });
    await expect(resolveWalkthroughAccess({ supabase, walkthroughId: "w-1" })).resolves.toMatchObject({
      actorRole: "guest",
      canWrite: true,
    });
  });

  it("an unknown answer gives nothing", async () => {
    const { supabase } = withRoles(personal("user-friend"), { invite: "owner" });
    await expect(resolveWalkthroughAccess({ supabase, walkthroughId: "w-1" })).resolves.toMatchObject({
      actorRole: null,
      canRead: false,
    });
  });

  it("a failed invite lookup gives no invite, and the owner keeps full control", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const stranger = withRoles(personal("user-friend"), { inviteError: true });
    await expect(
      resolveWalkthroughAccess({ supabase: stranger.supabase, walkthroughId: "w-1" }),
    ).resolves.toMatchObject({ actorRole: null, canRead: false });
    const owner = withRoles(personal("user-owner"), { inviteError: true });
    await expect(
      resolveWalkthroughAccess({ supabase: owner.supabase, walkthroughId: "w-1" }),
    ).resolves.toMatchObject({ actorRole: "owner", canManage: true });
    expect(owner.rpc).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

// Same small fake as walkthrough-access.test.ts.
function fakeSupabase(input: {
  actorId: string | null;
  walkthrough: FakeWalkthrough | null;
  walkthroughError?: { message: string } | null;
  membership?: FakeMembership | null;
  claimsError?: Error;
}): WalkthroughAccessSupabase {
  return {
    auth: {
      getClaims: vi.fn(async () => {
        if (input.claimsError) throw input.claimsError;
        return {
          data: input.actorId
            ? {
                claims: {
                  iss: "https://example.supabase.co/auth/v1",
                  sub: input.actorId,
                  aud: "authenticated",
                  exp: 2_000_000_000,
                  iat: 1_900_000_000,
                  role: "authenticated",
                  aal: "aal1" as const,
                  session_id: "session-test",
                },
                header: {
                  alg: "HS256" as const,
                  kid: "test-key",
                  typ: "JWT",
                },
                signature: new Uint8Array(),
              }
            : null,
          error: null,
        };
      }),
    },
    from: vi.fn((table: string) => {
      if (table === "walkthroughs") {
        return fakeQuery(
          input.walkthrough
            ? { deleted_at: null, ...input.walkthrough }
            : null,
          input.walkthroughError ?? null,
        );
      }
      if (table === "organization_members") {
        return fakeQuery(
          input.membership
            ? {
                ...input.membership,
                organization_id:
                  input.membership.organization_id ??
                  input.walkthrough?.organization_id,
                user_id: input.membership.user_id ?? input.actorId,
              }
            : null,
        );
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  };
}

function fakeQuery(data: unknown, error: { message: string } | null = null) {
  const filters: Array<{ column: string; value: unknown }> = [];
  const builder = {
    select: vi.fn(),
    eq: vi.fn((column: string, value: unknown) => {
      filters.push({ column, value });
      return builder;
    }),
    is: vi.fn((column: string, value: unknown) => {
      filters.push({ column, value });
      return builder;
    }),
    maybeSingle: vi.fn(async () => {
      const row = data as Record<string, unknown> | null;
      const matches =
        row !== null &&
        filters.every(({ column, value }) => (row[column] ?? null) === value);
      return { data: matches ? data : null, error };
    }),
  };
  builder.select.mockReturnValue(builder);
  return builder;
}

type FakeWalkthrough = {
  id: string;
  owner_id: string;
  organization_id: string | null;
  deleted_at?: string | null;
};

type FakeMembership = {
  role: string;
  status: "active" | "removed";
  organization_id?: string;
  user_id?: string;
};

