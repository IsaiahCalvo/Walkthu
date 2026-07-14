-- Focused production-shaped KAL-187 surface for KAL-351 PGlite tests.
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

create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'role',
    coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user::text)
  );
$$;

-- PGlite does not bundle pgcrypto. This deterministic 32-byte test double
-- exercises receipt hashing/equality; linked Supabase uses pgcrypto SHA-256.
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

create table public.organizations (
  id uuid primary key,
  created_by uuid not null
);

create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  user_id uuid not null,
  role text not null,
  status text not null,
  unique (organization_id, user_id)
);

create table public.walkthroughs (
  id uuid primary key,
  owner_id uuid not null,
  organization_id uuid,
  deleted_at timestamptz
);

create table public.floors (
  id uuid primary key,
  owner_id uuid not null,
  walkthrough_id uuid not null,
  client_id text not null,
  version integer not null default 1,
  name text not null,
  level_index integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.annotations (
  id uuid primary key,
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  floor_id uuid,
  page_index integer not null default 0,
  kind text not null default 'pen',
  stroke jsonb not null,
  client_id uuid not null default gen_random_uuid(),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table private.walkthrough_upload_scaffolds (
  walkthrough_id uuid primary key,
  actor_id uuid not null,
  status text not null default 'pending'
);

create or replace function private.user_can_access_pending_walkthrough(
  p_user_id uuid,
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, private
stable
as $$
  select p_user_id is not null
    and p_walkthrough_id is not null
    and not exists (
      select 1
      from private.walkthrough_upload_scaffolds scaffold
      where scaffold.walkthrough_id = p_walkthrough_id
        and scaffold.status = 'pending'
        and scaffold.actor_id is distinct from p_user_id
    );
$$;

revoke all on function private.user_can_access_pending_walkthrough(uuid, uuid)
  from public, anon, authenticated;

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
          (walkthrough.organization_id is null and walkthrough.owner_id = p_user_id)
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

create or replace function private.is_trusted_audio_server_request()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select coalesce((select auth.jwt() ->> 'role'), '') = 'service_role'
    or session_user in ('postgres', 'supabase_admin');
$$;

create or replace function private.enforce_row_owner_can_write_walkthrough()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_organization_id uuid;
  v_trusted boolean := private.is_trusted_audio_server_request();
begin
  if tg_op = 'UPDATE'
     and not v_trusted
     and (
       new.owner_id is distinct from old.owner_id
       or new.walkthrough_id is distinct from old.walkthrough_id
     ) then
    raise exception 'child row identity is immutable' using errcode = '42501';
  end if;

  select walkthrough.organization_id into v_organization_id
  from public.walkthroughs walkthrough
  where walkthrough.id = new.walkthrough_id;
  if not found then
    raise exception 'parent walkthrough does not exist' using errcode = '23503';
  end if;
  new.organization_id := v_organization_id;

  if v_trusted then
    return new;
  end if;
  if exists (
    select 1
    from private.walkthrough_upload_scaffolds pending
    where pending.walkthrough_id = new.walkthrough_id
      and pending.status = 'pending'
  ) then
    raise exception 'pending upload scaffold is server-managed'
      using errcode = '42501';
  end if;
  if v_actor_id is null
     or not private.user_can_write_walkthrough(v_actor_id, new.walkthrough_id) then
    raise exception 'actor cannot write parent walkthrough' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' and new.owner_id is distinct from v_actor_id then
    raise exception 'child row owner must match actor' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.enforce_row_owner_can_write_walkthrough()
  from public, anon, authenticated;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.annotations
  for each row execute function private.enforce_row_owner_can_write_walkthrough();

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

revoke all on function private.lock_actor_walkthrough_write_access(uuid, uuid)
  from public, anon, authenticated;

grant usage on schema auth to authenticated;
grant usage on schema private to authenticated;
grant execute on function auth.uid() to authenticated;
grant select, insert, update on public.annotations to authenticated;
