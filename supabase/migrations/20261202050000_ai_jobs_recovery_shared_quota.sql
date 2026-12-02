-- Walkthru #626, #628, #630:
-- 1) #628: Enforce one active/completed AI job per walkthrough, surface, and
--    idempotency_key (and at most one in-flight job per recording version +
--    output type) across editors, keeping owner_id as the requesting user.
-- 2) #626: Allow claim_ai_job to reclaim due queued/retrying jobs AND
--    expired-lease running jobs while attempts < max_attempts, marking stale
--    attempts failed and failing exhausted stuck jobs.
-- 3) #630: Add per-account cloud transcription minute reservations with
--    atomic reserve/admit, settle, and release functions.
--
-- NOTE: Walkthru DB changes ship via the Survey repo migrations. Do NOT apply
-- directly from Walkthru.

-- ── #628: Shared-walkthrough deduplication across editors ────────────────────

drop index if exists public.ai_jobs_owner_surface_idempotency_active_idx;

create unique index if not exists ai_jobs_walkthrough_surface_idempotency_active_idx
  on public.ai_jobs (walkthrough_id, surface, idempotency_key)
  where status in ('queued', 'running', 'retrying', 'succeeded');

create unique index if not exists ai_jobs_walkthrough_source_target_inflight_idx
  on public.ai_jobs (
    walkthrough_id,
    surface,
    source_table,
    source_id,
    coalesce(source_hash, ''),
    coalesce(target_kind, '')
  )
  where status in ('queued', 'running', 'retrying');

-- ── #626: Recover stuck queued, due retrying, and expired-lease running jobs ─

create or replace function public.claim_ai_job(
  p_worker_id text,
  p_job_id uuid default null,
  p_lease_seconds integer default 300
)
returns table(job jsonb, attempt jsonb)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_job public.ai_jobs%rowtype;
  v_attempt public.ai_job_attempts%rowtype;
  v_lease_seconds integer := greatest(coalesce(p_lease_seconds, 300), 60);
  v_lease_cutoff timestamptz := now() - make_interval(secs => v_lease_seconds);
begin
  if nullif(trim(coalesce(p_worker_id, '')), '') is null then
    raise exception 'worker id is required';
  end if;

  -- Fail exhausted stuck jobs so callers are never permanently locked out.
  with exhausted as (
    update public.ai_jobs j
    set
      status = 'failed',
      locked_at = null,
      locked_by = null,
      completed_at = coalesce(j.completed_at, now()),
      error_code = coalesce(j.error_code, 'unknown'),
      error_message = coalesce(
        j.error_message,
        'The job failed. Retry or contact support if it continues.'
      )
    where (p_job_id is null or j.id = p_job_id)
      and j.attempts >= j.max_attempts
      and (
        (j.status in ('queued', 'retrying') and j.run_after <= now())
        or (j.status = 'running' and j.locked_at is not null and j.locked_at < v_lease_cutoff)
      )
    returning j.id
  )
  update public.ai_job_attempts a
  set
    status = 'failed',
    completed_at = now(),
    error_code = coalesce(a.error_code, 'unknown'),
    error_message = coalesce(
      a.error_message,
      'The job failed. Retry or contact support if it continues.'
    )
  from exhausted e
  where a.job_id = e.id
    and a.status = 'running';

  with candidate as (
    select id
    from public.ai_jobs
    where (p_job_id is null or id = p_job_id)
      and attempts < max_attempts
      and (
        (
          status in ('queued', 'retrying')
          and run_after <= now()
          and (locked_at is null or locked_at < v_lease_cutoff)
        )
        or (
          status = 'running'
          and locked_at is not null
          and locked_at < v_lease_cutoff
        )
      )
    order by run_after asc, created_at asc
    for update skip locked
    limit 1
  ),
  claimed as (
    update public.ai_jobs j
    set
      status = 'running',
      attempts = j.attempts + 1,
      locked_at = now(),
      locked_by = p_worker_id,
      started_at = coalesce(j.started_at, now()),
      completed_at = null,
      canceled_at = null,
      error_code = null,
      error_message = null
    from candidate c
    where j.id = c.id
    returning j.*
  )
  select * into v_job from claimed;

  if not found then
    return;
  end if;

  -- Close any prior attempt left running after a lease expiry.
  update public.ai_job_attempts
  set
    status = 'failed',
    completed_at = now(),
    error_code = coalesce(error_code, 'provider_timeout'),
    error_message = coalesce(error_message, 'The provider timed out. Retry in a moment.')
  where job_id = v_job.id
    and status = 'running';

  insert into public.ai_job_attempts (
    job_id,
    owner_id,
    organization_id,
    walkthrough_id,
    surface,
    attempt_number,
    worker_id,
    provider_name,
    provider_model,
    provider_request_id,
    status,
    metadata
  )
  values (
    v_job.id,
    v_job.owner_id,
    v_job.organization_id,
    v_job.walkthrough_id,
    v_job.surface,
    v_job.attempts,
    p_worker_id,
    v_job.provider_name,
    v_job.provider_model,
    v_job.provider_request_id,
    'running',
    jsonb_build_object('claimedAt', now())
  )
  returning * into v_attempt;

  return query select to_jsonb(v_job), to_jsonb(v_attempt);
