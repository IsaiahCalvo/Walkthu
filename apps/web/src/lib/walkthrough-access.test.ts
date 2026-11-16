import { describe, expect, it, vi } from "vitest";

import {
  resolveWalkthroughAccess,
  type WalkthroughAccessSupabase,
} from "./walkthrough-access";

describe("resolveWalkthroughAccess", () => {
  it("gives a personal walkthrough owner full control", async () => {
    const supabase = fakeSupabase({
      actorId: "user-owner",
      walkthrough: {
        id: "walkthrough-1",
        owner_id: "user-owner",
        organization_id: null,
      },
    });

    await expect(
      resolveWalkthroughAccess({ supabase, walkthroughId: "walkthrough-1" }),
    ).resolves.toEqual({
      walkthroughId: "walkthrough-1",
      ownerId: "user-owner",
      organizationId: null,
      actorId: "user-owner",
      actorRole: "owner",
      canRead: true,
      canWrite: true,
      canManage: true,
    });
  });

  it("lets an active organization member read and write without managing", async () => {
    const supabase = fakeSupabase({
      actorId: "user-member",
      walkthrough: {
        id: "walkthrough-org",
        owner_id: "user-creator",
        organization_id: "org-1",
      },
      membership: { role: "member", status: "active" },
    });

    await expect(
      resolveWalkthroughAccess({ supabase, walkthroughId: "walkthrough-org" }),
    ).resolves.toEqual({
      walkthroughId: "walkthrough-org",
      ownerId: "user-creator",
      organizationId: "org-1",
      actorId: "user-member",
      actorRole: "member",
      canRead: true,
      canWrite: true,
      canManage: false,
    });
  });

  it.each(["owner", "admin"] as const)(
    "lets an active organization %s manage the walkthrough",
    async (role) => {
      const supabase = fakeSupabase({
        actorId: `user-${role}`,
        walkthrough: {
          id: "walkthrough-org",
          owner_id: "user-creator",
          organization_id: "org-1",
        },
        membership: { role, status: "active" },
      });

      const access = await resolveWalkthroughAccess({
        supabase,
        walkthroughId: "walkthrough-org",
      });

      expect(access).toMatchObject({
        ownerId: "user-creator",
        organizationId: "org-1",
        actorRole: role,
        canRead: true,
        canWrite: true,
        canManage: true,
      });
    },
  );

  it("does not let a removed organization creator retain access", async () => {
    const supabase = fakeSupabase({
      actorId: "user-creator",
      walkthrough: {
        id: "walkthrough-org",
        owner_id: "user-creator",
        organization_id: "org-1",
      },
      membership: { role: "owner", status: "removed" },
    });

    await expect(
      resolveWalkthroughAccess({ supabase, walkthroughId: "walkthrough-org" }),
    ).resolves.toMatchObject({
      ownerId: "user-creator",
      organizationId: "org-1",
      actorRole: null,
      canRead: false,
      canWrite: false,
      canManage: false,
    });
  });

  it("does not turn a personal walkthrough invite into edit access", async () => {
    const supabase = fakeSupabase({
      actorId: "user-invitee",
      walkthrough: {
        id: "walkthrough-personal",
        owner_id: "user-owner",
        organization_id: null,
      },
    });

    await expect(
      resolveWalkthroughAccess({
        supabase,
        walkthroughId: "walkthrough-personal",
      }),
    ).resolves.toMatchObject({
      ownerId: "user-owner",
      organizationId: null,
      actorRole: null,
      canRead: false,
      canWrite: false,
      canManage: false,
    });
  });

  it("does not turn an organization walkthrough invite into member access", async () => {
    const supabase = fakeSupabase({
      actorId: "user-invitee",
      walkthrough: {
        id: "walkthrough-org",
        owner_id: "user-creator",
        organization_id: "org-1",
      },
      membership: null,
    });

    await expect(
      resolveWalkthroughAccess({ supabase, walkthroughId: "walkthrough-org" }),
    ).resolves.toMatchObject({
      actorRole: null,
      canRead: false,
      canWrite: false,
      canManage: false,
    });
  });

  it("excludes unauthenticated public sessions", async () => {
    const supabase = fakeSupabase({
      actorId: null,
      walkthrough: {
        id: "walkthrough-public",
        owner_id: "user-owner",
        organization_id: null,
      },
    });

    await expect(
      resolveWalkthroughAccess({ supabase, walkthroughId: "walkthrough-public" }),
    ).resolves.toBeNull();
  });

  it("fails closed for an unrecognized organization role", async () => {
    const supabase = fakeSupabase({
      actorId: "user-billing",
      walkthrough: {
        id: "walkthrough-org",
        owner_id: "user-creator",
        organization_id: "org-1",
      },
      membership: { role: "billing", status: "active" },
    });

    await expect(
      resolveWalkthroughAccess({ supabase, walkthroughId: "walkthrough-org" }),
    ).resolves.toMatchObject({
      actorRole: null,
      canRead: false,
      canWrite: false,
      canManage: false,
    });
  });

  it("returns null when the session cannot see an active walkthrough", async () => {
    const supabase = fakeSupabase({
      actorId: "user-1",
      walkthrough: null,
    });

    await expect(
      resolveWalkthroughAccess({ supabase, walkthroughId: "missing" }),
    ).resolves.toBeNull();
  });

  it("excludes a soft-deleted walkthrough", async () => {
    const supabase = fakeSupabase({
      actorId: "user-owner",
      walkthrough: {
        id: "walkthrough-deleted",
        owner_id: "user-owner",
        organization_id: null,
        deleted_at: "2026-07-12T12:00:00.000Z",
      },
    });

    await expect(
      resolveWalkthroughAccess({
        supabase,
        walkthroughId: "walkthrough-deleted",
      }),
    ).resolves.toBeNull();
  });

  it.each([
    {
      label: "another organization",
      membership: {
        role: "admin",
        status: "active",
        organization_id: "org-2",
      },
    },
    {
      label: "another user",
      membership: {
        role: "admin",
        status: "active",
        user_id: "user-someone-else",
      },
    },
  ] as const)(
    "does not accept an active membership for $label",
    async ({ membership }) => {
      const supabase = fakeSupabase({
        actorId: "user-admin",
        walkthrough: {
          id: "walkthrough-org",
          owner_id: "user-creator",
          organization_id: "org-1",
        },
        membership,
      });

      await expect(
        resolveWalkthroughAccess({
          supabase,
          walkthroughId: "walkthrough-org",
        }),
      ).resolves.toMatchObject({
        actorRole: null,
        canRead: false,
        canWrite: false,
        canManage: false,
      });
    },
  );

  it("redacts a rejected session-claim lookup", async () => {
    const supabase = fakeSupabase({
      actorId: null,
      walkthrough: null,
      claimsError: new Error("raw auth provider detail"),
    });

    await expect(
      resolveWalkthroughAccess({ supabase, walkthroughId: "walkthrough-1" }),
    ).rejects.toThrow("Could not resolve walkthrough access.");
  });

  it("fails closed without exposing database details", async () => {
    const supabase = fakeSupabase({
      actorId: "user-1",
      walkthrough: null,
      walkthroughError: { message: "raw provider relation detail" },
    });

    await expect(
      resolveWalkthroughAccess({ supabase, walkthroughId: "walkthrough-1" }),
    ).rejects.toThrow("Could not resolve walkthrough access.");
  });
});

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

