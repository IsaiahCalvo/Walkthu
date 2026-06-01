create table public.tts_assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  generation_job_id uuid references public.ai_jobs(id) on delete set null,
  anchor_type text not null,
  anchor_json jsonb not null default '{}'::jsonb,
  anchor_hash text not null,
  anchor_text_hash text not null,
  source_table text not null,
  source_id uuid not null,
  source_revision text,
  source_hash text,
  source_updated_at timestamptz,
  provider_name text,
  provider_model text,
  provider_profile text,
  voice_id text not null,
  voice_settings jsonb not null default '{}'::jsonb,
  storage_path text unique,
  duration_ms integer,
  mime_type text,
  is_current boolean not null default true,
  stale_at timestamptz,
  superseded_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tts_assets_anchor_type_check
    check (
      anchor_type in (
        'document',
        'note_text',
        'page_region',
        'pin',
        'transcript_text'
      )
    ),
  constraint tts_assets_anchor_hash_check check (length(trim(anchor_hash)) > 0),
  constraint tts_assets_anchor_text_hash_check check (length(trim(anchor_text_hash)) > 0),
  constraint tts_assets_source_table_check check (length(trim(source_table)) > 0),
  constraint tts_assets_voice_id_check check (length(trim(voice_id)) > 0),
  constraint tts_assets_duration_check
    check (duration_ms is null or duration_ms >= 0),
  constraint tts_assets_storage_pair_check
    check (
      (storage_path is null and mime_type is null and duration_ms is null)
      or (storage_path is not null and mime_type is not null)
    )
);

create index tts_assets_generation_job_id_idx
  on public.tts_assets(generation_job_id)
  where generation_job_id is not null;

create index tts_assets_walkthrough_anchor_current_idx
  on public.tts_assets(walkthrough_id, anchor_type, anchor_hash, created_at desc)
  where deleted_at is null
    and is_current = true
    and superseded_at is null;

create index tts_assets_source_lookup_idx
  on public.tts_assets(source_table, source_id, anchor_text_hash, created_at desc)
  where deleted_at is null;

create index tts_assets_stale_lookup_idx
  on public.tts_assets(walkthrough_id, stale_at desc)
  where deleted_at is null
    and stale_at is not null
    and superseded_at is null;

create index tts_assets_superseded_lookup_idx
  on public.tts_assets(walkthrough_id, superseded_at desc)
  where deleted_at is null
    and superseded_at is not null;

create index tts_assets_deleted_cleanup_idx
  on public.tts_assets(deleted_at)
  where deleted_at is not null;

drop trigger if exists set_tts_assets_updated_at on public.tts_assets;
create trigger set_tts_assets_updated_at
  before update on public.tts_assets
  for each row execute function app_private.set_updated_at();

alter table public.tts_assets enable row level security;

create policy tts_assets_owner_or_org_all on public.tts_assets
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

revoke all on public.tts_assets from anon;
grant select, insert, update on public.tts_assets to authenticated;
