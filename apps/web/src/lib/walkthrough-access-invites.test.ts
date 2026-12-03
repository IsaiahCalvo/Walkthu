// Email invites (#645): an Editor invite writes, a Viewer invite only reads,
// neither manages, and a failed lookup never blocks other access.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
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

describe("standalone walkthrough invite migration", () => {
  it("lets the confirmed recipient claim only their live, open invite through the share guard", async () => {
    const owner = "11111111-1111-4111-8111-111111111111";
    const invitee = "22222222-2222-4222-8222-222222222222";
    const unconfirmed = "33333333-3333-4333-8333-333333333333";
    const walk = "44444444-4444-4444-8444-444444444444";
    const deletedWalk = "55555555-5555-4555-8555-555555555555";
    const legacyWalk = "66666666-6666-4666-8666-666666666666";
    const repo = new URL("../../../../", import.meta.url);
    const read = (path: string) => readFileSync(new URL(path, repo), "utf8");
    const sql = read("supabase/migrations/20261203060000_walkthrough_invites.sql");
    const canonical = read(
      "supabase/migrations/20260714060852_kal_187_canonical_org_walkthrough_access.sql",
    );
    const policies = read(
      "supabase/migrations/20260714150933_kal_326_consolidate_rls_performance_policies.sql",
    );
    const initialSchema = read("supabase/migrations/20260425153252_phase1_capture_schema.sql");
    const guard = canonical.match(
      /create or replace function private\.enforce_share_owner_owns_walkthrough\(\)[\s\S]+?\$\$;/,
    )?.[0];
    const sharePolicies = policies.match(
      /create policy walkthrough_shares_canonical_read[\s\S]+?create policy walkthrough_shares_canonical_delete[\s\S]+?;/,
    )?.[0];
    const updatedAt = initialSchema.match(
      /create or replace function app_private\.set_updated_at\(\)[\s\S]+?\$\$;/,
    )?.[0];
    expect(guard).toBeDefined();
    expect(sharePolicies).toBeDefined();
    expect(updatedAt).toBeDefined();

    const db = new PGlite();
    try {
      await db.exec(read("apps/web/src/test/audio-rollout-postgres-baseline.sql"));
      await db.exec(read("apps/web/src/test/walkthrough-authorization-postgres-baseline.sql"));
      await db.exec(`
        create schema app_private;
        create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
        create table public.walkthrough_guest_links (id uuid, walkthrough_id uuid, revoked_at timestamptz, expires_at timestamptz);
        create table public.walkthrough_guests (user_id uuid, walkthrough_id uuid, link_id uuid);
        create table private.walkthrough_upload_scaffolds (walkthrough_id uuid, status text);
        create function private.user_has_live_guest_grant(uuid, uuid) returns boolean
          language sql as $$ select false $$;
        create function private.is_trusted_audio_server_request() returns boolean
          language sql security definer as $$
            select current_setting('request.jwt.claim.role', true) is distinct from 'authenticated'
          $$;
        create function private.user_can_manage_walkthrough(uuid, uuid) returns boolean
          language sql security definer as $$
            select exists (select 1 from public.walkthroughs where owner_id = $1 and id = $2 and deleted_at is null)
          $$;
        create function private.current_user_can_manage_walkthrough(uuid) returns boolean
          language sql security definer as $$ select private.user_can_manage_walkthrough(auth.uid(), $1) $$;
        ${guard}
        ${updatedAt}
        create trigger set_walkthrough_shares_updated_at before update on public.walkthrough_shares
          for each row execute function app_private.set_updated_at();
        drop policy walkthrough_shares_owner_all on public.walkthrough_shares;
        drop policy walkthrough_shares_invitee_select on public.walkthrough_shares;
        ${sharePolicies}
        insert into auth.users values
          ('${owner}', 'owner@example.com', now()),
          ('${invitee}', 'invited@example.com', now()),
          ('${unconfirmed}', 'pending@example.com', null);
        insert into public.walkthroughs (id, owner_id, client_id, deleted_at) values
          ('${walk}', '${owner}', 'test', null),
          ('${deletedWalk}', '${owner}', 'deleted', now()),
          ('${legacyWalk}', '${owner}', 'legacy', null);
      `);
      await db.exec(sql);
      await db.exec(sql);
      await db.exec(`
        insert into public.walkthrough_shares (walkthrough_id, owner_id, invitee_email, role, expires_at, revoked_at, invitee_user_id) values
          ('${walk}', '${owner}', 'Invited@Example.com', 'editor', now() + interval '7 days', null, null),
          ('${walk}', '${owner}', 'invited@example.com', 'viewer', now() - interval '1 day', null, null),
          ('${walk}', '${owner}', 'INVITED@example.com', 'viewer', now() + interval '7 days', now(), null),
          ('${walk}', '${owner}', 'pending@example.com', 'editor', now() + interval '7 days', null, null),
          ('${deletedWalk}', '${owner}', 'invited@example.com', 'editor', now() + interval '7 days', null, null),
          ('${legacyWalk}', '${owner}', 'invited@example.com', 'viewer', now() - interval '1 day', null, '${invitee}');
      `);

      const as = (id: string, email: string, query: string) => db.transaction(async (tx) => {
        await tx.query(
          `select set_config('request.jwt.claim.sub', $1, true),
                  set_config('request.jwt.claim.email', $2, true),
                  set_config('request.jwt.claim.role', 'authenticated', true)`,
          [id, email],
        );
        await tx.exec("set local role authenticated");
        return tx.query(query);
      });
      const claim = "select public.claim_my_walkthrough_shares() as count";
      const ownInvite = "invitee_email = 'Invited@Example.com'";
      const shareFields = `
        select to_jsonb(s) - array['invitee_user_id', 'accepted_at', 'updated_at'] as fields
        from public.walkthrough_shares s where ${ownInvite}
      `;
      const beforeClaim = await db.query(shareFields);
      const visible = await as(invitee, "invited@example.com", `
        select id from public.walkthrough_shares where ${ownInvite}
      `);
      expect(visible.rows).toHaveLength(1);
      expect((await as(invitee, "invited@example.com", `
        update public.walkthrough_shares set invitee_user_id = '${invitee}', accepted_at = now()
        where ${ownInvite} returning id
      `)).rows).toEqual([]);
      expect((await as(owner, "invited@example.com", claim)).rows).toEqual([{ count: 0 }]);
      expect((await as(unconfirmed, "pending@example.com", claim)).rows).toEqual([{ count: 0 }]);

      await db.exec(`insert into private.walkthrough_upload_scaffolds values ('${walk}', 'pending')`);
      await expect(as(invitee, "invited@example.com", claim)).rejects.toThrow(
        "pending upload scaffold is server-managed",
      );
      await db.exec("delete from private.walkthrough_upload_scaffolds");

      expect((await as(invitee, "invited@example.com", claim)).rows).toEqual([{ count: 1 }]);
      expect((await as(invitee, "invited@example.com", claim)).rows).toEqual([{ count: 0 }]);
      expect((await db.query(shareFields)).rows).toEqual(beforeClaim.rows);
      const accepted = await db.query(`
        select invitee_user_id from public.walkthrough_shares where accepted_at is not null
      `);
      expect(accepted.rows).toEqual([{ invitee_user_id: invitee }]);
      await expect(as(owner, "owner@example.com", `
        update public.walkthrough_shares set owner_id = '${invitee}' where ${ownInvite}
      `)).rejects.toThrow("share identity is immutable");
      expect((await as(owner, "owner@example.com", `
        update public.walkthrough_shares set role = 'viewer' where ${ownInvite} returning role
      `)).rows).toEqual([{ role: "viewer" }]);
    } finally {
      await db.close();
    }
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

