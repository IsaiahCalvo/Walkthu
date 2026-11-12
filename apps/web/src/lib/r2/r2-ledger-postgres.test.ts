import { afterEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../../..");
const migrationSql = readFileSync(
  join(repoRoot, "supabase/migrations/20261112180000_kal_547_r2_read_copies.sql"),
  "utf8",
);
const rollbackSql = readFileSync(
  join(repoRoot, "supabase/contract/20261112180000_rollback_kal_547_r2_read_copies.sql"),
  "utf8",
);

// Just enough of Supabase for the migration: its roles and storage.objects.
const baseline = `
  create role anon; create role authenticated; create role service_role;
  create schema storage;
  create table storage.objects (
    id bigserial primary key,
    bucket_id text not null,
    name text not null,
    metadata jsonb
  );
`;

const databases: PGlite[] = [];
vi.setConfig({ testTimeout: 20_000 });
afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.close()));
});

async function migrated() {
  const db = new PGlite();
  databases.push(db);
  await db.exec(baseline);
  await db.exec(migrationSql);
  return db;
}

const one = async <T>(db: PGlite, query: string) =>
  (await db.query<T>(query)).rows[0];

describe("KAL-547 R2 copy ledger", () => {
  it("reports a copy as ready only while its ETag and size match Storage", async () => {
    const db = await migrated();
    await db.exec(`
      insert into storage.objects (bucket_id, name, metadata) values
        ('walkthrough-assets', 'w/a.m4a', '{"eTag":"\\"v1\\"","size":5}'),
        ('walkthrough-assets', 'w/b.pdf', '{"eTag":"\\"v2\\"","size":9}');
    `);
    expect(await one(db, `select public.r2_claim_copy('w/a.m4a', 5, 1) as ok`)).toEqual({ ok: true });
    // A second server may not copy the same file while the first claim is live.
    expect(await one(db, `select public.r2_claim_copy('w/a.m4a', 5, 1) as ok`)).toEqual({ ok: false });
    await db.exec(`select public.r2_finish_copy('w/a.m4a', true, 'v1', 5)`);

    const rows = (
      await db.query<{ path: string; storage_etag: string; copy_ready: boolean; copy_claimed: boolean }>(
        `select path, storage_etag, copy_ready, copy_claimed
           from public.r2_read_status(array['w/a.m4a','w/b.pdf','w/gone.pdf']) order by path`,
      )
    ).rows;
    expect(rows).toEqual([
      { path: "w/a.m4a", storage_etag: "v1", copy_ready: true, copy_claimed: false },
      { path: "w/b.pdf", storage_etag: "v2", copy_ready: false, copy_claimed: false },
      { path: "w/gone.pdf", storage_etag: null, copy_ready: false, copy_claimed: false },
    ]);

    // Rewritten in place: the old copy is no longer served.
    await db.exec(`update storage.objects set metadata = '{"eTag":"\\"v3\\"","size":5}' where name = 'w/a.m4a'`);
    expect(
      await one(db, `select copy_ready from public.r2_read_status(array['w/a.m4a'])`),
    ).toEqual({ copy_ready: false });
  });

  it("does not treat a replacement claim as a ready copy", async () => {
    const db = await migrated();
    await db.exec(`
      insert into storage.objects (bucket_id, name, metadata) values
        ('walkthrough-assets', 'w/a.m4a', '{"eTag":"\\"v1\\"","size":5}');
      select public.r2_claim_copy('w/a.m4a', 5, 1);
      select public.r2_finish_copy('w/a.m4a', true, 'v1', 3);
    `);
    expect(
      await one(db, `select src_etag, size from public.r2_object_copies`),
    ).toEqual({ src_etag: "v1", size: 3 });
    expect(
      await one(db, `select copy_ready from public.r2_read_status(array['w/a.m4a'])`),
    ).toEqual({ copy_ready: false });

    await db.exec(`select public.r2_claim_copy('w/a.m4a', 5, 1)`);
    expect(
      await one(db, `select src_etag, size from public.r2_object_copies`),
    ).toEqual({ src_etag: null, size: 5 });
    expect(
      await one(
        db,
        `select copy_ready, copy_claimed from public.r2_read_status(array['w/a.m4a'])`,
      ),
    ).toEqual({ copy_ready: false, copy_claimed: true });

    await db.exec(`select public.r2_finish_copy('w/a.m4a', false, null, 5)`);
    expect(
      await one(
        db,
        `select src_etag, copied_at is not null as kept from public.r2_object_copies`,
      ),
    ).toEqual({ src_etag: null, kept: true });
    expect(
      await one(db, `select copy_ready from public.r2_read_status(array['w/a.m4a'])`),
    ).toEqual({ copy_ready: false });
  });

  it("gives back a failed first copy's bytes", async () => {
    const db = await migrated();
    await db.exec(`select public.r2_claim_copy('w/a.m4a', 5, 1)`);
    await db.exec(`select public.r2_finish_copy('w/a.m4a', false, null, 5)`);
    expect(await one(db, `select count(*)::int as n from public.r2_object_copies`)).toEqual({ n: 0 });
  });

  it("refuses past 80% of the free tier", async () => {
    const db = await migrated();
    expect(await one(db, `select public.r2_claim_copy('w/big.pdf', 8000000001, 1) as ok`)).toEqual({ ok: false });
    expect(await one(db, `select public.r2_claim_copy('w/ok.pdf', 7999999999, 1) as ok`)).toEqual({ ok: true });
    expect(await one(db, `select public.r2_claim_copy('w/more.pdf', 2, 1) as ok`)).toEqual({ ok: false });

    expect(await one(db, `select public.r2_reserve(0, 8000000) as ok`)).toEqual({ ok: true });
    expect(await one(db, `select public.r2_reserve(0, 1) as ok`)).toEqual({ ok: false });
    expect(await one(db, `select public.r2_reserve(0, -1) as ok`)).toEqual({ ok: true });
    expect(await one(db, `select public.r2_reserve(0, 1) as ok`)).toEqual({ ok: true });
    // One write was used by the claim above.
    expect(await one(db, `select public.r2_reserve(799999, 0) as ok`)).toEqual({ ok: true });
    expect(await one(db, `select public.r2_reserve(1, 0) as ok`)).toEqual({ ok: false });
    // Reads made 31+ days ago no longer count.
    await db.exec(`update public.r2_usage_daily set day = day - 31`);
    expect(await one(db, `select public.r2_reserve(0, 1) as ok`)).toEqual({ ok: true });
  });

  it("queues the copy of a deleted or moved object for removal, and nothing else", async () => {
    const db = await migrated();
    await db.exec(`
      insert into storage.objects (bucket_id, name, metadata) values
        ('walkthrough-assets', 'w/a.m4a', '{}'),
        ('walkthrough-assets', 'w/b.pdf', '{}'),
        ('walkthrough-assets', 'w/no-copy.pdf', '{}'),
        ('other', 'w/a.m4a', '{}');
      select public.r2_claim_copy('w/a.m4a', 1, 1);
      select public.r2_claim_copy('w/b.pdf', 1, 1);
      update storage.objects set metadata = '{"eTag":"x"}' where name = 'w/b.pdf';
      delete from storage.objects where bucket_id = 'other';
      delete from storage.objects where name = 'w/no-copy.pdf';
    `);
    expect((await db.query(`select path from public.r2_object_deletes`)).rows).toEqual([]);
    await db.exec(`
      delete from storage.objects where name = 'w/a.m4a';
      update storage.objects set name = 'w/moved.pdf' where name = 'w/b.pdf';
    `);
    expect(
      (await db.query(`select path from public.r2_object_deletes order by path`)).rows,
    ).toEqual([{ path: "w/a.m4a" }, { path: "w/b.pdf" }]);
  });

  it("keeps everything service_role only and rolls back cleanly", async () => {
    const db = await migrated();
    for (const role of ["anon", "authenticated"]) {
      await expect(
        db.exec(`set role ${role}; select public.r2_reserve(0, 1);`),
      ).rejects.toThrow(/permission denied/);
      await db.exec(`reset role`);
    }
    await db.exec(rollbackSql);
    expect(
      await one(db, `select to_regclass('public.r2_object_copies') as t`),
    ).toEqual({ t: null });
  });
});
