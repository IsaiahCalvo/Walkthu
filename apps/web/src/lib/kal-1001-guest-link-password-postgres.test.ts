import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The password on a guest link, on a small stand-in for the Walkthru database:
// the two link tables and the helpers the migration reads. In both schemas,
// since production's is walkthru.
const migrations = join(dirname(fileURLToPath(import.meta.url)), "../../../..", "supabase/migrations");
const read = (name: string) => readFileSync(join(migrations, name), "utf8");
const migration = read("20261224110000_kal_1001_guest_link_password.sql");
const capMigration = read("20261204030100_guest_link_redemption_cap.sql");

const OWNER = "00000000-0000-4000-8000-00000000000a";
const GUEST = "00000000-0000-4000-8000-00000000000d";
const STRANGER = "00000000-0000-4000-8000-00000000000e";
const W1 = "00000000-0000-4000-8000-000000000001";
const VIEW_LINK = "00000000-0000-4000-8000-0000000000b1";
const VIEW_TOKEN = "view-token";

describe.each([["public", "private"], ["walkthru", "walkthru_private"]])("a guest link's password in %s", (S, P) => {
  let db: PGlite;
  let edit = { id: "", token: "" };

  const as = (user: string, anonymous = false) =>
    db.query("select set_config('t.uid', $1, false), set_config('t.jwt', $2, false)", [user, JSON.stringify({ is_anonymous: anonymous })]);
  const value = async <T>(sql: string, params: unknown[] = []) =>
    Object.values((await db.query<Record<string, unknown>>(sql, params)).rows[0]!)[0] as T;
  const open = (password: string | null = null, pass: string | null = null, visitor = "v1") =>
    value<{ status: string; pass?: string }>(`select ${S}.open_share_link($1, $2, $3, $4)`, [VIEW_TOKEN, password, pass, visitor]);
  const join = (password: string | null = null) =>
    value<{ status: string; walkthrough_id?: string }>(`select ${S}.redeem_walkthrough_guest_link_checked($1, 'Gus', $2)`, [edit.token, password]);

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      do $r$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; create role authenticated nologin; create role service_role nologin; end if; end $r$;
      create schema auth; create schema ${P}; create schema extensions; ${S === "public" ? "" : `create schema ${S};`}
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('t.jwt', true), ''), '{}')::jsonb $$;
      grant usage on schema ${S}, ${P}, auth to anon, authenticated, service_role;
      create table ${S}.walkthroughs (id uuid primary key, name text, owner_id uuid);
      create table ${S}.profiles (id uuid primary key, display_name text, updated_at timestamptz);
      create table ${S}.share_links (id uuid primary key, walkthrough_id uuid, token_hash text, revoked_at timestamptz, expires_at timestamptz);
      create table ${S}.walkthrough_guest_links (id uuid primary key default gen_random_uuid(), walkthrough_id uuid, created_by uuid, role text, token_hash text, expires_at timestamptz, revoked_at timestamptz, created_at timestamptz default now(), last_used_at timestamptz, use_count integer default 0);
      create table ${S}.walkthrough_guests (link_id uuid, walkthrough_id uuid, user_id uuid, display_name text, unique (link_id, user_id));
      create function ${P}.is_guest_session() returns boolean language sql stable as $$ select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) $$;
      create function ${P}.current_user_can_manage_walkthrough(p uuid) returns boolean language sql as $$ select exists (select 1 from ${S}.walkthroughs w where w.id = p and w.owner_id = auth.uid()) $$;
      insert into ${S}.walkthroughs values ('${W1}', 'W1', '${OWNER}');
      insert into ${S}.share_links values ('${VIEW_LINK}', '${W1}', '${createHash("sha256").update(VIEW_TOKEN).digest("hex")}', null, now() + interval '1 day');
    `);
    await db.exec(capMigration);
    await db.exec(migration);
    await db.exec(migration); // a second run changes nothing
    await as(OWNER);
    edit = (await db.query<{ id: string; token: string }>(`select id, token from ${S}.create_walkthrough_guest_link('${W1}', '1 day')`)).rows[0]!;
  }, 30_000);
  afterAll(() => db.close());

  it("changes nothing for a link with no password", async () => {
    expect(await open()).toEqual({ status: "ok" });
    expect((await db.query(`select * from ${S}.walkthrough_links_with_password('${W1}')`)).rows).toHaveLength(0);
  });

  it("is set only by someone who can share the walk, and no one can read it", async () => {
    const set = (id: string, password: string) => db.query(`select ${S}.set_walkthrough_link_password($1, $2)`, [id, password]);
    await as(STRANGER);
    await expect(set(VIEW_LINK, "open sesame")).rejects.toThrow("Link not found");
    await as(OWNER, true);
    await expect(set(VIEW_LINK, "open sesame")).rejects.toThrow("Not allowed");
    await as(OWNER);
    await expect(set(VIEW_LINK, "abc")).rejects.toThrow("4 to 128");
    await set(VIEW_LINK, "open sesame");
    await set(edit.id, "open sesame");
    expect((await db.query(`select * from ${S}.walkthrough_links_with_password('${W1}')`)).rows).toHaveLength(2);
    const kept = (await db.query<Record<string, string>>(`select * from ${S}.walkthrough_link_passwords`)).rows;
    expect(JSON.stringify(kept)).not.toContain("sesame");
    expect(kept[0]!.password_hash).not.toBe(kept[1]!.password_hash);
    await as(STRANGER);
    expect((await db.query(`select * from ${S}.walkthrough_links_with_password('${W1}')`)).rows).toHaveLength(0);
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await expect(db.query(`select * from ${S}.walkthrough_link_passwords`)).rejects.toThrow("permission denied");
      await expect(open("open sesame")).rejects.toThrow("permission denied");
      await db.exec("reset role");
    }
  });

  it("opens a view link with the password, then with the proof it gave", async () => {
    expect(await open()).toEqual({ status: "password" });
    expect(await open(null, "0".repeat(64))).toEqual({ status: "password" });
    expect(await open("nope")).toEqual({ status: "wrong" });
    const right = await open("open sesame");
    expect(right).toEqual({ status: "ok", pass: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect((await open(null, right.pass!)).status).toBe("ok");
    // A new password ends the old proof.
    await as(OWNER);
    await db.query(`select ${S}.set_walkthrough_link_password($1, 'another one')`, [VIEW_LINK]);
    expect((await open(null, right.pass!)).status).toBe("password");
  });

  it("locks after five wrong tries by one visitor, and 20 by everyone", async () => {
    for (let n = 0; n < 5; n += 1) expect((await open("nope", null, "v2")).status).toBe("wrong");
    expect((await open("another one", null, "v2")).status).toBe("locked");
    expect((await open("another one", null, "v3")).status).toBe("ok");
    for (let n = 0; n < 15; n += 1) await open("nope", null, `w${n}`);
    expect((await open("another one", null, "v3")).status).toBe("locked");
    await db.exec(`update ${S}.walkthrough_link_password_attempts set at = now() - interval '16 minutes'`);
    expect((await open("another one", null, "v2")).status).toBe("ok");
  });

  it("asks an edit guest once, and the old call can't skip it", async () => {
    await as(GUEST, true);
    expect(await join()).toEqual({ status: "password" });
    expect(await join("nope")).toEqual({ status: "wrong" });
    await expect(db.query(`select * from ${S}.redeem_walkthrough_guest_link($1, 'Gus')`, [edit.token])).rejects.toThrow("needs a password");
    expect(await value<number>(`select count(*)::int from ${S}.walkthrough_guests`)).toBe(0);
    expect(await join("open sesame")).toMatchObject({ status: "ok", walkthrough_id: W1, walkthrough_name: "W1", role: "editor" });
    expect((await join()).status).toBe("ok");
    expect((await db.query(`select * from ${S}.redeem_walkthrough_guest_link($1, 'Gus')`, [edit.token])).rows).toHaveLength(1);
    // "Anyone with this link": a second person joins too, up to the link's limit (50).
    await as(STRANGER);
    expect(await value<number>(`select max_guests from ${S}.walkthrough_guest_links where id = '${edit.id}'`)).toBe(50);
    await db.exec(`update ${S}.walkthrough_guest_links set max_guests = 1`);
    await expect(join("open sesame")).rejects.toThrow("full");
    await db.exec(`update ${S}.walkthrough_guest_links set max_guests = 50`);
    expect((await join("open sesame")).status).toBe("ok");
    await expect(db.query(`select ${S}.redeem_walkthrough_guest_link_checked('nope', 'Sam', null)`)).rejects.toThrow("has ended");
  });

  it("clearing the password opens the link again", async () => {
    await as(OWNER);
    await db.query(`select ${S}.set_walkthrough_link_password($1, '')`, [VIEW_LINK]);
    expect(await open()).toEqual({ status: "ok" });
  });
});
