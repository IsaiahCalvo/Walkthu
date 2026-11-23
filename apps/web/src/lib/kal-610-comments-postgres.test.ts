import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migration = readFileSync(
  join(repoRoot, "supabase/migrations/20261116070000_kal_610_annotation_comments.sql"),
  "utf8",
);
const databases: PGlite[] = [];
const W = "00000000-0000-4000-8000-000000000001";
const F = "00000000-0000-4000-8000-000000000002";
const OTHER_W = "00000000-0000-4000-8000-000000000009";
const OTHER_F = "00000000-0000-4000-8000-000000000003";
const OWNER = "00000000-0000-4000-8000-0000000000aa";
const GUEST = "00000000-0000-4000-8000-0000000000bb";
const STRANGER = "00000000-0000-4000-8000-0000000000cc";

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

// Stand-ins for Supabase's auth schema and Walkthru's access checks: the
// signed-in person and what they may do sit in private.who.
async function database() {
  const db = new PGlite();
  databases.push(db);
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema private;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
    insert into auth.users values ('${OWNER}', 'owner@example.com', '{"full_name":"Olive Owner"}'),
      ('${GUEST}', 'guest@example.com', '{}'), ('${STRANGER}', 'x@example.com', '{}');
    create table private.who (uid uuid, can_read boolean, can_write boolean, can_manage boolean);
    insert into private.who values ('${OWNER}', true, true, true);
    create function auth.uid() returns uuid language sql stable as $$ select uid from private.who $$;
    create function private.current_user_can_read_walkthrough(p uuid) returns boolean language sql stable as $$ select can_read from private.who $$;
    create function private.current_user_can_write_walkthrough(p uuid) returns boolean language sql stable as $$ select can_write from private.who $$;
    create function private.current_user_can_manage_walkthrough(p uuid) returns boolean language sql stable as $$ select can_manage from private.who $$;
    create table public.walkthroughs (id uuid primary key, owner_id uuid, organization_id uuid, deleted_at timestamptz, name text);
    insert into public.walkthroughs values ('${W}', '${OWNER}', null, null, 'Collier'), ('${OTHER_W}', '${OWNER}', null, null, 'Other');
    create table public.floors (id uuid primary key, walkthrough_id uuid);
    insert into public.floors values ('${F}', '${W}'), ('${OTHER_F}', '${OTHER_W}');
    create table public.organization_members (organization_id uuid, user_id uuid, status text);
    create table public.walkthrough_shares (walkthrough_id uuid, invitee_user_id uuid, revoked_at timestamptz);
    insert into public.walkthrough_shares values ('${W}', '${GUEST}', null);
    create table public.profiles (id uuid primary key, display_name text);
  `);
  await db.exec(migration);
  const as = (uid: string, can: { read?: boolean; write?: boolean; manage?: boolean } = {}) =>
    db.query("update private.who set uid = $1, can_read = $2, can_write = $3, can_manage = $4", [
      uid,
      can.read ?? true,
      can.write ?? true,
      can.manage ?? false,
    ]);
  const add = async (args: { body: string; thread?: string | null; mark?: string | null; floor?: string; page?: number; mentions?: string[]; id?: string }) =>
    (
      await db.query<Record<string, unknown>>(
        "select * from public.add_annotation_comment($1, $2, $3, $4, $5, $6, $7::uuid[], $8)",
        [W, args.floor ?? F, args.page ?? 0, args.body, args.mark ?? null, args.thread ?? null, args.mentions ?? [], args.id ?? null],
      )
    ).rows[0]!;
  return { db, as, add };
}

describe("KAL-610 comments in the database", () => {
  it("posts threads and replies, keeps only members' mentions, and is idempotent", async () => {
    const { add } = await database();
    const mark = "11111111-1111-4111-8111-111111111111";
    const root = await add({ body: "  Check this ", mark, mentions: [GUEST, STRANGER] });
    expect(root).toMatchObject({ body: "Check this", annotation_id: mark, author_id: OWNER, mentions: [GUEST] });
    const reply = await add({ body: "Done", thread: root.id as string, floor: OTHER_F, page: 9 });
    // A reply takes its thread's place, whatever the caller says.
    expect(reply).toMatchObject({ thread_id: root.id, annotation_id: mark, floor_id: F, page_index: 0 });
    const id = "22222222-2222-4222-8222-222222222222";
    const first = await add({ body: "Once", id });
    const again = await add({ body: "Once", id });
    expect(again.id).toBe(first.id);
    await expect(add({ body: "x", thread: reply.id as string })).rejects.toThrow(/Thread not found/);
    await expect(add({ body: "x", floor: OTHER_F })).rejects.toThrow(/page is needed/);
    await expect(add({ body: "   " })).rejects.toThrow(/1 to 4000/);
  });

  it("keeps PDF object threads on the right asset and page across reads, retries and replies", async () => {
    const { db, as, add } = await database();
    const asset = "00000000-0000-4000-8000-000000000042";
    await db.exec(`
      alter table public.floors add column active_asset_id uuid, add column deleted_at timestamptz;
      update public.floors set active_asset_id = '${asset}' where id = '${F}';
      create table public.floor_assets (id uuid, floor_id uuid, walkthrough_id uuid, source_asset_id uuid, format text, deleted_at timestamptz);
      insert into public.floor_assets values ('${asset}','${F}','${W}',null,'pdf',null);`);
    await db.exec(readFileSync(join(repoRoot, "supabase/migrations/20261120002000_imported_shape_comments.sql"), "utf8"));
    const anchor = { assetId: asset, sourceAssetId: asset, sourceId: "8R", subtype: "Square" };
    const post = async (id: string | null, page = 0, mark = anchor, floor = F) =>
      (await db.query<Record<string, unknown>>(
        "select * from public.add_imported_shape_comment($1,$2,$3,'Hello',$4::jsonb,$5::uuid[],$6)",
        [W, floor, page, JSON.stringify(mark), [GUEST, STRANGER], id],
      )).rows[0]!;
    const id = "00000000-0000-4000-8000-000000000051";
    const root = await post(id);
    expect(root).toMatchObject({ id, annotation_id: null, thread_id: null, imported_mark: anchor, mentions: [GUEST] });
    expect((await post(id)).id).toEqual(id);
    expect((await post(null)).thread_id).toEqual(id);
    expect((await post(null, 1)).thread_id).toBeNull();
    expect((await post(null, 0, { ...anchor, sourceId: "10R", subtype: "Circle" })).thread_id).toBeNull();
    const normal = await add({ body: "Sheet note" });
    await expect(post(normal.id as string)).rejects.toThrow(/Comment not found/);
    await expect(post(id, 1)).rejects.toThrow(/Comment not found/);
    await expect(post(null, 0, { ...anchor, sourceAssetId: OTHER_F })).rejects.toThrow(/PDF not found/);
    await expect(post(null, 0, anchor, OTHER_F)).rejects.toThrow(/PDF not found/);
    await as(GUEST, { write: false });
    await expect(post(null)).rejects.toThrow(/Walkthrough not found/);
  });

  it("lets only authors edit, authors or managers delete, and editors resolve", async () => {
    const { db, as, add } = await database();
    const root = await add({ body: "Mine" });
    await as(GUEST);
    await expect(db.query("select public.edit_annotation_comment($1, 'Hacked')", [root.id])).rejects.toThrow(/not found/);
    await expect(db.query("select public.delete_annotation_comment($1)", [root.id])).rejects.toThrow(/not found/);
    const resolved = await db.query<{ r: { resolved_by: string } }>(
      "select to_jsonb(public.set_annotation_comment_resolved($1, true)) as r",
      [root.id],
    );
    expect(resolved.rows[0]!.r.resolved_by).toBe(GUEST);
    await as(GUEST, { write: false });
    await expect(add({ body: "Read only" })).rejects.toThrow(/not found/);
    await as(STRANGER, { manage: true });
    const gone = await db.query<{ r: { body: string; deleted_at: string } }>(
      "select to_jsonb(public.delete_annotation_comment($1)) as r",
      [root.id],
    );
    expect(gone.rows[0]!.r).toMatchObject({ body: "" });
    expect(gone.rows[0]!.r.deleted_at).toBeTruthy();
  });

  it("hands the author the mentioned people's emails once", async () => {
    const { db, as, add } = await database();
    const root = await add({ body: "See @guest", mentions: [GUEST] });
    const claim = () => db.query<{ email: string; walkthrough_name: string; author_name: string }>(
      "select * from public.claim_annotation_comment_mentions($1)",
      [root.id],
    );
    await as(GUEST);
    expect((await claim()).rows).toEqual([]);
    await as(OWNER);
    const first = await claim();
    expect(first.rows).toEqual([expect.objectContaining({ email: "guest@example.com", walkthrough_name: "Collier", author_name: "Olive Owner" })]);
    expect((await claim()).rows).toEqual([]);
  });

  it("lists the people on the walkthrough", async () => {
    const { db } = await database();
    const people = await db.query<{ user_id: string; name: string | null }>(
      "select * from public.annotation_comment_people($1)",
      [W],
    );
    expect(people.rows.map((row) => row.user_id).sort()).toEqual([OWNER, GUEST].sort());
    expect(people.rows.find((row) => row.user_id === OWNER)!.name).toBe("Olive Owner");
  });

  it("gives no direct write access", async () => {
    const { db } = await database();
    const grants = await db.query<{ privilege_type: string }>(
      "select privilege_type from information_schema.role_table_grants where table_name = 'annotation_comments' and grantee = 'authenticated'",
    );
    expect(grants.rows.map((row) => row.privilege_type)).toEqual(["SELECT"]);
  });
});
