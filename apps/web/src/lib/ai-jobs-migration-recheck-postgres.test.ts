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
         source_table, source_id, source_hash, target_kind, locked_at, locked_by, attempts
       ) values ($1, $2, $3, 'transcription', 'running', 'k-running',
         'audio_recordings', $4, 'h-run', 'raw_and_cleaned', now(), 'worker-1', 1)`,
      [runningJobId, OWNER_A, WALK_1, REC_1],
    );
    const runningAttempt = await db.query<{ id: string }>(
      `insert into walkthru.ai_job_attempts (
         job_id, owner_id, walkthrough_id, surface, attempt_number, worker_id, status
       ) values ($1, $2, $3, 'transcription', 1, 'worker-1', 'running') returning id`,
      [runningJobId, OWNER_A, WALK_1],
    );

    const res1 = await db.query<{ ok: boolean; reservation_id: string | null }>(
      `select * from walkthru.reserve_cloud_transcription_minutes($1, 600, 1000, null, $2, 60)`,
      [OWNER_A, runningJobId],
    );
    expect(res1.rows[0]?.ok).toBe(true);
    const res1Id = res1.rows[0]!.reservation_id!;
    // Codex recheck 1: a hold is linked to its job only by the claim winner.
    const attached = await db.query<{ ok: boolean }>(
      `select walkthru.attach_cloud_transcription_reservation_job($1, $2, $3) as ok`,
      [res1Id, runningJobId, runningAttempt.rows[0]!.id],
    );
    expect(attached.rows[0]?.ok).toBe(true);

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

describe("PR 637 Codex recheck 2 (Postgres / schema walkthru)", () => {
  const JOB = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";

  async function setUpRunningJob(db: PGlite) {
    await db.query(
      `insert into walkthru.ai_jobs (
         id, owner_id, walkthrough_id, surface, status, idempotency_key,
         source_table, source_id, source_hash, target_kind, max_attempts
       ) values ($1, $2, $3, 'transcription', 'queued', 'k-r2',
         'audio_recordings', $4, 'h-r2', 'raw_and_cleaned', 3)`,
      [JOB, OWNER_A, WALK_1, REC_1],
    );
    const claim = await db.query<{ attempt: { id: string } }>(
      `select * from walkthru.claim_ai_job('winner', $1, 300)`,
      [JOB],
    );
    return claim.rows[0]!.attempt.id;
  }

  async function reserve(db: PGlite, seconds: number, jobId: string | null = null) {
    const { rows } = await db.query<{ ok: boolean; reservation_id: string | null }>(
      `select * from walkthru.reserve_cloud_transcription_minutes($1, $2, 3600, null, $3, 900)`,
      [OWNER_A, seconds, jobId],
    );
    return rows[0]!;
  }

  async function holdStatus(db: PGlite, id: string) {
    const { rows } = await db.query<{ status: string }>(
      `select status from walkthru.cloud_transcription_minute_reservations where id = $1`,
      [id],
    );
    return rows[0]?.status;
  }

  it("1: the request that lost the claim cannot clear the winner's hold", async () => {
    const db = await createWalkthruDb();
    await db.exec(migrationSql());
    await db.query(
      `insert into walkthru.billing_usage_events (owner_id, feature, quantity, unit)
       values ($1, 'cloud_transcription', 3460, 'seconds')`,
      [OWNER_A],
    );
    // Both requests reserve before either claims.
    const holdA = await reserve(db, 60, JOB);
    const holdB = await reserve(db, 60, JOB);
    expect(holdA.ok && holdB.ok).toBe(true);

    const winnerAttempt = await setUpRunningJob(db);
    const attachA = await db.query<{ ok: boolean }>(
      `select walkthru.attach_cloud_transcription_reservation_job($1, $2, $3) as ok`,
      [holdA.reservation_id, JOB, winnerAttempt],
    );
    expect(attachA.rows[0]?.ok).toBe(true);

    // The loser has no attempt; an attach with a stale attempt id is refused.
    const attachB = await db.query<{ ok: boolean }>(
      `select walkthru.attach_cloud_transcription_reservation_job($1, $2, gen_random_uuid()) as ok`,
      [holdB.reservation_id, JOB],
    );
    expect(attachB.rows[0]?.ok).toBe(false);
    await db.query(`select walkthru.release_cloud_transcription_minutes($1)`, [
      holdB.reservation_id,
    ]);

    expect(await holdStatus(db, holdA.reservation_id!)).toBe("reserved");
    expect(await holdStatus(db, holdB.reservation_id!)).toBe("released");

    // 3,460 posted + 60 held for the running job: 90 more does not fit, 80 does.
    expect((await reserve(db, 90)).ok).toBe(false);
    // A retry of the same, still-leased job counts its hold too.
    expect((await reserve(db, 90, JOB)).ok).toBe(false);
    expect((await reserve(db, 80)).ok).toBe(true);
  });

  it("2: a hold is never closed without its usage row, and an unposted succeeded job is posted on expiry", async () => {
    const db = await createWalkthruDb();
    await db.exec(migrationSql());
    const attempt = await setUpRunningJob(db);
    const hold = await reserve(db, 60);
    await db.query(
      `select walkthru.attach_cloud_transcription_reservation_job($1, $2, $3)`,
      [hold.reservation_id, JOB, attempt],
    );

    // Settle with no usage payload and no usage row: refused, hold stays counted.
    const bare = await db.query<{ ok: boolean; settled: boolean }>(
      `select * from walkthru.settle_cloud_transcription_minutes($1, 60, $2)`,
      [hold.reservation_id, JOB],
    );
    expect(bare.rows[0]).toMatchObject({ ok: false, settled: false });
    expect(await holdStatus(db, hold.reservation_id!)).toBe("reserved");

    // The job finishes, but neither settlement nor the fallback insert landed.
    await db.query(
      `update walkthru.ai_jobs set status = 'succeeded', completed_at = now(),
         locked_at = null, locked_by = null,
         result = '{"transcriptionProvider":"cloud"}'::jsonb where id = $1`,
      [JOB],
    );
    await db.query(
      `update walkthru.cloud_transcription_minute_reservations
       set expires_at = now() - interval '1 minute' where id = $1`,
      [hold.reservation_id],
    );
    // The next reserve posts the expired hold as usage instead of dropping it.
    await reserve(db, 1);
    const { rows: usage } = await db.query<{ quantity: number; ai_job_id: string }>(
      `select quantity, ai_job_id from walkthru.billing_usage_events
       where owner_id = $1 and feature = 'cloud_transcription'`,
      [OWNER_A],
    );
    expect(usage).toEqual([{ quantity: 60, ai_job_id: JOB }]);
    expect(await holdStatus(db, hold.reservation_id!)).toBe("settled");
  });

  it("2b: settling without a payload closes the hold only when the usage row already exists", async () => {
    const db = await createWalkthruDb();
    await db.exec(migrationSql());
    const attempt = await setUpRunningJob(db);
    const hold = await reserve(db, 60);
    await db.query(
      `select walkthru.attach_cloud_transcription_reservation_job($1, $2, $3)`,
      [hold.reservation_id, JOB, attempt],
    );
    await db.query(
      `insert into walkthru.billing_usage_events (owner_id, feature, quantity, unit, ai_job_id)
       values ($1, 'cloud_transcription', 60, 'seconds', $2)`,
      [OWNER_A, JOB],
    );
    const settled = await db.query<{ ok: boolean; settled: boolean; usage_recorded: boolean }>(
      `select * from walkthru.settle_cloud_transcription_minutes($1, 60, $2)`,
      [hold.reservation_id, JOB],
    );
    expect(settled.rows[0]).toMatchObject({ ok: true, settled: true, usage_recorded: true });
    // A second settle with a payload adds no second usage row.
    await db.query(
      `select * from walkthru.settle_cloud_transcription_minutes(
         $1, 60, $2, null, $3, 'audio_recordings', 'deepgram', 'nova-3', 'cloud', null, '{}'::jsonb)`,
      [hold.reservation_id, JOB, REC_1],
    );
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from walkthru.billing_usage_events where ai_job_id = $1`,
      [JOB],
    );
    expect(rows[0]?.n).toBe(1);
  });

  it("7: claim and lease renewal run as SECURITY DEFINER with server-role grants only", async () => {
    const db = await createWalkthruDb();
    await db.exec(migrationSql());
    const { rows } = await db.query<{ proname: string; prosecdef: boolean }>(
      `select p.proname, p.prosecdef
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'walkthru' and p.proname in ('claim_ai_job', 'renew_ai_job_lease')
       order by p.proname`,
    );
    expect(rows).toEqual([
      { proname: "claim_ai_job", prosecdef: true },
      { proname: "renew_ai_job_lease", prosecdef: true },
    ]);
    const { rows: grants } = await db.query<{ grantee: string }>(
      `select distinct grantee from information_schema.routine_privileges
       where routine_schema = 'walkthru'
         and routine_name in ('claim_ai_job', 'renew_ai_job_lease')
         and privilege_type = 'EXECUTE'`,
    );
    const grantees = grants.map((row) => row.grantee);
    expect(grantees).toContain("service_role");
    expect(grantees).not.toContain("authenticated");
    expect(grantees).not.toContain("anon");
    expect(grantees).not.toContain("PUBLIC");
  });
});

