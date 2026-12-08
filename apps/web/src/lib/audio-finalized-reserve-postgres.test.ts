// Walkthu #922: a finished audio upload kept holding its 100 MiB reserve for
// 28 hours, so about 20 finished takes in a day blocked a Free account with
// almost nothing stored. Finalized reservations now hold no bytes and no
// longer count toward the 32 outstanding uploads.
import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (path: string) => readFileSync(join(repoRoot, path), "utf8");
const baselineSql = read("apps/web/src/test/audio-rollout-postgres-baseline.sql");
const expandSql = read("supabase/migrations/20260712022000_audio_upload_quota_reservations.sql");
const fixSql = read("supabase/migrations/20261208050000_audio_finalized_reserve_release.sql");

const OWNER = "11111111-1111-4111-8111-111111111111";
const WALK = "44444444-4444-4444-8444-444444444444";
const MIB_100 = 104_857_600;

const databases: PGlite[] = [];
afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

async function database() {
  const db = new PGlite();
  databases.push(db);
  await db.exec(baselineSql);
  await db.exec(`
    insert into public.walkthroughs(id, owner_id, organization_id, client_id, name)
    values ('${WALK}', '${OWNER}', null, '${WALK}', 'Personal');
  `);
  await db.exec(expandSql);
  await db.exec(fixSql);
  return db;
}

function recordingId(n: number) {
  return `99999999-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

function uploadPath(id: string) {
  return `${OWNER}/walkthroughs/${WALK}/recording-uploads/${id}.m4a`;
}

async function reserve(db: PGlite, id: string, limit: number | null) {
  const result = await db.query<{ outcome: string }>(
    `select outcome from public.reserve_audio_upload_quota(
      '${id}', '${OWNER}', null, '${WALK}', '${uploadPath(id)}',
      'audio/mp4', 100, ${MIB_100}, 'free', ${limit ?? "null"}
    )`,
  );
  return result.rows[0]?.outcome;
}

async function addReservations(db: PGlite, from: number, count: number, status: string) {
  const rows = Array.from({ length: count }, (_, i) => {
    const id = recordingId(from + i);
    return `('${id}', '${OWNER}', '${WALK}', '${uploadPath(id)}', 'audio/mp4', 100, ${MIB_100}, 'free', '${status}', now() + interval '1 day')`;
  });
  await db.exec(`
    insert into public.audio_upload_reservations(
      recording_id, owner_id, walkthrough_id, storage_path, content_type,
      expected_size_bytes, reserved_bytes, plan, status, expires_at
    ) values ${rows.join(",\n")};
  `);
}

describe("audio upload reservations once a take is done", () => {
  it("a finalized take stops holding its reserve", async () => {
    const db = await database();
    const limit = Math.floor(MIB_100 * 1.5);
    expect(await reserve(db, recordingId(1), limit)).toBe("reserved");
    expect(await reserve(db, recordingId(2), limit)).toBe("quota_exceeded");

    await db.exec(`
      update public.audio_upload_reservations set status = 'finalized'
      where recording_id = '${recordingId(1)}';
    `);
    expect(await reserve(db, recordingId(2), limit)).toBe("reserved");
  });

  it("twenty finished takes leave a 2 GiB account room for the next", async () => {
    const db = await database();
    await addReservations(db, 10, 20, "finalized");
    expect(await reserve(db, recordingId(1), 2 * 1024 * MIB_100 / 100)).toBe("reserved");
  });

  it("an upload still in flight keeps its reserve", async () => {
    const db = await database();
    await addReservations(db, 10, 1, "reserved");
    expect(await reserve(db, recordingId(1), Math.floor(MIB_100 * 1.5))).toBe("quota_exceeded");
  });

  it("finished takes do not count toward the 32 outstanding uploads", async () => {
    const db = await database();
    await addReservations(db, 10, 40, "finalized");
    expect(await reserve(db, recordingId(1), null)).toBe("reserved");
  });

  it("32 uploads still in flight are still rate limited", async () => {
    const db = await database();
    await addReservations(db, 10, 32, "reserved");
    expect(await reserve(db, recordingId(1), null)).toBe("rate_limited");
  });
});
