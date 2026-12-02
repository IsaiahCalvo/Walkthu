import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migrationPath = join(
  repoRoot,
  "supabase/migrations/20261202050000_ai_jobs_recovery_shared_quota.sql",
);
const migrationSql = () => readFileSync(migrationPath, "utf8");

const OWNER_A = "11111111-1111-4111-8111-111111111111";
const OWNER_B = "22222222-2222-4222-8222-222222222222";
const WALK_1 = "33333333-3333-4333-8333-333333333333";
const REC_1 = "44444444-4444-4444-8444-444444444444";

const baseWalkthruSchemaSql = `
create role anon;
create role authenticated;
create role service_role;

create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
insert into auth.users(id) values ('${OWNER_A}'), ('${OWNER_B}');

create schema walkthru;
grant usage on schema walkthru to anon, authenticated, service_role;

create table walkthru.organizations (id uuid primary key);
create table walkthru.walkthroughs (id uuid primary key);
insert into walkthru.walkthroughs(id) values ('${WALK_1}');

create table walkthru.ai_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references walkthru.organizations(id) on delete set null,
  walkthrough_id uuid not null references walkthru.walkthroughs(id) on delete cascade,
  parent_job_id uuid references walkthru.ai_jobs(id) on delete set null,
  supersedes_job_id uuid references walkthru.ai_jobs(id) on delete set null,
  superseded_by_job_id uuid references walkthru.ai_jobs(id) on delete set null,
  surface text not null,
  status text not null default 'queued',
  idempotency_key text not null,
  source_table text not null,
  source_id uuid not null,
  source_hash text,
  source_revision text,
  source_updated_at timestamptz,
  target_table text,
  target_id uuid,
  target_kind text,
  provider_name text,
  provider_model text,
  provider_profile text,
  provider_request_id text,
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  started_at timestamptz,
  completed_at timestamptz,
  canceled_at timestamptz,
  error_code text,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_jobs_surface_check
    check (surface in ('transcription', 'meeting_notes', 'tts')),
  constraint ai_jobs_status_check
    check (status in ('queued', 'running', 'retrying', 'succeeded', 'failed', 'canceled', 'superseded')),
  constraint ai_jobs_attempts_check check (attempts >= 0),
  constraint ai_jobs_max_attempts_check check (max_attempts >= 1),
  constraint ai_jobs_error_pair_check
    check (
      (error_code is null and error_message is null)
      or (error_code is not null and error_message is not null)
    ),
  constraint ai_jobs_completion_status_check
    check (
      (completed_at is null and status not in ('succeeded', 'failed', 'canceled', 'superseded'))
      or (completed_at is not null and status in ('succeeded', 'failed', 'canceled', 'superseded'))
    )
);

create unique index ai_jobs_owner_surface_idempotency_active_idx
  on walkthru.ai_jobs (owner_id, surface, idempotency_key)
  where status in ('queued', 'running', 'retrying', 'succeeded');

create table walkthru.ai_job_attempts (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references walkthru.ai_jobs(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references walkthru.organizations(id) on delete set null,
  walkthrough_id uuid not null references walkthru.walkthroughs(id) on delete cascade,
  surface text not null,
  attempt_number integer not null,
  worker_id text,
  provider_name text,
  provider_model text,
  provider_request_id text,
  status text not null default 'running',
  error_code text,
  error_message text,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_job_attempts_surface_check
    check (surface in ('transcription', 'meeting_notes', 'tts')),
  constraint ai_job_attempts_number_check check (attempt_number > 0),
  constraint ai_job_attempts_status_check
    check (status in ('running', 'succeeded', 'failed')),
  constraint ai_job_attempts_error_pair_check
    check (
      (error_code is null and error_message is null)
      or (error_code is not null and error_message is not null)
    ),
  constraint ai_job_attempts_completion_check
    check (
      (completed_at is null and status = 'running')
      or (completed_at is not null and status in ('succeeded', 'failed'))
    ),
  constraint ai_job_attempts_job_number_unique unique (job_id, attempt_number)
);

create table walkthru.billing_usage_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references walkthru.organizations(id) on delete set null,
  feature text not null,
  quantity integer not null check (quantity >= 0),
  unit text not null,
  source_id uuid,
  source_table text,
  ai_job_id uuid references walkthru.ai_jobs(id) on delete set null,
  provider_name text,
  provider_model text,
  provider_profile text,
  provider_request_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create unique index billing_usage_events_owner_feature_ai_job_uidx
  on walkthru.billing_usage_events(owner_id, feature, ai_job_id)
  where ai_job_id is not null;

create unique index billing_usage_events_owner_feature_provider_request_uidx
  on walkthru.billing_usage_events(
    owner_id,
    feature,
    coalesce(provider_name, ''),
    provider_request_id
  )
  where provider_request_id is not null;

create table walkthru.transcripts (
  id uuid primary key default gen_random_uuid(),
  walkthrough_id uuid not null references walkthru.walkthroughs(id) on delete cascade,
  generation_job_id uuid references walkthru.ai_jobs(id) on delete restrict
);

grant select, insert, update, delete on all tables in schema walkthru to service_role;
`;

