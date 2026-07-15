-- KAL-355 re-forward companion for KAL-362. KAL-321 recreates the protected
-- deletion functions and KAL-187 recreates Storage write policies, so reapply
-- only KAL-362's narrow Auth-cascade exception and upload freeze afterward.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '30s';
set local search_path = pg_catalog;

select pg_advisory_xact_lock(
  hashtextextended('walkthru:kal-355:composite-database-rollback', 0)
);

do $$
declare
  v_generation_expression text;
begin
  if to_regclass('private.account_deletion_requests') is null
     or to_regclass(
       'private.account_deletion_organization_candidates'
     ) is null
     or to_regclass(
       'private.account_deletion_organization_transfers'
     ) is null
     or to_regprocedure('private.current_user_account_is_active()') is null
     or to_regprocedure(
       'private.prepare_supabase_auth_user_delete_cascade()'
     ) is null
     or to_regprocedure(
       'private.is_supabase_auth_user_delete_cascade(uuid,uuid)'
     ) is null
     or to_regprocedure(
       'private.account_deletion_has_untransferred_shared_ownership(uuid)'
     ) is null
     or to_regprocedure(
       'private.current_user_can_write_walkthrough_storage_object(text)'
     ) is null
     or to_regprocedure(
       'private.current_user_can_write_unreferenced_storage_object(text)'
     ) is null
     or to_regprocedure(
       'private.prevent_deleting_account_reservation_write()'
     ) is null
     or to_regprocedure(
       'private.prevent_deleting_account_storage_owner_write()'
     ) is null
     or to_regprocedure(
       'private.protect_pending_upload_scaffold_delete()'
     ) is null
     or to_regprocedure(
       'private.enforce_pending_walkthrough_scaffold()'
     ) is null then
    raise exception 'KAL-355 KAL-362 re-forward requires retained account deletion state';
  end if;

  select lower(pg_catalog.pg_get_expr(
    default_record.adbin, default_record.adrelid
  )) into v_generation_expression
  from pg_catalog.pg_attribute attribute
  join pg_catalog.pg_attrdef default_record
    on default_record.adrelid = attribute.attrelid
   and default_record.adnum = attribute.attnum
  where attribute.attrelid = 'storage.objects'::regclass
    and attribute.attname = 'path_tokens'
    and attribute.attgenerated = 's'
    and not attribute.attisdropped;

  if v_generation_expression is null
     or position('string_to_array' in v_generation_expression) = 0
     or position('name' in v_generation_expression) = 0 then
    raise exception 'KAL-355 KAL-362 re-forward requires generated Storage path_tokens';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'auth.users'::regclass
      and trigger.tgname = 'prepare_walkthru_auth_user_delete_cascade'
      and trigger.tgfoid =
        'private.prepare_supabase_auth_user_delete_cascade()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 11
      and not trigger.tgisinternal
  ) or not exists (
    select 1 from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'public.walkthroughs'::regclass
      and trigger.tgname = 'protect_walkthrough_deletion_fields'
      and trigger.tgfoid =
        'private.protect_walkthrough_deletion_fields()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 27
      and not trigger.tgisinternal
  ) or not exists (
    select 1 from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'public.audio_recordings'::regclass
      and trigger.tgname = 'protect_audio_recording_deletion_fields'
      and trigger.tgfoid =
        'private.protect_audio_recording_deletion_fields()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 31
      and not trigger.tgisinternal
  ) or not exists (
    select 1 from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'public.audio_upload_reservations'::regclass
      and trigger.tgname = 'prevent_deleting_account_reservation_write'
      and trigger.tgfoid =
        'private.prevent_deleting_account_reservation_write()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 23
      and not trigger.tgisinternal
  ) or not exists (
    select 1 from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'storage.objects'::regclass
      and trigger.tgname = 'prevent_deleting_account_storage_owner_write'
      and trigger.tgfoid =
        'private.prevent_deleting_account_storage_owner_write()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 23
      and not trigger.tgisinternal
  ) or not exists (
    select 1 from pg_catalog.pg_trigger trigger
    where trigger.tgrelid =
        'private.walkthrough_upload_scaffolds'::regclass
      and trigger.tgname = 'protect_pending_upload_scaffold_delete'
      and trigger.tgfoid =
        'private.protect_pending_upload_scaffold_delete()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 11
      and not trigger.tgisinternal
  ) or not exists (
    select 1 from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'public.walkthroughs'::regclass
      and trigger.tgname = 'enforce_pending_walkthrough_scaffold'
      and trigger.tgfoid =
        'private.enforce_pending_walkthrough_scaffold()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 27
      and not trigger.tgisinternal
  ) or not exists (
    select 1 from pg_catalog.pg_policy policy
    where policy.polrelid = 'storage.objects'::regclass
      and policy.polname = 'account_deletion_active_insert'
      and not policy.polpermissive
      and policy.polcmd = 'a'
      and policy.polroles = array['authenticated'::regrole::oid]
      and position(
        'current_user_account_is_active' in
        pg_catalog.pg_get_expr(policy.polwithcheck, policy.polrelid)
      ) > 0
  ) or not exists (
    select 1 from pg_catalog.pg_policy policy
    where policy.polrelid = 'storage.objects'::regclass
      and policy.polname = 'account_deletion_active_update'
      and not policy.polpermissive
      and policy.polcmd = 'w'
      and policy.polroles = array['authenticated'::regrole::oid]
      and position(
        'current_user_account_is_active' in
        pg_catalog.pg_get_expr(policy.polwithcheck, policy.polrelid)
      ) > 0
  ) then
    raise exception 'KAL-355 KAL-362 re-forward requires exact protected triggers';
  end if;
