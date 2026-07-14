create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create schema private;
create schema extensions;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function extensions.digest(p_value bytea, p_algorithm text)
returns bytea
language sql
immutable
strict
as $$
  select decode(
    md5(encode(p_value, 'hex')) || md5(encode(p_value, 'hex') || ':second'),
    'hex'
  )
  where p_algorithm = 'sha256';
$$;

create or replace function extensions.digest(p_value text, p_algorithm text)
returns bytea
language sql
immutable
strict
as $$
  select extensions.digest(convert_to(p_value, 'UTF8'), p_algorithm);
$$;

create table auth.users(id uuid primary key);

create table public.organizations(
  id uuid primary key,
  created_by uuid not null
);

create table public.organization_members(
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  user_id uuid not null,
  role text not null,
  status text not null,
  unique (organization_id, user_id)
);

create table public.walkthroughs(
  id uuid primary key,
  owner_id uuid not null,
  organization_id uuid,
  name text not null default 'Walkthrough',
  address text,
  status text not null default 'draft',
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.floors(
  id uuid primary key,
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  active_asset_id uuid,
  name text not null default 'Floor',
  level_index integer not null default 0,
  deleted_at timestamptz
);

create table public.floor_assets(
  id uuid primary key,
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  floor_id uuid not null,
  kind text not null,
  format text not null,
  source_asset_id uuid,
  version integer not null default 1,
  storage_path text not null default 'floor.pdf',
  original_filename text not null default 'floor.pdf',
  width integer,
  height integer,
  deleted_at timestamptz
);

create table public.share_links(
  token_hash text primary key,
  walkthrough_id uuid not null,
  revoked_at timestamptz,
  expires_at timestamptz not null,
  view_count integer not null default 0,
  last_viewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.nodes(
  id uuid primary key,
  walkthrough_id uuid not null,
  floor_id uuid not null,
  title text not null,
  page_index integer,
  x_pct double precision,
  y_pct double precision,
  x double precision,
  y double precision,
  updated_at timestamptz not null default now(),
  node_type_id uuid,
  created_during_recording_id uuid,
  deleted_at timestamptz
);

create table public.media_assets(
  id uuid primary key,
  walkthrough_id uuid not null,
  kind text not null,
  node_id uuid,
  captured_at_ms bigint not null default 0,
  storage_path text not null,
  created_during_recording_id uuid,
  deleted_at timestamptz
);

create table public.notes(
  id uuid primary key,
  walkthrough_id uuid not null,
  node_id uuid,
  floor_id uuid,
  input_kind text not null,
  text text,
  updated_at timestamptz not null default now(),
  created_during_recording_id uuid,
  deleted_at timestamptz
);

create table public.audio_recordings(
  id uuid primary key,
  walkthrough_id uuid not null,
  duration_ms bigint,
  storage_path text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  paused_at timestamptz,
  paused_duration_ms bigint not null default 0,
  deleted_at timestamptz
);

create table public.transcripts(
  id uuid primary key,
  walkthrough_id uuid not null,
  recording_id uuid,
  kind text not null,
  storage_path text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.action_items(
  id uuid primary key,
  walkthrough_id uuid not null,
  transcript_id uuid,
  title text not null,
  status text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table private.walkthrough_upload_scaffolds(
  walkthrough_id uuid primary key,
  status text not null
);

create or replace function public.get_public_share_walkthrough(p_token text)
returns table (
  link_created_at timestamptz,
  link_expires_at timestamptz,
  walkthrough jsonb,
  floors jsonb,
  nodes jsonb,
  media_assets jsonb,
  notes jsonb,
  audio_recordings jsonb,
  transcripts jsonb,
  action_items jsonb
)
language sql
security definer
set search_path = ''
as $$
  select
    null::timestamptz,
    null::timestamptz,
    null::jsonb,
    '[]'::jsonb,
    '[]'::jsonb,
    '[]'::jsonb,
    '[]'::jsonb,
    '[]'::jsonb,
    '[]'::jsonb,
    '[]'::jsonb
  where false;
$$;

revoke all on function public.get_public_share_walkthrough(text)
  from public, anon, authenticated;
grant execute on function public.get_public_share_walkthrough(text)
  to service_role;

create or replace function private.user_can_write_walkthrough(
  p_user_id uuid,
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select p_user_id is not null
    and p_walkthrough_id is not null
    and exists (
      select 1
      from public.walkthroughs walkthrough
      where walkthrough.id = p_walkthrough_id
        and walkthrough.deleted_at is null
        and (
          (
            walkthrough.organization_id is null
            and walkthrough.owner_id = p_user_id
          )
          or (
            walkthrough.organization_id is not null
            and exists (
              select 1
              from public.organization_members member
              where member.organization_id = walkthrough.organization_id
                and member.user_id = p_user_id
                and member.status = 'active'
            )
          )
        )
    );
$$;

create or replace function private.current_user_can_write_walkthrough(
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public, private
stable
as $$
  select private.user_can_write_walkthrough(
      (select auth.uid()),
      p_walkthrough_id
    )
    and not exists (
      select 1
      from private.walkthrough_upload_scaffolds scaffold
      where scaffold.walkthrough_id = p_walkthrough_id
        and scaffold.status = 'pending'
    );
$$;

create or replace function private.current_user_can_read_walkthrough(
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public, private
stable
as $$
  select private.current_user_can_write_walkthrough(p_walkthrough_id);
$$;

create or replace function private.lock_actor_walkthrough_write_access(
  p_actor_id uuid,
  p_walkthrough_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_owner_id uuid;
  v_organization_id uuid;
begin
  select walkthrough.owner_id, walkthrough.organization_id
    into v_owner_id, v_organization_id
  from public.walkthroughs walkthrough
  where walkthrough.id = p_walkthrough_id
    and walkthrough.deleted_at is null
  for share;
  if not found then
    raise exception 'walkthrough write authorization failed'
      using errcode = '42501';
  end if;

  if v_organization_id is null then
    if v_owner_id is distinct from p_actor_id then
      raise exception 'walkthrough write authorization failed'
        using errcode = '42501';
    end if;
  else
    perform 1
    from public.organization_members member
    where member.organization_id = v_organization_id
      and member.user_id = p_actor_id
      and member.status = 'active'
    for share;
    if not found then
      raise exception 'walkthrough write authorization failed'
        using errcode = '42501';
    end if;
  end if;

  return v_organization_id;
end;
$$;

revoke all on function private.user_can_write_walkthrough(uuid, uuid)
  from public, anon, authenticated;
revoke all on function private.current_user_can_write_walkthrough(uuid)
  from public, anon;
revoke all on function private.current_user_can_read_walkthrough(uuid)
  from public, anon;
revoke all on function private.lock_actor_walkthrough_write_access(uuid, uuid)
  from public, anon, authenticated;

grant usage on schema auth, private to authenticated, service_role;
grant execute on function auth.uid() to authenticated, service_role;
grant execute on function private.current_user_can_write_walkthrough(uuid)
  to authenticated;
grant execute on function private.current_user_can_read_walkthrough(uuid)
  to authenticated;
grant select on public.walkthroughs, public.floors, public.floor_assets
  to authenticated;
