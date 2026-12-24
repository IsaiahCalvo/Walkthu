import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migration = readFileSync(
  join(repoRoot, "supabase/migrations/20261224162000_walkthru_kal_1001_document_lock.sql"),
  "utf8",
);
const databases: PGlite[] = [];
const W = "00000000-0000-4000-8000-000000000001";
const OTHER_W = "00000000-0000-4000-8000-000000000009";
const NODE = "00000000-0000-4000-8000-000000000002";
const TAKE = "00000000-0000-4000-8000-000000000003";
const OWNER = "00000000-0000-4000-8000-0000000000aa";
const MEMBER = "00000000-0000-4000-8000-0000000000bb";
const LONG_AGO = "2020-01-01T00:00:00Z";
const LOCKED = /This document is locked\./;

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

/** The app's tables in `app`, its private functions in `guard`. */
async function database(app: string, guard: string) {
  const db = new PGlite();
  databases.push(db);
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    ${app === "public" ? "" : `create schema ${app};`}
    create schema ${guard};
    create table auth.users (id uuid primary key);
    insert into auth.users values ('${OWNER}'), ('${MEMBER}');
    create function auth.uid() returns uuid language sql stable as
      $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
    create table ${app}.walkthroughs (id uuid primary key, owner_id uuid, name text,
      archived_at timestamptz, updated_at timestamptz not null default '${LONG_AGO}');
    create function ${guard}.old_updated_at() returns trigger language plpgsql as
      $$ begin new.updated_at = now(); return new; end $$;
    create trigger set_walkthroughs_updated_at before update on ${app}.walkthroughs
      for each row execute function ${guard}.old_updated_at();
    create table ${app}.nodes (id uuid primary key, walkthrough_id uuid, name text);
    create table ${app}.audio_recordings (id uuid primary key, walkthrough_id uuid, ended_at timestamptz, deleted_at timestamptz);
    insert into ${app}.walkthroughs (id, owner_id, name) values ('${W}', '${OWNER}', 'Lobby'), ('${OTHER_W}', '${OWNER}', 'Roof');
    insert into ${app}.nodes values ('${NODE}', '${W}', 'Camera');
    insert into ${app}.audio_recordings values ('${TAKE}', '${W}', null, null);
  `);
  await db.exec(migration);
  // The file can run twice.
  await db.exec(migration);
  const as = (sub: string | null, role = "authenticated") =>
    db.query("select set_config('request.jwt.claims', $1, false)", [sub ? JSON.stringify({ sub, role }) : ""]);
  const walk = async () =>
    (await db.query<{ name: string; updated_at: Date; archived_at: Date | null; locked_at: Date | null; locked_by: string | null; locked_label: string | null }>(
      `select * from ${app}.walkthroughs where id = '${W}'`,
    )).rows[0];
  const setLock = (on: boolean, label: string | null = null) =>
    db.query(`update ${app}.walkthroughs set locked_at = $1, locked_label = $2 where id = '${W}'`, [on ? LONG_AGO : null, label]);
  return { db, as, walk, setLock };
}

describe.each([["walkthru", "walkthru_private"], ["public", "private"]])("document lock in %s (KAL-1001)", (app, guard) => {
  it("lets only the owner lock and unlock, and records who and when", async () => {
    const { as, walk, setLock } = await database(app, guard);
    await as(MEMBER);
    await expect(setLock(true)).rejects.toThrow(/Only the document owner/);
    await as(OWNER);
    await setLock(true, "  Final v1 ");
    const locked = await walk();
    expect(locked.locked_by).toBe(OWNER);
    expect(locked.locked_label).toBe("Final v1");
    expect(locked.locked_at!.getFullYear()).toBeGreaterThan(2020);
    await as(MEMBER);
    await expect(setLock(false)).rejects.toThrow(/Only the document owner/);
    await as(OWNER);
    await setLock(false);
    expect(await walk()).toMatchObject({ locked_at: null, locked_by: null, locked_label: null });
  });

  it("refuses every change to a locked walkthrough, and takes them again once unlocked", async () => {
    const { db, as, walk, setLock } = await database(app, guard);
    await as(OWNER);
    await setLock(true);
    const changes = [
      `update ${app}.walkthroughs set name = 'Changed' where id = '${W}'`,
      `update ${app}.walkthroughs set archived_at = now() where id = '${W}'`,
      `update ${app}.walkthroughs set name = 'Changed', locked_at = null where id = '${W}'`,
      `insert into ${app}.nodes values (gen_random_uuid(), '${W}', 'New')`,
      `update ${app}.nodes set name = 'Changed' where id = '${NODE}'`,
      `update ${app}.nodes set walkthrough_id = '${OTHER_W}' where id = '${NODE}'`,
      `delete from ${app}.nodes where id = '${NODE}'`,
      `insert into ${app}.audio_recordings values (gen_random_uuid(), '${W}', null, null)`,
      `update ${app}.audio_recordings set deleted_at = now() where id = '${TAKE}'`,
    ];
    for (const sql of changes) await expect(db.exec(sql), sql).rejects.toThrow(LOCKED);
    // Another walkthrough is not touched by this one's lock.
    await db.exec(`insert into ${app}.nodes values (gen_random_uuid(), '${OTHER_W}', 'New')`);
    // A recording that was running still finishes.
    await db.exec(`update ${app}.audio_recordings set ended_at = now() where id = '${TAKE}'`);
    await as(OWNER, "service_role");
    await db.exec(`update ${app}.nodes set name = 'By a server job' where id = '${NODE}'`);
    await as(OWNER);
    await setLock(false);
    await db.exec(changes[0]);
    await db.exec(changes[4]);
    expect((await walk()).name).toBe("Changed");
  });

  it("keeps Last edited through Archive, Restore, Lock and Unlock, and moves it for an edit", async () => {
    const { db, as, walk, setLock } = await database(app, guard);
    await as(OWNER);
    const edited = async () => (await walk()).updated_at.toISOString();
    const before = await edited();
    await db.exec(`update ${app}.walkthroughs set archived_at = now() where id = '${W}'`);
    expect(await edited()).toBe(before);
    await setLock(true);
    await db.exec(`update ${app}.walkthroughs set archived_at = null where id = '${W}'`);
    await setLock(false);
    expect(await edited()).toBe(before);
    await db.exec(`update ${app}.walkthroughs set name = 'Edited' where id = '${W}'`);
    expect(await edited()).not.toBe(before);
  });
});