describe("PR 640 review (Postgres / schema walkthru)", () => {
  const JOB_A = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
  const JOB_B = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2";

  async function runningJob(db: PGlite, id: string, owner: string, key: string) {
    await db.query(
      `insert into walkthru.ai_jobs (
         id, owner_id, walkthrough_id, surface, status, idempotency_key,
         source_table, source_id, source_hash, target_kind, max_attempts
       ) values ($1, $2, $3, 'transcription', 'queued', $4,
         'audio_recordings', $5, $4, 'raw_and_cleaned', 3)`,
      [id, owner, WALK_1, key, REC_1],
    );
    const claim = await db.query<{ attempt: { id: string } }>(
      `select * from walkthru.claim_ai_job('worker', $1, 300)`,
      [id],
    );
    return claim.rows[0]!.attempt.id;
  }

  async function reserve(db: PGlite, owner: string, seconds: number) {
    const { rows } = await db.query<{ ok: boolean; reservation_id: string | null }>(
      `select * from walkthru.reserve_cloud_transcription_minutes($1, $2, 3600, null, null, 900)`,
      [owner, seconds],
    );
    return rows[0]!;
  }

  async function usageFor(db: PGlite, owner: string) {
    const { rows } = await db.query<{ n: number; total: number }>(
      `select count(*)::int as n, coalesce(sum(quantity), 0)::int as total
       from walkthru.billing_usage_events
       where owner_id = $1 and feature = 'cloud_transcription'`,
      [owner],
    );
    return rows[0]!;
  }

  it("does not bill cloud minutes for a job that finished offline when its hold expires", async () => {
    const db = await createWalkthruDb();
    await db.exec(migrationSql());
    const attempt = await runningJob(db, JOB_A, OWNER_A, "k-offline");
    const hold = await reserve(db, OWNER_A, 1800);
    await db.query(`select walkthru.attach_cloud_transcription_reservation_job($1, $2, $3)`, [
      hold.reservation_id,
      JOB_A,
      attempt,
    ]);
    // Auto fell back to offline; the action's release never ran.
    await db.query(
      `update walkthru.ai_jobs set status = 'succeeded', completed_at = now(),
         locked_at = null, locked_by = null,
         result = '{"transcriptionProvider":"offline"}'::jsonb where id = $1`,
      [JOB_A],
    );
    await db.query(
      `update walkthru.cloud_transcription_minute_reservations
       set expires_at = now() - interval '1 minute' where id = $1`,
      [hold.reservation_id],
    );
    await reserve(db, OWNER_A, 1);
    expect(await usageFor(db, OWNER_A)).toEqual({ n: 0, total: 0 });
    const { rows } = await db.query<{ status: string }>(
      `select status from walkthru.cloud_transcription_minute_reservations where id = $1`,
      [hold.reservation_id],
    );
    expect(rows[0]?.status).toBe("released");
  });

  it("never attaches or settles one account's hold against another account's job", async () => {
    const db = await createWalkthruDb();
    await db.exec(migrationSql());
    const attemptB = await runningJob(db, JOB_B, OWNER_B, "k-owner-b");
    const holdA = await reserve(db, OWNER_A, 60);

    const attached = await db.query<{ ok: boolean }>(
      `select walkthru.attach_cloud_transcription_reservation_job($1, $2, $3) as ok`,
      [holdA.reservation_id, JOB_B, attemptB],
    );
    expect(attached.rows[0]?.ok).toBe(false);

    const settled = await db.query<{ ok: boolean; settled: boolean }>(
      `select * from walkthru.settle_cloud_transcription_minutes(
         $1, 60, $2, null, $3, 'audio_recordings', 'deepgram', 'nova-3', 'cloud', null, '{}'::jsonb)`,
      [holdA.reservation_id, JOB_B, REC_1],
    );
    expect(settled.rows[0]).toMatchObject({ ok: false, settled: false });
    expect(await usageFor(db, OWNER_A)).toEqual({ n: 0, total: 0 });
  });

  it("stops counting an expired hold once its running job's lease has lapsed, but keeps a live one", async () => {
    const db = await createWalkthruDb();
    await db.exec(migrationSql());
    await db.query(
      `insert into walkthru.billing_usage_events (owner_id, feature, quantity, unit)
       values ($1, 'cloud_transcription', 3000, 'seconds')`,
      [OWNER_A],
    );
    const attempt = await runningJob(db, JOB_A, OWNER_A, "k-lease");
    const hold = await reserve(db, OWNER_A, 600);
    await db.query(`select walkthru.attach_cloud_transcription_reservation_job($1, $2, $3)`, [
      hold.reservation_id,
      JOB_A,
      attempt,
    ]);
    await db.query(
      `update walkthru.cloud_transcription_minute_reservations
       set expires_at = now() - interval '1 minute' where id = $1`,
      [hold.reservation_id],
    );

    // Lease still live (renewed by the heartbeat): 3000 used + 600 held is full.
    expect((await reserve(db, OWNER_A, 1)).ok).toBe(false);

    // The worker died mid-call: the lease lapses and the hold stops counting.
    await db.query(
      `update walkthru.ai_jobs set locked_at = now() - interval '10 minutes' where id = $1`,
      [JOB_A],
    );
    const after = await reserve(db, OWNER_A, 500);
    expect(after.ok).toBe(true);
    const { rows } = await db.query<{ status: string }>(
      `select status from walkthru.cloud_transcription_minute_reservations where id = $1`,
      [hold.reservation_id],
    );
    expect(rows[0]?.status).toBe("released");
  });
});
