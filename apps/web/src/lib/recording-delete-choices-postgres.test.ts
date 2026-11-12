import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (path: string) => readFileSync(join(repoRoot, path), "utf8");
const baselineSql = read("apps/web/src/test/audio-rollout-postgres-baseline.sql");
const expandSql = read(
  "supabase/migrations/20260712022000_audio_upload_quota_reservations.sql",
);
const choicesSql = read(
  "supabase/migrations/20261112190000_kal_387_recording_delete_choices.sql",
);

const OWNER = "11111111-1111-4111-8111-111111111111";
const STRANGER = "33333333-3333-4333-8333-333333333333";
const WALKTHROUGH = "44444444-4444-4444-8444-444444444444";
const RECORDING = "77777777-7777-4777-8777-777777777777";
const TRANSCRIPT = "99999999-4444-4444-8444-444444444444";
const EARLIER_HIDDEN_ACTION = "99999999-5555-4555-8555-555555555555";
const PHOTO = "99999999-6666-4666-8666-666666666666";
const RECORDING_PATH = `${OWNER}/walkthroughs/${WALKTHROUGH}/recordings/${RECORDING}.m4a`;

const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

describe("KAL-387 recording delete choices", () => {
  it("audio only hides the recording and ranges but keeps everything made from it", async () => {
    const db = await createDatabase();
    expect(await schedule(db, "audio_only")).toBe(true);

    expect(await liveCounts(db)).toEqual({
      recordings: 0,
      ranges: 0,
      transcripts: 1,
      cues: 1,
      insights: 1,
      actions: 1,
      media: 1,
    });
    const tombstone = await one<{ deletion_mode: string; days: number }>(
      db,
      `select deletion_mode,
        round(extract(epoch from purge_after - now()) / 86400)::integer days
       from public.audio_recording_deletion_tombstones
       where recording_id = '${RECORDING}'`,
    );
    expect(tombstone).toEqual({ deletion_mode: "audio_only", days: 30 });
  });

  it("audio and derived hides the made-from content but never photos or videos", async () => {
    const db = await createDatabase();
    expect(await schedule(db, "audio_and_derived")).toBe(true);
    expect(await liveCounts(db)).toEqual({
      recordings: 0,
      ranges: 0,
      transcripts: 0,
      cues: 0,
      insights: 0,
      actions: 0,
      media: 1,
    });
  });

  it("keeps the old two-argument call as audio and derived", async () => {
    const db = await createDatabase();
    await one(
      db,
      `select public.schedule_audio_recording_deletion_for_walkthrough(
        '${RECORDING}', '${OWNER}', '${WALKTHROUGH}'
      ) scheduled`,
    );
    expect((await liveCounts(db)).transcripts).toBe(0);
  });

  it("rejects an unknown mode and a stranger", async () => {
    const db = await createDatabase();
    await expect(schedule(db, "everything")).rejects.toThrow(
      "invalid recording deletion mode",
    );
    await expect(
      db.query(
        `select public.schedule_audio_recording_deletion_for_walkthrough(
          '${RECORDING}', '${STRANGER}', '${WALKTHROUGH}', 'audio_only'
        )`,
      ),
    ).rejects.toThrow("authorization failed");
  });

  it("restores exactly the rows one delete hid, and only once", async () => {
    const db = await createDatabase();
    expect(await schedule(db, "audio_and_derived")).toBe(true);
    // A second delete must not move the undo window or the restore set.
    expect(await schedule(db, "audio_only")).toBe(true);
    expect(
      (
        await one<{ deletion_mode: string }>(
          db,
          `select deletion_mode from public.audio_recording_deletion_tombstones
           where recording_id = '${RECORDING}'`,
        )
      ).deletion_mode,
    ).toBe("audio_and_derived");

    expect(await restore(db, OWNER)).toBe(true);
    expect(await liveCounts(db)).toEqual({
      recordings: 1,
      ranges: 1,
      transcripts: 1,
      cues: 1,
      insights: 1,
      actions: 1,
      media: 1,
    });
    const earlier = await one<{ hidden: boolean }>(
      db,
      `select deleted_at is not null hidden from public.action_items
       where id = '${EARLIER_HIDDEN_ACTION}'`,
    );
    expect(earlier.hidden).toBe(true);
    expect(await tombstoneCount(db)).toBe(0);
    expect(await restore(db, OWNER)).toBe(false);
  });

  it("refuses restore for a stranger, after 30 days, or once purge started", async () => {
    const db = await createDatabase();
    await schedule(db, "audio_only");
    await expect(restore(db, STRANGER)).rejects.toThrow("authorization failed");

    await db.exec(`
      update public.audio_recording_deletion_tombstones
      set purge_after = now() - interval '1 minute'
      where recording_id = '${RECORDING}';
    `);
    expect(await restore(db, OWNER)).toBe(false);

    await db.exec(`
      update public.audio_recording_deletion_tombstones
      set purge_after = now() + interval '1 day', status = 'purging',
        purge_claim_id = gen_random_uuid(),
        purge_lease_expires_at = now() + interval '15 minutes'
      where recording_id = '${RECORDING}';
    `);
    expect(await restore(db, OWNER)).toBe(false);
  });

  it("purging an audio-only delete removes bytes but keeps the row and kept content", async () => {
    const db = await createDatabase();
    await schedule(db, "audio_only");
    const claimId = await claimPurge(db);
    await db.exec(`
      delete from storage.objects
      where bucket_id = 'walkthrough-assets' and name = '${RECORDING_PATH}';
    `);
    expect(await completePurge(db, claimId)).toBe(true);
    expect(await completePurge(db, claimId)).toBe(false);

    const state = await one<{ row_exists: boolean; status: string }>(
      db,
      `select
        exists(select 1 from public.audio_recordings where id = '${RECORDING}') row_exists,
        (select status from public.audio_recording_deletion_tombstones
         where recording_id = '${RECORDING}') status`,
    );
    expect(state).toEqual({ row_exists: true, status: "completed" });
    const counts = await liveCounts(db);
    expect(counts).toMatchObject({ transcripts: 1, cues: 1, insights: 1, actions: 1 });
    expect(await restore(db, OWNER)).toBe(false);
  });

  it("purging an audio-and-derived delete still removes the row", async () => {
    const db = await createDatabase();
    await schedule(db, "audio_and_derived");
    const claimId = await claimPurge(db);
    await db.exec(`
      delete from storage.objects
      where bucket_id = 'walkthrough-assets' and name = '${RECORDING_PATH}';
    `);
    expect(await completePurge(db, claimId)).toBe(true);
    const gone = await one<{ row_exists: boolean }>(
      db,
      `select exists(select 1 from public.audio_recordings where id = '${RECORDING}') row_exists`,
    );
    expect(gone.row_exists).toBe(false);
  });

  it("lists deleted recordings to readers with mode and undo deadline", async () => {
    const db = await createDatabase();
    await schedule(db, "audio_only");
    await becomeAuthenticated(db, OWNER);
    const listed = await one<{
      recording_id: string;
      deletion_mode: string;
      restorable: boolean;
    }>(
      db,
      `select recording_id, deletion_mode, restorable
       from public.list_walkthrough_deleted_recordings('${WALKTHROUGH}')`,
    );
    expect(listed).toEqual({
      recording_id: RECORDING,
      deletion_mode: "audio_only",
      restorable: true,
    });
    await db.exec("reset session authorization");
    await becomeAuthenticated(db, STRANGER);
    const hidden = await db.query(
      `select * from public.list_walkthrough_deleted_recordings('${WALKTHROUGH}')`,
    );
    expect(hidden.rows).toHaveLength(0);
  });
});

