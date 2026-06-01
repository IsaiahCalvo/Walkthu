alter table public.billing_usage_events
  add column if not exists ai_job_id uuid,
  add column if not exists provider_name text,
  add column if not exists provider_model text,
  add column if not exists provider_profile text,
  add column if not exists provider_request_id text;

alter table public.billing_usage_events
  add constraint billing_usage_events_ai_job_id_fkey
    foreign key (ai_job_id) references public.ai_jobs(id) on delete set null;

create index if not exists billing_usage_events_ai_job_id_idx
  on public.billing_usage_events(ai_job_id)
  where ai_job_id is not null;

create index if not exists billing_usage_events_provider_request_idx
  on public.billing_usage_events(provider_name, provider_request_id)
  where provider_request_id is not null;

create unique index if not exists billing_usage_events_owner_feature_ai_job_uidx
  on public.billing_usage_events(owner_id, feature, ai_job_id)
  where ai_job_id is not null;

create unique index if not exists billing_usage_events_owner_feature_provider_request_uidx
  on public.billing_usage_events(
    owner_id,
    feature,
    coalesce(provider_name, ''),
    provider_request_id
  )
  where provider_request_id is not null;