end;
$$;

revoke all on function public.claim_ai_job(text, uuid, integer) from public;
grant execute on function public.claim_ai_job(text, uuid, integer) to authenticated, service_role;

-- ── #630: Per-account cloud transcription minute reservations ────────────────

create table if not exists public.cloud_transcription_minute_reservations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  ai_job_id uuid references public.ai_jobs(id) on delete set null,
  billing_month date not null,
  reserved_seconds integer not null check (reserved_seconds > 0),
  settled_seconds integer check (settled_seconds is null or settled_seconds >= 0),
  status text not null default 'reserved'
    check (status in ('reserved', 'settled', 'released')),
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists cloud_transcription_minute_reservations_owner_month_idx
  on public.cloud_transcription_minute_reservations (owner_id, billing_month, status, expires_at);

create unique index if not exists cloud_transcription_minute_reservations_job_active_idx
  on public.cloud_transcription_minute_reservations (ai_job_id)
  where ai_job_id is not null and status = 'reserved';

drop trigger if exists set_cloud_transcription_minute_reservations_updated_at
  on public.cloud_transcription_minute_reservations;
create trigger set_cloud_transcription_minute_reservations_updated_at
  before update on public.cloud_transcription_minute_reservations
  for each row execute function app_private.set_updated_at();

alter table public.cloud_transcription_minute_reservations enable row level security;

drop policy if exists cloud_transcription_minute_reservations_owner_select
  on public.cloud_transcription_minute_reservations;
create policy cloud_transcription_minute_reservations_owner_select
  on public.cloud_transcription_minute_reservations
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.cloud_transcription_minute_reservations from anon, authenticated;
grant select on public.cloud_transcription_minute_reservations to authenticated;
grant select, insert, update, delete on public.cloud_transcription_minute_reservations to service_role;

