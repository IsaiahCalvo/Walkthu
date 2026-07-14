-- Minimal production-shaped Supabase surface for the executable KAL-321
-- migration contract tests. PGlite runs PostgreSQL 17 in-process; no Docker or
-- live project writes are involved.

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create schema private;
create schema storage;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select jsonb_build_object('role', current_user::text);
$$;

create or replace function storage.foldername(p_name text)
returns text[]
language sql
immutable
strict
as $$
  select string_to_array(p_name, '/');
$$;

create table public.organizations (
  id uuid primary key,
  created_by uuid not null,
  created_at timestamptz not null default now()
);

create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  user_id uuid not null,
  role text not null,
  status text not null,
  joined_at timestamptz,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create table public.walkthroughs (
  id uuid primary key,
  owner_id uuid not null,
  organization_id uuid,
  client_id text not null,
  version integer not null default 1,
  name text not null default 'Walkthrough',
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.audio_recordings (
  id uuid primary key,
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  client_id text not null,
  version integer not null default 1,
  storage_path text unique,
  duration_ms integer,
  started_at timestamptz not null,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.floor_assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  storage_path text unique,
  deleted_at timestamptz
);

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  storage_path text unique,
  deleted_at timestamptz
);

create table public.transcripts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  recording_id uuid,
  storage_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.tts_assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  storage_path text unique,
  deleted_at timestamptz
);

create table public.movement_paths (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  path_storage_path text,
  deleted_at timestamptz
);

create table public.node_types (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid,
  icon_storage_path text,
  deleted_at timestamptz
);

create table public.audio_ranges (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  recording_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.transcript_cues (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  recording_id uuid,
  transcript_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.transcript_insights (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  walkthrough_id uuid not null,
  recording_id uuid,
  transcript_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.action_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  transcript_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null,
  name text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bucket_id, name)
);

create or replace function private.current_user_can_write_walkthrough(
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select exists (
    select 1
    from public.walkthroughs w
    where w.id = p_walkthrough_id
      and w.deleted_at is null
      and (
        (w.organization_id is null and w.owner_id = (select auth.uid()))
        or (w.organization_id is not null and exists (
          select 1 from public.organization_members m
          where m.organization_id = w.organization_id
            and m.user_id = (select auth.uid())
            and m.status = 'active'
        ))
      )
  );
$$;

alter table public.walkthroughs enable row level security;
alter table public.audio_recordings enable row level security;
alter table storage.objects enable row level security;

create policy walkthroughs_owner_or_org_all on public.walkthroughs
  for all to authenticated
  using (
    owner_id = (select auth.uid())
    or (
      organization_id is not null
      and exists (
        select 1 from public.organization_members member
        where member.organization_id = walkthroughs.organization_id
          and member.user_id = (select auth.uid())
          and member.status = 'active'
      )
    )
  )
  with check (
    owner_id = (select auth.uid())
    or (
      organization_id is not null
      and exists (
        select 1 from public.organization_members member
        where member.organization_id = walkthroughs.organization_id
          and member.user_id = (select auth.uid())
          and member.status = 'active'
      )
    )
  );

create policy audio_recordings_owner_or_org_all on public.audio_recordings
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

create policy walkthrough_assets_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy walkthrough_assets_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

grant usage on schema public, storage, auth to authenticated, service_role;
grant execute on function auth.uid(), auth.jwt(), storage.foldername(text)
  to authenticated, service_role;
grant select on public.organization_members, public.walkthroughs
  to authenticated;
grant select, insert, update, delete on public.walkthroughs,
  public.audio_recordings to authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
grant all on all tables in schema public, storage to service_role;
grant all on all sequences in schema public, storage to service_role;
