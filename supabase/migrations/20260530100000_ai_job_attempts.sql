create table public.ai_job_attempts (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.ai_jobs(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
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

create index ai_job_attempts_job_created_idx
  on public.ai_job_attempts (job_id, created_at desc);

create index ai_job_attempts_owner_walkthrough_idx
  on public.ai_job_attempts (owner_id, walkthrough_id, created_at desc);

create index ai_job_attempts_status_idx
  on public.ai_job_attempts (status, created_at desc);

drop trigger if exists set_ai_job_attempts_updated_at on public.ai_job_attempts;
create trigger set_ai_job_attempts_updated_at
  before update on public.ai_job_attempts
  for each row execute function app_private.set_updated_at();

alter table public.ai_job_attempts enable row level security;

create policy ai_job_attempts_owner_or_org_all on public.ai_job_attempts
  for all
  to authenticated
  using (
    owner_id = (select auth.uid())
    or (
      organization_id is not null
      and private.is_org_member(organization_id)
    )
  )
  with check (
    owner_id = (select auth.uid())
    or (
      organization_id is not null
      and private.is_org_member(organization_id)
    )
  );

revoke all on public.ai_job_attempts from anon;
grant select, insert, update on public.ai_job_attempts to authenticated;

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
begin
  if nullif(trim(coalesce(p_worker_id, '')), '') is null then
    raise exception 'worker id is required';
  end if;

  with candidate as (
    select id
    from public.ai_jobs
    where (p_job_id is null or id = p_job_id)
      and status in ('queued', 'retrying')
      and run_after <= now()
      and (
        locked_at is null
        or locked_at < now() - make_interval(secs => v_lease_seconds)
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
grant execute on function public.claim_ai_job(text, uuid, integer) to authenticated;