end;
$$;

create or replace function private.prevent_deleting_account_storage_owner_write()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, private, pg_temp
as $$
begin
  if tg_op = 'UPDATE'
     and (to_jsonb(new) - 'path_tokens') is not distinct from
       (to_jsonb(old) - 'path_tokens') then
    return new;
  end if;
  if new.owner_id is not null and exists (
    select 1
    from private.account_deletion_requests request
    where request.user_id::text = new.owner_id::text
  ) then
    raise exception 'account deletion is in progress' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.prevent_deleting_account_storage_owner_write()
  from public, anon, authenticated, service_role, supabase_auth_admin;

drop policy if exists account_deletion_active_insert on storage.objects;
create policy account_deletion_active_insert on storage.objects
  as restrictive for insert to authenticated
  with check (private.current_user_account_is_active());

drop policy if exists account_deletion_active_update on storage.objects;
create policy account_deletion_active_update on storage.objects
  as restrictive for update to authenticated
  using (true)
  with check (private.current_user_account_is_active());

create or replace function private.is_supabase_auth_user_delete_cascade(
  p_owner_id uuid,
  p_walkthrough_id uuid default null
)
returns boolean
language sql
volatile
security invoker
set search_path = pg_catalog, auth, public, private, pg_temp
as $$
  select session_user = 'supabase_auth_admin'
    and pg_trigger_depth() > 1
    and exists (
      select 1
      from private.account_deletion_requests request
      where request.cascade_transaction_id = txid_current()
        and not exists (
          select 1 from auth.users auth_user
          where auth_user.id = request.user_id
        )
        and (
          p_owner_id = request.user_id
          or (
            p_walkthrough_id is not null
            and exists (
              select 1
              from public.walkthrough_deletion_tombstones tombstone
              where tombstone.walkthrough_id = p_walkthrough_id
                and tombstone.owner_id = request.user_id
            )
            and not exists (
              select 1 from public.walkthroughs walkthrough
              where walkthrough.id = p_walkthrough_id
            )
          )
        )
    );
$$;

revoke all on function private.is_supabase_auth_user_delete_cascade(uuid, uuid)
  from public, anon, authenticated, service_role, supabase_auth_admin;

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

create or replace function private.protect_walkthrough_deletion_fields()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if private.is_trusted_audio_server_request() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE'
     and private.is_supabase_auth_user_delete_cascade(old.owner_id, old.id) then
    return old;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'walkthrough deletion requires trusted server scheduling'
      using errcode = '42501';
  end if;
  if new.id is distinct from old.id
     or new.owner_id is distinct from old.owner_id
     or new.organization_id is distinct from old.organization_id
     or new.client_id is distinct from old.client_id
     or new.deleted_at is distinct from old.deleted_at then
    raise exception 'protected walkthrough identity requires trusted server mutation'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.protect_walkthrough_deletion_fields()
  from public, anon, authenticated, service_role, supabase_auth_admin;

create or replace function private.protect_audio_recording_deletion_fields()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_storage_identity_changed boolean;
begin
  if tg_op <> 'DELETE'
     and new.storage_path is not null
     and (tg_op = 'INSERT' or new.storage_path is distinct from old.storage_path)
     and not private.is_valid_audio_recording_storage_path(
       new.storage_path, new.id, new.owner_id, new.walkthrough_id
     ) then
    raise exception 'invalid audio storage identity' using errcode = '42501';
  end if;
  if private.is_trusted_audio_server_request() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE'
     and private.is_supabase_auth_user_delete_cascade(
       old.owner_id, old.walkthrough_id
     ) then
    return old;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'audio recording deletion requires trusted server scheduling'
      using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (
    new.id is distinct from old.id
    or new.owner_id is distinct from old.owner_id
    or new.organization_id is distinct from old.organization_id
    or new.walkthrough_id is distinct from old.walkthrough_id
    or new.client_id is distinct from old.client_id
    or new.deleted_at is distinct from old.deleted_at
  ) then
    raise exception 'protected audio identity requires trusted server mutation'
      using errcode = '42501';
  end if;
  v_storage_identity_changed := case
    when tg_op = 'INSERT' then new.storage_path is not null
    else new.storage_path is distinct from old.storage_path
      or (
        coalesce(new.storage_path, old.storage_path) is not null
        and (
          new.version is distinct from old.version
          or new.duration_ms is distinct from old.duration_ms
          or new.started_at is distinct from old.started_at
          or new.ended_at is distinct from old.ended_at
        )
      )
  end;
  if v_storage_identity_changed then
    raise exception 'audio storage path requires server validation'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.protect_audio_recording_deletion_fields()
  from public, anon, authenticated, service_role, supabase_auth_admin;