describe("resolveWalkthroughAccess for guest edit links", () => {
  function withGuestRole(supabase: WalkthroughAccessSupabase, role: string | null) {
    const rpc = vi.fn(async () => ({ data: role, error: null }));
    return { supabase: { ...supabase, rpc } as WalkthroughAccessSupabase, rpc };
  }

  it("lets a live guest read and write a personal walkthrough without managing", async () => {
    const { supabase, rpc } = withGuestRole(
      fakeSupabase({
        actorId: "user-guest",
        walkthrough: { id: "w-1", owner_id: "user-owner", organization_id: null },
      }),
      "editor",
    );
    await expect(resolveWalkthroughAccess({ supabase, walkthroughId: "w-1" })).resolves.toMatchObject({
      actorRole: "guest",
      canRead: true,
      canWrite: true,
      canManage: false,
    });
    expect(rpc).toHaveBeenCalledWith("current_user_walkthrough_guest_role", { p_walkthrough_id: "w-1" });
  });

  it("lets a live guest write a company walkthrough without managing", async () => {
    const { supabase } = withGuestRole(
      fakeSupabase({
        actorId: "user-guest",
        walkthrough: { id: "w-org", owner_id: "user-creator", organization_id: "org-1" },
        membership: null,
      }),
      "editor",
    );
    await expect(resolveWalkthroughAccess({ supabase, walkthroughId: "w-org" })).resolves.toMatchObject({
      actorRole: "guest",
      canWrite: true,
      canManage: false,
    });
  });

  it("gives nothing once the link has ended", async () => {
    const { supabase } = withGuestRole(
      fakeSupabase({
        actorId: "user-guest",
        walkthrough: { id: "w-1", owner_id: "user-owner", organization_id: null },
      }),
      null,
    );
    await expect(resolveWalkthroughAccess({ supabase, walkthroughId: "w-1" })).resolves.toMatchObject({
      actorRole: null,
      canRead: false,
      canWrite: false,
      canManage: false,
    });
  });

  it("never asks for a guest grant when the user is the owner or a member", async () => {
    const owner = withGuestRole(
      fakeSupabase({
        actorId: "user-owner",
        walkthrough: { id: "w-1", owner_id: "user-owner", organization_id: null },
      }),
      "editor",
    );
    await resolveWalkthroughAccess({ supabase: owner.supabase, walkthroughId: "w-1" });
    expect(owner.rpc).not.toHaveBeenCalled();
  });
});