async function createDatabase() {
  const database = new PGlite();
  databases.push(database);
  await database.exec(baselineSql);
  // The pglite baseline predates the read-access helper; mirror its contract.
  await database.exec(`
    create or replace function private.current_user_can_read_walkthrough(
      p_walkthrough_id uuid
    ) returns boolean language sql stable as $$
      select private.current_user_can_write_walkthrough(p_walkthrough_id);
    $$;
  `);
  await database.exec(`
    insert into public.walkthroughs(id, owner_id, organization_id, client_id, name)
    values ('${WALKTHROUGH}', '${OWNER}', null, '${WALKTHROUGH}', 'Personal');
    insert into public.audio_recordings(
      id, owner_id, organization_id, walkthrough_id, client_id, storage_path,
      duration_ms, started_at, ended_at
    ) values (
      '${RECORDING}', '${OWNER}', null, '${WALKTHROUGH}', '${RECORDING}',
      '${RECORDING_PATH}', 1000, now() - interval '1 hour', now()
    );
  `);
  await database.exec(expandSql);
  await database.exec(choicesSql);
  await database.exec(`
    insert into storage.objects(bucket_id, name, metadata)
    values ('walkthrough-assets', '${RECORDING_PATH}', '{"size": 128}');
    insert into public.audio_ranges(owner_id, walkthrough_id, recording_id)
    values ('${OWNER}', '${WALKTHROUGH}', '${RECORDING}');
    insert into public.transcripts(id, owner_id, walkthrough_id, recording_id, storage_path)
    values ('${TRANSCRIPT}', '${OWNER}', '${WALKTHROUGH}', '${RECORDING}', 'transcript.json');
    insert into public.transcript_cues(owner_id, walkthrough_id, recording_id, transcript_id)
    values ('${OWNER}', '${WALKTHROUGH}', '${RECORDING}', '${TRANSCRIPT}');
    insert into public.transcript_insights(owner_id, walkthrough_id, recording_id, transcript_id)
    values ('${OWNER}', '${WALKTHROUGH}', '${RECORDING}', '${TRANSCRIPT}');
    insert into public.action_items(owner_id, walkthrough_id, transcript_id)
    values ('${OWNER}', '${WALKTHROUGH}', '${TRANSCRIPT}');
    insert into public.action_items(id, owner_id, walkthrough_id, transcript_id, deleted_at)
    values ('${EARLIER_HIDDEN_ACTION}', '${OWNER}', '${WALKTHROUGH}', '${TRANSCRIPT}', now() - interval '1 day');
    -- Photos and videos taken during the recording are evidence, not
    -- something made from the audio.
    insert into public.media_assets(id, owner_id, walkthrough_id)
    values ('${PHOTO}', '${OWNER}', '${WALKTHROUGH}');
    update private.audio_upload_rollout_config
    set enforce_reservations = true,
        contract_enforced_at = now() - interval '29 hours'
    where singleton;
  `);
  return database;
}

