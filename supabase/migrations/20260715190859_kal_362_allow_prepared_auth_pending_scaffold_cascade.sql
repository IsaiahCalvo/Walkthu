-- KAL-362: a prepared Auth cascade must remove a pending upload scaffold
-- together with its personal walkthrough. Keep the exception bound to the
-- exact durable Auth-cascade predicate; all direct deletes remain blocked.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '30s';
set local search_path = pg_catalog;

select pg_advisory_xact_lock(
  hashtextextended('walkthru:kal-362:account-deletion', 0)
);

do $$
declare
  v_scaffold_definition text;
  v_walkthrough_definition text;
begin
  if to_regclass('private.account_deletion_requests') is null
     or to_regprocedure(
       'private.is_supabase_auth_user_delete_cascade(uuid,uuid)'
     ) is null
     or to_regprocedure(
       'private.protect_pending_upload_scaffold_delete()'
     ) is null
     or to_regprocedure(
       'private.enforce_pending_walkthrough_scaffold()'
     ) is null then
    raise exception 'KAL-187 and KAL-362 pending scaffold guards are required';
  end if;

  select lower(pg_catalog.pg_get_functiondef(
    'private.protect_pending_upload_scaffold_delete()'::regprocedure
  )) into v_scaffold_definition;
  select lower(pg_catalog.pg_get_functiondef(
    'private.enforce_pending_walkthrough_scaffold()'::regprocedure
  )) into v_walkthrough_definition;

  if position(
       'pending upload scaffold is server-managed' in v_scaffold_definition
     ) = 0
     or position(
       'pending upload scaffold is server-managed' in v_walkthrough_definition
     ) = 0
     or position(
       'is_supabase_auth_user_delete_cascade' in v_scaffold_definition
     ) > 0
     or position(
       'is_supabase_auth_user_delete_cascade' in v_walkthrough_definition
     ) > 0 then
    raise exception 'KAL-187 pending scaffold guards have unexpected definitions';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_trigger trigger
    where trigger.tgrelid =
        'private.walkthrough_upload_scaffolds'::regclass
      and trigger.tgname = 'protect_pending_upload_scaffold_delete'
      and trigger.tgfoid =
        'private.protect_pending_upload_scaffold_delete()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 11
      and not trigger.tgisinternal
  ) or not exists (
    select 1
    from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'public.walkthroughs'::regclass
      and trigger.tgname = 'enforce_pending_walkthrough_scaffold'
      and trigger.tgfoid =
        'private.enforce_pending_walkthrough_scaffold()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 27
      and not trigger.tgisinternal
  ) then
    raise exception 'KAL-187 exact pending scaffold triggers are required';
  end if;
end;
$$;

create or replace function private.protect_pending_upload_scaffold_delete()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if old.status = 'pending'
     and not private.is_trusted_audio_server_request()
     and not private.is_supabase_auth_user_delete_cascade(
       old.actor_id, old.walkthrough_id
     ) then
    raise exception 'pending upload scaffold is server-managed'
      using errcode = '42501';
  end if;
  return old;
end;
$$;

create or replace function private.enforce_pending_walkthrough_scaffold()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_walkthrough_id uuid := case when tg_op = 'DELETE' then old.id else new.id end;
begin
  if private.is_trusted_audio_server_request() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE'
     and private.is_supabase_auth_user_delete_cascade(old.owner_id, old.id) then
    return old;
  end if;
  if tg_op = 'UPDATE' and (
    new.id is distinct from old.id
    or new.owner_id is distinct from old.owner_id
    or new.organization_id is distinct from old.organization_id
  ) then
    raise exception 'walkthrough identity is immutable'
      using errcode = '42501';
  end if;
  if exists (
    select 1 from private.walkthrough_upload_scaffolds pending
    where pending.walkthrough_id = v_walkthrough_id
      and pending.status = 'pending'
  ) then
    raise exception 'pending upload scaffold is server-managed'
      using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function private.protect_pending_upload_scaffold_delete()
  from public, anon, authenticated, service_role, supabase_auth_admin;
revoke all on function private.enforce_pending_walkthrough_scaffold()
  from public, anon, authenticated, service_role, supabase_auth_admin;

do $$
declare
  v_scaffold_definition text;
  v_walkthrough_definition text;
begin
  select lower(pg_catalog.pg_get_functiondef(
    'private.protect_pending_upload_scaffold_delete()'::regprocedure
  )) into v_scaffold_definition;
  select lower(pg_catalog.pg_get_functiondef(
    'private.enforce_pending_walkthrough_scaffold()'::regprocedure
  )) into v_walkthrough_definition;
  if position(
       'is_supabase_auth_user_delete_cascade' in v_scaffold_definition
     ) = 0
     or position('old.actor_id' in v_scaffold_definition) = 0
     or position('old.walkthrough_id' in v_scaffold_definition) = 0
     or position(
       'is_supabase_auth_user_delete_cascade' in v_walkthrough_definition
     ) = 0
     or position('old.owner_id' in v_walkthrough_definition) = 0
     or position('old.id' in v_walkthrough_definition) = 0 then
    raise exception 'KAL-362 pending scaffold Auth-cascade postcondition failed';
  end if;
end;
$$;

commit;
