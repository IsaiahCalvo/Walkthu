create table public.ai_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  parent_job_id uuid references public.ai_jobs(id) on delete set null,
  supersedes_job_id uuid references public.ai_jobs(id) on delete set null,
  superseded_by_job_id uuid references public.ai_jobs(id) on delete set null,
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
  on public.ai_jobs (owner_id, surface, idempotency_key)
  where status in ('queued', 'running', 'retrying', 'succeeded');

create index ai_jobs_owner_walkthrough_status_idx
  on public.ai_jobs (owner_id, walkthrough_id, status, run_after);

create index ai_jobs_walkthrough_created_idx
  on public.ai_jobs (walkthrough_id, created_at desc);

create index ai_jobs_source_idx
  on public.ai_jobs (source_table, source_id, surface, created_at desc);

create index ai_jobs_runnable_idx
  on public.ai_jobs (status, run_after, created_at)
  where status in ('queued', 'retrying');

create index ai_jobs_parent_job_idx
  on public.ai_jobs (parent_job_id)
  where parent_job_id is not null;

create index ai_jobs_supersedes_job_idx
  on public.ai_jobs (supersedes_job_id)
  where supersedes_job_id is not null;

create index ai_jobs_superseded_by_job_idx
  on public.ai_jobs (superseded_by_job_id)
  where superseded_by_job_id is not null;

drop trigger if exists set_ai_jobs_updated_at on public.ai_jobs;
create trigger set_ai_jobs_updated_at
  before update on public.ai_jobs
  for each row execute function app_private.set_updated_at();

alter table public.ai_jobs enable row level security;

create policy ai_jobs_owner_or_org_all on public.ai_jobs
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

revoke all on public.ai_jobs from anon;
grant select, insert, update on public.ai_jobs to authenticated;