do $$
declare
  v_storage_definition text;
  v_scaffold_definition text;
  v_walkthrough_definition text;
begin
  select lower(pg_catalog.pg_get_functiondef(
    'private.prevent_deleting_account_storage_owner_write()'::regprocedure
  )) into v_storage_definition;
  select lower(pg_catalog.pg_get_functiondef(
    'private.protect_pending_upload_scaffold_delete()'::regprocedure
  )) into v_scaffold_definition;
  select lower(pg_catalog.pg_get_functiondef(
    'private.enforce_pending_walkthrough_scaffold()'::regprocedure
  )) into v_walkthrough_definition;
  if not exists (
    select 1 from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'public.walkthroughs'::regclass
      and trigger.tgname = 'protect_walkthrough_deletion_fields'
      and trigger.tgfoid =
        'private.protect_walkthrough_deletion_fields()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 27
      and not trigger.tgisinternal
  ) or not exists (
    select 1 from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'public.audio_recordings'::regclass
      and trigger.tgname = 'protect_audio_recording_deletion_fields'
      and trigger.tgfoid =
        'private.protect_audio_recording_deletion_fields()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 31
      and not trigger.tgisinternal
  ) or not exists (
    select 1 from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'public.audio_upload_reservations'::regclass
      and trigger.tgname = 'prevent_deleting_account_reservation_write'
      and trigger.tgfoid =
        'private.prevent_deleting_account_reservation_write()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 23
      and not trigger.tgisinternal
  ) or not exists (
    select 1 from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'storage.objects'::regclass
      and trigger.tgname = 'prevent_deleting_account_storage_owner_write'
      and trigger.tgfoid =
        'private.prevent_deleting_account_storage_owner_write()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 23
      and not trigger.tgisinternal
  ) or not exists (
    select 1 from pg_catalog.pg_trigger trigger
    where trigger.tgrelid =
        'private.walkthrough_upload_scaffolds'::regclass
      and trigger.tgname = 'protect_pending_upload_scaffold_delete'
      and trigger.tgfoid =
        'private.protect_pending_upload_scaffold_delete()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 11
      and not trigger.tgisinternal
  ) or not exists (
    select 1 from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'public.walkthroughs'::regclass
      and trigger.tgname = 'enforce_pending_walkthrough_scaffold'
      and trigger.tgfoid =
        'private.enforce_pending_walkthrough_scaffold()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 27
      and not trigger.tgisinternal
  ) or not exists (
    select 1 from pg_catalog.pg_policy policy
    where policy.polrelid = 'storage.objects'::regclass
      and policy.polname = 'account_deletion_active_insert'
      and not policy.polpermissive
      and policy.polcmd = 'a'
      and policy.polroles = array['authenticated'::regrole::oid]
  ) or not exists (
    select 1 from pg_catalog.pg_policy policy
    where policy.polrelid = 'storage.objects'::regclass
      and policy.polname = 'account_deletion_active_update'
      and not policy.polpermissive
      and policy.polcmd = 'w'
      and policy.polroles = array['authenticated'::regrole::oid]
  ) or to_regprocedure(
    'private.account_deletion_has_untransferred_shared_ownership(uuid)'
  ) is null
     or position(
       'to_jsonb(new) - ''path_tokens''' in v_storage_definition
     ) = 0
     or position(
       'to_jsonb(old) - ''path_tokens''' in v_storage_definition
     ) = 0
     or position(
       'is_supabase_auth_user_delete_cascade' in v_scaffold_definition
     ) = 0
     or position('old.actor_id' in v_scaffold_definition) = 0
     or position('old.walkthrough_id' in v_scaffold_definition) = 0
     or position(
       'is_supabase_auth_user_delete_cascade' in v_walkthrough_definition
     ) = 0
     or position('old.owner_id' in v_walkthrough_definition) = 0
     or position('old.id' in v_walkthrough_definition) = 0 then
    raise exception 'KAL-355 KAL-362 re-forward postcondition failed';
  end if;
end;
$$;

commit;
