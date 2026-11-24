import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (path: string) => readFileSync(join(repoRoot, path), "utf8");
const baselineSql = read("apps/web/src/test/audio-rollout-postgres-baseline.sql");
const migrationSql = read(
  "supabase/migrations/20261124000000_multi_device_recording.sql",
);

const OWNER = "11111111-1111-4111-8111-111111111111";
const WALKTHROUGH = "44444444-4444-4444-8444-444444444444";

const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

async function createDatabase() {
  const database = new PGlite();
  databases.push(database);
  await database.exec(baselineSql);
  await database.exec(`
    create unique index audio_recordings_one_active_per_walkthrough_idx
      on public.audio_recordings(walkthrough_id)
      where deleted_at is null and ended_at is null;
  `);
  await database.exec(migrationSql);
  return database;
}

let next = 0;
async function openRecording(db: PGlite, deviceId: string | null) {
  next += 1;
  const id = `77777777-7777-4777-8777-${String(next).padStart(12, "0")}`;
  await db.query(
    `insert into public.audio_recordings(
       id, owner_id, walkthrough_id, client_id, started_at, device_id
     ) values ($1::uuid, $2, $3, $1::text, now(), $4)`,
    [id, OWNER, WALKTHROUGH, deviceId],
  );
  return id;
}

describe("several devices recording one walk", () => {
  it("lets two devices record the same walk at once", async () => {
    const db = await createDatabase();
    await openRecording(db, "phone");
    await openRecording(db, "ipad");
    const { rows } = await db.query<{ n: number }>(
      "select count(*)::int n from public.audio_recordings where ended_at is null",
    );
    expect(rows[0].n).toBe(2);
  });

  it("still allows only one open recording per device", async () => {
    const db = await createDatabase();
    await openRecording(db, "phone");
    await expect(openRecording(db, "phone")).rejects.toThrow(/duplicate key/);
  });

  it("keeps the old one-at-a-time rule for apps that send no device id", async () => {
    const db = await createDatabase();
    await openRecording(db, null);
    await expect(openRecording(db, null)).rejects.toThrow(/duplicate key/);
    await openRecording(db, "phone");
  });

  it("lets a device record again once its last recording ended", async () => {
    const db = await createDatabase();
    const first = await openRecording(db, "phone");
    await db.query(
      "update public.audio_recordings set ended_at = now() where id = $1",
      [first],
    );
    await openRecording(db, "phone");
  });

  it("checks the pause list and loudness trace shapes", async () => {
    const db = await createDatabase();
    const id = await openRecording(db, "phone");
    await db.query(
      `update public.audio_recordings
       set pause_spans = '[{"offsetMs": 1000, "ms": 500}]',
           level_profile = '{"stepMs": 1000, "levels": [10, 40]}'
       where id = $1`,
      [id],
    );
    await expect(
      db.query(
        "update public.audio_recordings set pause_spans = '{}' where id = $1",
        [id],
      ),
    ).rejects.toThrow(/audio_recordings_device_fields_valid/);
  });

  it("can run twice", async () => {
    const db = await createDatabase();
    await db.exec(migrationSql);
    const { rows } = await db.query<{ indexname: string }>(
      `select indexname from pg_indexes
       where tablename = 'audio_recordings' and indexname like '%one_active%'`,
    );
    expect(rows.map((row) => row.indexname)).toEqual([
      "audio_recordings_one_active_per_device_idx",
    ]);
  });
});