const dbs: PGlite[] = [];
afterEach(async () => {
  await Promise.all(dbs.splice(0).map((db) => db.close()));
});

async function createWalkthruDb(): Promise<PGlite> {
  const db = new PGlite();
  dbs.push(db);
  await db.exec(baseWalkthruSchemaSql);
  return db;
}

describe("PR 637 migration recheck findings (Postgres / schema walkthru)", () => {
  it("Finding 1: targets schema walkthru (not public) and is safe to run twice", async () => {
    const db = await createWalkthruDb();
    await db.exec(migrationSql());
    await db.exec(migrationSql());

    const { rows: fns } = await db.query<{ proname: string; nspname: string }>(
      `select p.proname, n.nspname
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where p.proname in (
         'claim_ai_job',
         'renew_ai_job_lease',
         'reserve_cloud_transcription_minutes',
         'attach_cloud_transcription_reservation_job',
         'settle_cloud_transcription_minutes',
         'release_cloud_transcription_minutes'
       )
       order by n.nspname, p.proname`,
    );
    expect(fns.every((row) => row.nspname === "walkthru")).toBe(true);
    expect(fns.map((row) => row.proname)).toContain("claim_ai_job");
    expect(fns.map((row) => row.proname)).toContain("reserve_cloud_transcription_minutes");
    expect(fns.map((row) => row.proname)).toContain("settle_cloud_transcription_minutes");
    expect(fns.map((row) => row.proname)).toContain("release_cloud_transcription_minutes");

    const { rows: tables } = await db.query<{ schemaname: string; tablename: string }>(
      `select schemaname, tablename
       from pg_tables
       where tablename = 'cloud_transcription_minute_reservations'`,
    );
    expect(tables).toEqual([
      { schemaname: "walkthru", tablename: "cloud_transcription_minute_reservations" },
    ]);
  });

  it("Finding 2: soft-marks legacy duplicate rows superseded before creating unique indexes without deleting jobs, transcripts, or usage", async () => {
    const db = await createWalkthruDb();
    const jobCompleted = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
    const jobRunningDup = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
    const jobQueuedDup = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";

    await db.query(
      `insert into walkthru.ai_jobs (
         id, owner_id, walkthrough_id, surface, status, idempotency_key,
         source_table, source_id, source_hash, target_table, target_kind,
         provider_profile, attempts, completed_at, created_at
       ) values
       ($1, $4, $6, 'transcription', 'succeeded', 'legacy-owner-a-key',
        'audio_recordings', $7, 'hash-v1', 'transcripts', 'raw_and_cleaned',
        'offline', 1, '2026-12-01T10:05:00Z', '2026-12-01T10:00:00Z'),
       ($2, $5, $6, 'transcription', 'running', 'legacy-owner-b-key',
        'audio_recordings', $7, 'hash-v1', 'transcripts', 'raw_and_cleaned',
        'cloud', 1, null, '2026-12-01T10:06:00Z'),
       ($3, $4, $6, 'transcription', 'queued', 'legacy-owner-a-key-2',
        'audio_recordings', $7, 'hash-v1', 'transcripts', 'raw_and_cleaned',
        'cloud', 0, null, '2026-12-01T10:07:00Z')`,
      [jobCompleted, jobRunningDup, jobQueuedDup, OWNER_A, OWNER_B, WALK_1, REC_1],
    );
    await db.query(
      `insert into walkthru.ai_job_attempts (
         job_id, owner_id, walkthrough_id, surface, attempt_number, worker_id, status
       ) values ($1, $2, $3, 'transcription', 1, 'stale-worker', 'running')`,
      [jobRunningDup, OWNER_B, WALK_1],
    );
    await db.query(
      `insert into walkthru.transcripts (walkthrough_id, generation_job_id)
       values ($1, $2), ($1, $3)`,
      [WALK_1, jobCompleted, jobRunningDup],
    );
    await db.query(
      `insert into walkthru.billing_usage_events (
         owner_id, feature, quantity, unit, source_id, source_table, ai_job_id
       ) values ($1, 'cloud_transcription', 60, 'seconds', $2, 'audio_recordings', $3)`,
      [OWNER_B, REC_1, jobRunningDup],
    );

    await db.exec(migrationSql());
    await db.exec(migrationSql());

    const { rows: jobs } = await db.query<{
      id: string;
      status: string;
      superseded_by_job_id: string | null;
      completed_at: string | null;
    }>(`select id, status, superseded_by_job_id, completed_at from walkthru.ai_jobs order by id`);

    // Zero rows hard-deleted; completed row kept, others soft-marked superseded.
    expect(jobs).toHaveLength(3);
    expect(jobs.find((j) => j.id === jobCompleted)).toMatchObject({
      status: "succeeded",
      superseded_by_job_id: null,
    });
    expect(jobs.find((j) => j.id === jobRunningDup)).toMatchObject({
      status: "superseded",
      superseded_by_job_id: jobCompleted,
    });
    expect(jobs.find((j) => j.id === jobQueuedDup)).toMatchObject({
      status: "superseded",
      superseded_by_job_id: jobCompleted,
    });

    // Running attempt on superseded job is closed; transcripts & usage intact.
    const { rows: attempts } = await db.query<{ status: string }>(
      `select status from walkthru.ai_job_attempts where job_id = $1`,
      [jobRunningDup],
    );
    expect(attempts).toEqual([{ status: "failed" }]);

    const { rows: transcripts } = await db.query(`select id from walkthru.transcripts`);
    const { rows: usage } = await db.query(`select id from walkthru.billing_usage_events`);
    expect(transcripts).toHaveLength(2);
    expect(usage).toHaveLength(1);
  });

  it("Finding 3: keeps walkthru.claim_ai_job server-role only (no authenticated execute grant)", async () => {
    const db = await createWalkthruDb();
    await db.exec(migrationSql());

    const { rows } = await db.query<{
      auth_exec: boolean;
      anon_exec: boolean;
      svc_exec: boolean;
    }>(
      `select
         has_function_privilege('authenticated', 'walkthru.claim_ai_job(text, uuid, integer)', 'execute') as auth_exec,
         has_function_privilege('anon', 'walkthru.claim_ai_job(text, uuid, integer)', 'execute') as anon_exec,
         has_function_privilege('service_role', 'walkthru.claim_ai_job(text, uuid, integer)', 'execute') as svc_exec`,
    );
    expect(rows[0]).toEqual({
      auth_exec: false,
      anon_exec: false,
      svc_exec: true,
    });
  });

  it("Finding 4 (SQL): fences reclaimed attempts via renew_ai_job_lease", async () => {
    const db = await createWalkthruDb();
    await db.exec(migrationSql());

    const jobId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
    await db.query(
      `insert into walkthru.ai_jobs (
         id, owner_id, walkthrough_id, surface, status, idempotency_key,
         source_table, source_id, source_hash, target_kind, max_attempts
       ) values ($1, $2, $3, 'transcription', 'queued', 'k-fence',
         'audio_recordings', $4, 'h-fence', 'raw_and_cleaned', 3)`,
      [jobId, OWNER_A, WALK_1, REC_1],
    );

    const claim1 = await db.query<{
      job: { id: string; attempts: number };
      attempt: { id: string };
    }>(`select * from walkthru.claim_ai_job('worker-a-token', $1, 300)`, [jobId]);
    const attempt1Id = claim1.rows[0]!.attempt.id;

    // Expire attempt 1's lease and let worker B reclaim.
    await db.query(
      `update walkthru.ai_jobs set locked_at = now() - interval '400 seconds' where id = $1`,
      [jobId],
    );
    const claim2 = await db.query<{
      job: { id: string; attempts: number };
      attempt: { id: string };
    }>(`select * from walkthru.claim_ai_job('worker-b-token', $1, 300)`, [jobId]);
    const attempt2Id = claim2.rows[0]!.attempt.id;

    // Stale attempt 1 is fenced; active attempt 2 succeeds.
    const renewStale = await db.query<{ active: boolean }>(
      `select walkthru.renew_ai_job_lease($1, $2, 'worker-a-token') as active`,
      [jobId, attempt1Id],
    );
    const renewCurrent = await db.query<{ active: boolean }>(
      `select walkthru.renew_ai_job_lease($1, $2, 'worker-b-token') as active`,
      [jobId, attempt2Id],
    );

    expect(renewStale.rows[0]?.active).toBe(false);
    expect(renewCurrent.rows[0]?.active).toBe(true);
  });

  it("Finding 5 (SQL): reserve and settle share one lock, hand off usage atomically, and keep still-running jobs counted after hold expiry", async () => {
    const db = await createWalkthruDb();
    await db.exec(migrationSql());

    // Static check: reserve, settle, and release all take the same advisory lock key.
    const { rows: defs } = await db.query<{ proname: string; def: string }>(
      `select p.proname, pg_get_functiondef(p.oid) as def
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'walkthru'
         and p.proname in (
           'reserve_cloud_transcription_minutes',
           'settle_cloud_transcription_minutes',
           'release_cloud_transcription_minutes'
         )`,
    );
    for (const fn of defs) {
      expect(fn.def).toContain("pg_advisory_xact_lock");
      expect(fn.def).toContain("cloud_transcription_minutes:");
    }

    // Create a running job and attach a reservation to it.
    const runningJobId = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
    await db.query(
      `insert into walkthru.ai_jobs (
         id, owner_id, walkthrough_id, surface, status, idempotency_key,
         source_table, source_id, source_hash, target_kind, locked_at, locked_by
       ) values ($1, $2, $3, 'transcription', 'running', 'k-running',
         'audio_recordings', $4, 'h-run', 'raw_and_cleaned', now(), 'worker-1')`,
      [runningJobId, OWNER_A, WALK_1, REC_1],
    );

    const res1 = await db.query<{ ok: boolean; reservation_id: string | null }>(
      `select * from walkthru.reserve_cloud_transcription_minutes($1, 600, 1000, null, $2, 60)`,
      [OWNER_A, runningJobId],
    );
    expect(res1.rows[0]?.ok).toBe(true);
    const res1Id = res1.rows[0]!.reservation_id!;

    // Expire the hold while the linked job is STILL running.
    await db.query(
      `update walkthru.cloud_transcription_minute_reservations
       set expires_at = now() - interval '5 minutes'
       where id = $1`,
      [res1Id],
    );

    // Another 500s request must STILL be denied (600 + 500 > 1000) because the job is running!
    const resBlocked = await db.query<{ ok: boolean }>(
      `select * from walkthru.reserve_cloud_transcription_minutes($1, 500, 1000, null, null, 60)`,
      [OWNER_A],
    );
    expect(resBlocked.rows[0]?.ok).toBe(false);

    // Atomic settle hands off 600s to billing_usage_events and settles reservation in one tx.
    const settleRes = await db.query<{ ok: boolean; settled: boolean }>(
      `select * from walkthru.settle_cloud_transcription_minutes(
         $1, 600, $2, null, $3, 'audio_recordings', 'deepgram', 'nova-3', 'cloud', 'req-1', '{}'::jsonb
       )`,
      [res1Id, runningJobId, REC_1],
    );
    expect(settleRes.rows[0]).toMatchObject({ ok: true, settled: true });

    // Exactly 600s used now: 400s fits (no double-counting!), 401s does not (no missing seconds!).
    const resExactFit = await db.query<{ ok: boolean; reservation_id: string | null }>(
      `select * from walkthru.reserve_cloud_transcription_minutes($1, 400, 1000, null, null, 60)`,
      [OWNER_A],
    );
    expect(resExactFit.rows[0]?.ok).toBe(true);
    await db.query(
      `select walkthru.release_cloud_transcription_minutes($1)`,
      [resExactFit.rows[0]!.reservation_id],
    );

    const resOverCap = await db.query<{ ok: boolean }>(
      `select * from walkthru.reserve_cloud_transcription_minutes($1, 401, 1000, null, null, 60)`,
      [OWNER_A],
    );
    expect(resOverCap.rows[0]?.ok).toBe(false);
  });

  it("Finding 7 (SQL): unique index prevents duplicate transcription job after completion across mode/key changes", async () => {
    const db = await createWalkthruDb();
    await db.exec(migrationSql());

    await db.query(
      `insert into walkthru.ai_jobs (
         owner_id, walkthrough_id, surface, status, idempotency_key,
         source_table, source_id, source_hash, target_kind, provider_profile, completed_at
       ) values ($1, $2, 'transcription', 'succeeded', 'legacy-offline-key',
         'audio_recordings', $3, 'take-hash-1', 'raw_and_cleaned', 'offline', now())`,
      [OWNER_A, WALK_1, REC_1],
    );

    await expect(
      db.query(
        `insert into walkthru.ai_jobs (
           owner_id, walkthrough_id, surface, status, idempotency_key,
           source_table, source_id, source_hash, target_kind, provider_profile
         ) values ($1, $2, 'transcription', 'queued', 'new-cloud-key',
           'audio_recordings', $3, 'take-hash-1', 'raw_and_cleaned', 'cloud')`,
        [OWNER_B, WALK_1, REC_1],
      ),
    ).rejects.toThrow(/duplicate key|unique/i);
  });
});