create or replace function public.reserve_cloud_transcription_minutes(
  p_owner_id uuid,
  p_requested_seconds integer,
  p_monthly_limit_seconds integer,
  p_count_limit integer default null,
  p_ai_job_id uuid default null,
  p_ttl_seconds integer default 900
)
returns table(ok boolean, reservation_id uuid, reason text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_month_start timestamptz := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';
  v_billing_month date := (v_month_start at time zone 'UTC')::date;
  v_requested integer := greatest(1, coalesce(p_requested_seconds, 0));
  v_ttl_seconds integer := greatest(60, coalesce(p_ttl_seconds, 900));
  v_used_seconds bigint := 0;
  v_used_count integer := 0;
  v_reserved_seconds bigint := 0;
  v_reserved_count integer := 0;
  v_reservation_id uuid;
begin
  if p_owner_id is null then
    return query select false, null::uuid, 'Account reference is required.'::text;
    return;
  end if;

  if p_monthly_limit_seconds is not null and p_monthly_limit_seconds <= 0 then
    return query select false, null::uuid, 'Cloud transcription is not included on this plan.'::text;
    return;
  end if;

  -- Serialize reservations per account and billing month in this transaction.
  perform pg_advisory_xact_lock(
    hashtextextended('cloud_transcription_minutes:' || p_owner_id::text || ':' || v_billing_month::text, 0)
  );

  update public.cloud_transcription_minute_reservations
  set status = 'released'
  where owner_id = p_owner_id
    and billing_month = v_billing_month
    and status = 'reserved'
    and expires_at <= now();

  select
    coalesce(sum(quantity), 0)::bigint,
    count(*)::integer
  into v_used_seconds, v_used_count
  from public.billing_usage_events
  where owner_id = p_owner_id
    and feature = 'cloud_transcription'
    and created_at >= v_month_start;

  select
    coalesce(sum(reserved_seconds), 0)::bigint,
    count(*)::integer
  into v_reserved_seconds, v_reserved_count
  from public.cloud_transcription_minute_reservations
  where owner_id = p_owner_id
    and billing_month = v_billing_month
    and status = 'reserved'
    and expires_at > now();

  if p_count_limit is not null and (v_used_count + v_reserved_count) >= p_count_limit then
    return query select
      false,
      null::uuid,
      format('Free accounts include %s cloud transcriptions total.', p_count_limit)::text;
    return;
  end if;

  if p_monthly_limit_seconds is not null
     and (v_used_seconds + v_reserved_seconds + v_requested) > p_monthly_limit_seconds then
    return query select
      false,
      null::uuid,
      'Monthly cloud transcription limit reached for this plan.'::text;
    return;
  end if;

  insert into public.cloud_transcription_minute_reservations (
    owner_id,
    ai_job_id,
    billing_month,
    reserved_seconds,
    status,
    expires_at
  )
  values (
    p_owner_id,
    p_ai_job_id,
    v_billing_month,
    v_requested,
    'reserved',
    now() + make_interval(secs => v_ttl_seconds)
  )
  returning id into v_reservation_id;

  return query select true, v_reservation_id, null::text;
end;
$$;

create or replace function public.settle_cloud_transcription_minutes(
  p_reservation_id uuid,
  p_actual_seconds integer,
  p_ai_job_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_reservation_id is null then
    return;
  end if;

  update public.cloud_transcription_minute_reservations
  set
    status = 'settled',
    settled_seconds = greatest(0, coalesce(p_actual_seconds, 0)),
    ai_job_id = coalesce(p_ai_job_id, ai_job_id)
  where id = p_reservation_id
    and status = 'reserved';
end;
$$;

create or replace function public.release_cloud_transcription_minutes(
  p_reservation_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_reservation_id is null then
    return;
  end if;

  update public.cloud_transcription_minute_reservations
  set
    status = 'released',
    settled_seconds = 0
  where id = p_reservation_id
    and status = 'reserved';
end;
$$;

revoke all on function public.reserve_cloud_transcription_minutes(uuid, integer, integer, integer, uuid, integer) from public, anon, authenticated;
grant execute on function public.reserve_cloud_transcription_minutes(uuid, integer, integer, integer, uuid, integer) to service_role;

revoke all on function public.settle_cloud_transcription_minutes(uuid, integer, uuid) from public, anon, authenticated;
grant execute on function public.settle_cloud_transcription_minutes(uuid, integer, uuid) to service_role;

revoke all on function public.release_cloud_transcription_minutes(uuid) from public, anon, authenticated;
grant execute on function public.release_cloud_transcription_minutes(uuid) to service_role;
