import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Walkthru #538: a speaker label on a transcript cue must survive both ways
// cues are written (a new transcript and a saved edit) and come back on reload.
// Runs the real cue-writing functions from the migrations, with the auth and
// job checks around them stubbed.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (path: string) => readFileSync(join(repoRoot, path), "utf8");
const accessSql = read(
  "supabase/migrations/20260714060852_kal_187_canonical_org_walkthrough_access.sql",
);
const conflictSql = read(
  "supabase/migrations/20261127220000_conflicts_without_postgrest_retry.sql",
);
const speakersSql = read("supabase/migrations/20261202010000_transcript_cue_speakers.sql");

function functionSql(name: string) {
  const start = accessSql.indexOf(`create or replace function public.${name}(`);
  const bodyStart = accessSql.indexOf("$$", start) + 2;
  const end = accessSql.indexOf("$$;", bodyStart) + 3;
  if (start < 0 || bodyStart < 2 || end < 3) throw new Error(`${name} not found`);
  return accessSql.slice(start, end);
}

const ACTOR = "11111111-1111-4111-8111-111111111111";
const WALK = "44444444-4444-4444-8444-444444444444";
const RECORDING = "66666666-6666-4666-8666-666666666666";
const RAW = "abababab-abab-4bab-8bab-abababababab";
const CLEANED = "88888888-8888-4888-8888-888888888888";
const JOB = "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd";
const SOURCE_TIME = "2026-12-01T12:00:00Z";

const schemaSql = `
create schema private;
create schema storage;
create table storage.objects (bucket_id text not null, name text not null);
create table public.audio_recordings (
  id uuid primary key, walkthrough_id uuid not null, storage_path text,
  ended_at timestamptz, updated_at timestamptz, deleted_at timestamptz
);
create table public.transcripts (
  id uuid primary key, owner_id uuid, organization_id uuid,
  walkthrough_id uuid not null, recording_id uuid, kind text,
  storage_path text, generation_job_id uuid, provider text, model text,
  provider_profile text, source_table text, source_id uuid, source_hash text,
  source_revision text, source_updated_at timestamptz, revision integer,
  is_current boolean, stale_at timestamptz, superseded_at timestamptz,
  edited_at timestamptz, edit_source text, deleted_at timestamptz,
  updated_at timestamptz
);
create table public.transcript_insights (
  id uuid primary key default gen_random_uuid(), walkthrough_id uuid,
  recording_id uuid, transcript_id uuid, source_transcript_id uuid,
  is_current boolean, stale_at timestamptz, updated_at timestamptz,
  deleted_at timestamptz
);
create table public.action_items (
  id uuid primary key default gen_random_uuid(), walkthrough_id uuid,
  transcript_id uuid, updated_at timestamptz, deleted_at timestamptz
);
create table public.transcript_cues (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null,
  organization_id uuid, walkthrough_id uuid not null, recording_id uuid,
  transcript_id uuid not null, cue_index integer not null,
  start_ms integer not null, end_ms integer not null, text text not null,
  deleted_at timestamptz, updated_at timestamptz
);
create function private.assert_ai_job_output_publication(
  uuid, uuid, uuid, uuid, text, text, uuid
) returns jsonb language sql as
  $$ select jsonb_build_object('sourceUpdatedAt', '${SOURCE_TIME}') $$;
create function private.is_trusted_audio_server_request() returns boolean
  language sql as $$ select true $$;
create function private.lock_actor_walkthrough_write_access(uuid, uuid)
  returns uuid language sql as $$ select null::uuid $$;
create function private.user_can_access_pending_walkthrough(uuid, uuid)
  returns boolean language sql as $$ select true $$;
insert into public.audio_recordings values
  ('${RECORDING}', '${WALK}', 'audio.webm', now(), '${SOURCE_TIME}', null);
`;

const databases: PGlite[] = [];
afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

async function createDatabase() {
  const db = new PGlite();
  databases.push(db);
  await db.exec(schemaSql);
  await db.exec(functionSql("publish_transcription_job_outputs"));
  await db.exec(functionSql("commit_transcript_cue_edit"));
  await db.exec(conflictSql);
  await db.exec(speakersSql);
  return db;
}

type Cue = { startMs: number; endMs: number; text: string; speaker?: string };

async function publish(db: PGlite, cues: Array<Cue & { transcriptId: string }>) {
  await db.query(
    `select public.publish_transcription_job_outputs(
       $1, gen_random_uuid(), $2, $3, $4, $5, $6, 'raw.txt', 'clean.txt',
       'openai', 'model', 'profile', $7::jsonb
     )`,
    [
      JOB,
      ACTOR,
      WALK,
      RECORDING,
      RAW,
      CLEANED,
      JSON.stringify(cues.map((cue, cueIndex) => ({ ...cue, cueIndex }))),
    ],
  );
}