async function becomeAuthenticated(database: PGlite, actorId: string) {
  await database.exec(`
    select set_config('request.jwt.claim.sub', '${actorId}', false);
    set session authorization authenticated;
  `);
}

async function schedule(db: PGlite, mode: string) {
  const row = await one<{ scheduled: boolean }>(
    db,
    `select public.schedule_audio_recording_deletion_for_walkthrough(
      '${RECORDING}', '${OWNER}', '${WALKTHROUGH}', '${mode}'
    ) scheduled`,
  );
  return row.scheduled;
}

async function restore(db: PGlite, actor: string) {
  const row = await one<{ restored: boolean }>(
    db,
    `select public.restore_audio_recording_deletion(
      '${RECORDING}', '${actor}', '${WALKTHROUGH}'
    ) restored`,
  );
  return row.restored;
}

async function claimPurge(db: PGlite) {
  await db.exec(`
    update public.audio_recording_deletion_tombstones
    set purge_after = now() - interval '1 minute'
    where recording_id = '${RECORDING}';
  `);
  const claim = await one<{ purge_claim_id: string }>(
    db,
    "select purge_claim_id from public.claim_audio_recording_deletion_purges(10)",
  );
  return claim.purge_claim_id;
}

async function completePurge(db: PGlite, claimId: string) {
  const row = await one<{ completed: boolean }>(
    db,
    `select public.complete_audio_recording_deletion_purge(
      '${RECORDING}', '${claimId}'
    ) completed`,
  );
  return row.completed;
}

async function tombstoneCount(db: PGlite) {
  const row = await one<{ n: number }>(
    db,
    "select count(*)::integer n from public.audio_recording_deletion_tombstones",
  );
  return row.n;
}

async function liveCounts(db: PGlite) {
  return one<Record<string, number>>(
    db,
    `select
      (select count(*) from public.audio_recordings where deleted_at is null)::integer recordings,
      (select count(*) from public.audio_ranges where deleted_at is null)::integer ranges,
      (select count(*) from public.transcripts where deleted_at is null)::integer transcripts,
      (select count(*) from public.transcript_cues where deleted_at is null)::integer cues,
      (select count(*) from public.transcript_insights where deleted_at is null)::integer insights,
      (select count(*) from public.action_items where deleted_at is null)::integer actions,
      (select count(*) from public.media_assets where deleted_at is null)::integer media`,
  );
}

async function one<T extends Record<string, unknown>>(db: PGlite, sql: string) {
  const result = await db.query<T>(sql);
  expect(result.rows).toHaveLength(1);
  return result.rows[0];
}
