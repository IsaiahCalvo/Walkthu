import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const migration = readFileSync(new URL(
  "../../../../../supabase/migrations/20261204010000_walkthru_invite_confirmed_email_and_r2_ns.sql",
  import.meta.url,
), "utf8");
const actor = "11111111-1111-4111-8111-111111111111";
const walk = "22222222-2222-4222-8222-222222222222";
const org = "33333333-3333-4333-8333-333333333333";

describe("confirmed invites and the separate Walkthru R2 cap", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
      insert into auth.users values ('${actor}', 'reader@example.com', null);
      create function auth.uid() returns uuid language sql as $$ select '${actor}'::uuid $$;
      create function auth.jwt() returns jsonb language sql as $$ select '{"email":"reader@example.com"}'::jsonb $$;
      create function public.r2_limits() returns table (max_bytes bigint, max_class_b bigint) language sql as $$ select 5000000000::bigint, 5000000::bigint $$;
      create schema private;
      create schema walkthru;
      create schema walkthru_private;
      grant usage on schema walkthru to service_role;
      create function walkthru.r2_reserve(bigint, bigint) returns boolean language plpgsql as $$
      begin return $2 <= (select max_class_b from public.r2_limits()); end;
      $$;
    `);
    for (const [app, helper] of [["public", "private"], ["walkthru", "walkthru_private"]]) {
      await db.exec(`
        create table ${app}.walkthroughs (id uuid primary key, deleted_at timestamptz);
        insert into ${app}.walkthroughs values ('${walk}', null);
        create table ${app}.walkthrough_shares (
          walkthrough_id uuid, invitee_user_id uuid, invitee_email text,
          expires_at timestamptz, revoked_at timestamptz, role text
        );
        insert into ${app}.walkthrough_shares values ('${walk}', null, 'READER@example.com', now() + interval '1 day', null, 'editor');
        create function ${helper}.current_user_has_active_walkthrough_share(p_walkthrough_id uuid)
          returns boolean language sql as $$ select true $$;
        create function ${app}.claim_my_walkthrough_shares() returns int language sql as $$ select 0 $$;
        create function ${app}.current_user_walkthrough_share_role(p_walkthrough_id uuid)
          returns text language sql as $$ select 'viewer'::text $$;
        create table ${app}.organization_members (
          organization_id uuid, user_id uuid, email text, role text check (role in ('owner', 'admin')),
          status text, joined_at timestamptz, removed_at timestamptz, updated_at timestamptz,
          unique (organization_id, user_id)
        );
        create table ${app}.organization_invites (
          token text primary key, organization_id uuid, invited_email text, role text, status text,
          expires_at timestamptz, accepted_by uuid, accepted_at timestamptz, updated_at timestamptz
        );
        insert into ${app}.organization_invites (token, organization_id, invited_email, role, status, expires_at)
        values
          ('good', '${org}', 'reader@example.com', 'admin', 'pending', now() + interval '1 day'),
          ('revoke', '${org}', 'reader@example.com', 'admin', 'revoked', now() + interval '1 day'),
          ('expired', '${org}', 'reader@example.com', 'admin', 'pending', now() - interval '1 day'),
          ('broken', '${org}', 'reader@example.com', 'member', 'pending', now() + interval '1 day');
      `);
    }
    await db.exec(migration);
    await db.exec(migration);
  }, 20_000);
  afterAll(async () => db?.close());

  it.each([["public", "private"], ["walkthru", "walkthru_private"]])(
    "checks the confirmed identity on the unclaimed %s read branch",
    async (app, helper) => {
      const access = async () => (await db.query(`
        select ${helper}.current_user_has_active_walkthrough_share($1) as readable,
          ${app}.current_user_walkthrough_share_role($1) as role
      `, [walk])).rows[0];
      await db.exec("update auth.users set email_confirmed_at = null");
      expect(await access()).toEqual({ readable: false, role: null });
      await db.exec("update auth.users set email_confirmed_at = now(), email = 'changed@example.com'");
      expect(await access()).toEqual({ readable: false, role: null });
      await db.exec("update auth.users set email = 'reader@example.com'");
      expect(await access()).toEqual({ readable: true, role: "viewer" });
      await db.query(`update ${app}.walkthrough_shares set invitee_user_id = $1, expires_at = now() - interval '1 day'`, [actor]);
      expect(await access()).toEqual({ readable: true, role: "editor" });
    },
  );

  it("accepts only a live invite for a confirmed user and rolls back a failed member insert", async () => {
    const accept = async (token: string) =>
      (await db.query("select walkthru.accept_organization_invite($1, $2) as accepted", [token, actor])).rows[0];
    await db.exec("update auth.users set email_confirmed_at = null");
    expect(await accept("good")).toEqual({ accepted: false });
    await db.exec("update auth.users set email_confirmed_at = now()");
    for (const token of ["revoke", "expired"]) {
      expect(await accept(token)).toEqual({ accepted: false });
    }
    await expect(accept("broken")).rejects.toMatchObject({ code: "23514" });
    expect((await db.query("select status, accepted_by from walkthru.organization_invites where token = 'broken'")).rows)
      .toEqual([{ status: "pending", accepted_by: null }]);
    expect((await db.query("select user_id from walkthru.organization_members")).rows).toEqual([]);
    expect(await accept("good")).toEqual({ accepted: true });
    expect(await accept("good")).toEqual({ accepted: false });
    expect((await db.query("select user_id, role, status from walkthru.organization_members")).rows)
      .toEqual([{ user_id: actor, role: "admin", status: "active" }]);
    await db.exec("set role authenticated");
    try {
      await expect(db.query("select public.accept_organization_invite($1, $2)", ["good", actor]))
        .rejects.toMatchObject({ code: "42501" });
    } finally {
      await db.exec("reset role");
    }
  });

  it("keeps Survey's 5 GB function and routes the Walkthru ledger to its own limits", async () => {
    expect((await db.query(`
      select
        (select max_bytes from public.r2_limits())::text as survey,
        (select max_bytes from walkthru.r2_limits())::text as walkthru,
        (select max_class_a from walkthru.r2_limits())::text as class_a,
        (select max_class_b from walkthru.r2_limits())::text as class_b,
        walkthru.r2_reserve(0, 1500001) as over_budget
    `)).rows).toEqual([{
      survey: "5000000000", walkthru: "1500000000", class_a: "150000", class_b: "1500000", over_budget: false,
    }]);
  });
});