async function saveEdit(db: PGlite, revision: number, cues: Cue[]) {
  const path = `${ACTOR}/walkthroughs/${WALK}/transcripts/${RECORDING}/${CLEANED}/r${revision + 1}-x.txt`;
  await db.query("insert into storage.objects values ('walkthrough-assets', $1)", [path]);
  await db.query(
    "select * from public.commit_transcript_cue_edit($1, $2, $3, $4, $5, $6::jsonb)",
    [
      ACTOR,
      WALK,
      CLEANED,
      revision,
      path,
      JSON.stringify(cues.map((cue, cueIndex) => ({ ...cue, cueIndex }))),
    ],
  );
}

/** The cues as the app reloads them (details-transcripts.ts). */
async function reload(db: PGlite, transcriptId = CLEANED) {
  const { rows } = await db.query<{ text: string; speaker: string | null }>(
    `select text, speaker from public.transcript_cues
     where transcript_id = $1 and deleted_at is null order by cue_index`,
    [transcriptId],
  );
  return rows;
}

describe("transcript speaker labels (#538)", () => {
  it("a new transcript keeps each cue's speaker", async () => {
    const db = await createDatabase();
    await publish(db, [
      { transcriptId: CLEANED, startMs: 0, endMs: 4000, text: "Camera at the door.", speaker: "A" },
      { transcriptId: CLEANED, startMs: 2000, endMs: 6000, text: "Yes, and one inside.", speaker: "B" },
      { transcriptId: RAW, startMs: 0, endMs: 4000, text: "camera at the door", speaker: "A" },
    ]);
    expect(await reload(db)).toEqual([
      { text: "Camera at the door.", speaker: "A" },
      { text: "Yes, and one inside.", speaker: "B" },
    ]);
    expect(await reload(db, RAW)).toEqual([{ text: "camera at the door", speaker: "A" }]);
  });

  it("a saved edit keeps the labels, and they survive the next reload", async () => {
    const db = await createDatabase();
    await db.query(
      `insert into public.transcripts(id, walkthrough_id, recording_id, kind,
         storage_path, revision, is_current)
       values ($1, $2, $3, 'cleaned', 'clean.txt', 1, true)`,
      [CLEANED, WALK, RECORDING],
    );
    await saveEdit(db, 1, [
      { startMs: 0, endMs: 4000, text: "Camera at the front door.", speaker: "Isaiah" },
      { startMs: 2000, endMs: 6000, text: "And one inside.", speaker: "B" },
    ]);
    expect(await reload(db)).toEqual([
      { text: "Camera at the front door.", speaker: "Isaiah" },
      { text: "And one inside.", speaker: "B" },
    ]);

    // A second edit that sends the reloaded labels back keeps them again.
    await saveEdit(db, 2, [
      { startMs: 0, endMs: 4000, text: "Camera at the front door.", speaker: "Isaiah" },
      { startMs: 2000, endMs: 6000, text: "And two inside.", speaker: "B" },
    ]);
    expect(await reload(db)).toEqual([
      { text: "Camera at the front door.", speaker: "Isaiah" },
      { text: "And two inside.", speaker: "B" },
    ]);
  });

  it("no label, a blank label or a long one never fails the save", async () => {
    const db = await createDatabase();
    await publish(db, [
      { transcriptId: CLEANED, startMs: 0, endMs: 1000, text: "one" },
      { transcriptId: CLEANED, startMs: 1000, endMs: 2000, text: "two", speaker: "   " },
      { transcriptId: CLEANED, startMs: 2000, endMs: 3000, text: "three", speaker: `  ${"x".repeat(150)}  ` },
    ]);
    expect(await reload(db)).toEqual([
      { text: "one", speaker: null },
      { text: "two", speaker: null },
      { text: "three", speaker: "x".repeat(100) },
    ]);
  });

  it("is safe to run twice", async () => {
    const db = await createDatabase();
    await db.exec(speakersSql);
    const { rows } = await db.query<{ def: string }>(
      "select pg_get_functiondef('public.commit_transcript_cue_edit'::regproc) def",
    );
    expect(rows[0].def.match(/cue\.speaker/g)).toHaveLength(1);
  });

  it("skips a database without the cue table", async () => {
    const db = new PGlite();
    databases.push(db);
    await expect(db.exec(speakersSql)).resolves.toBeDefined();
  });
});
