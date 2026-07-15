-- KAL-362: GoTrue deletes auth.users as supabase_auth_admin. The existing
-- KAL-321 hard-delete guards intentionally reject ordinary child-table
-- deletes, but they also rejected the foreign-key cascade started by GoTrue.
-- Keep the exception local to those two guards; do not make Auth a generally
-- trusted audio server role.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$
begin
  if to_regprocedure('private.is_trusted_audio_server_request()') is null
     or to_regprocedure('private.protect_walkthrough_deletion_fields()') is null
     or to_regprocedure('private.protect_audio_recording_deletion_fields()') is null then
    raise exception 'KAL-321 protected deletion contract is required';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'public.walkthroughs'::regclass
      and trigger.tgname = 'protect_walkthrough_deletion_fields'
      and not trigger.tgisinternal
  ) or not exists (
    select 1
    from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'public.audio_recordings'::regclass
      and trigger.tgname = 'protect_audio_recording_deletion_fields'
      and not trigger.tgisinternal
  ) then
    raise exception 'KAL-321 protected deletion triggers are required';
  end if;

  if to_regclass('public.walkthrough_deletion_tombstones') is null
     or to_regclass('public.walkthrough_storage_ledger') is null
     or to_regclass('public.audio_upload_reservations') is null then
    raise exception 'KAL-321 durable deletion lifecycle is required';
  end if;
end;
$$;

create or replace function private.prepare_supabase_auth_user_delete_cascade()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_walkthrough public.walkthroughs%rowtype;
  v_walkthrough_id uuid;
  v_object_names text[];
  v_purge_after timestamptz;
  v_now timestamptz := now();
begin
  if session_user <> 'supabase_auth_admin' then
    return old;
  end if;

  for v_walkthrough_id in
    select walkthrough.id
    from public.walkthroughs walkthrough
    where walkthrough.owner_id = old.id
    order by walkthrough.id
  loop
    perform pg_advisory_xact_lock(
      hashtextextended('audio-walkthrough:' || v_walkthrough_id::text, 0)
    );
  end loop;

  for v_walkthrough in
    select walkthrough.*
    from public.walkthroughs walkthrough
    where walkthrough.owner_id = old.id
    order by walkthrough.id
    for update
  loop
    select coalesce(
      array_agg(distinct candidate.object_name order by candidate.object_name),
      array[]::text[]
    )
    into v_object_names
    from (
      select ledger.object_name
      from public.walkthrough_storage_ledger ledger
      where ledger.walkthrough_id = v_walkthrough.id and ledger.present
      union all
      select reservation.storage_path
      from public.audio_upload_reservations reservation
      where reservation.walkthrough_id = v_walkthrough.id
    ) candidate;

    select greatest(
      v_now + interval '28 hours',
      coalesce(
        max(reservation.expires_at),
        v_now + interval '28 hours'
      )
    )
    into v_purge_after
    from public.audio_upload_reservations reservation
    where reservation.walkthrough_id = v_walkthrough.id;

    insert into public.walkthrough_deletion_tombstones(
      walkthrough_id, owner_id, organization_id, object_names, purge_after,
      status, created_at, updated_at
    ) values (
      v_walkthrough.id, v_walkthrough.owner_id,
      v_walkthrough.organization_id, v_object_names, v_purge_after,
      'pending', v_now, v_now
    )
    on conflict (walkthrough_id) do update
    set object_names = coalesce((
          select array_agg(distinct object_name order by object_name)
          from unnest(
            public.walkthrough_deletion_tombstones.object_names
            || excluded.object_names
          ) object_name
        ), array[]::text[]),
        purge_after = greatest(
          public.walkthrough_deletion_tombstones.purge_after,
          excluded.purge_after
        ),
        status = case
          when public.walkthrough_deletion_tombstones.status = 'completed'
            then 'completed'
          else 'pending'
        end,
        purge_claim_id = null,
        purge_lease_expires_at = null,
        updated_at = v_now;

    update public.audio_upload_reservations reservation
    set status = 'rejected',
        reserved_bytes = 0,
        finalization_claim_id = null,
        finalization_lease_expires_at = null,
        updated_at = v_now
    where reservation.walkthrough_id = v_walkthrough.id
      and reservation.status <> 'expired';
  end loop;

  return old;
end;
$$;

revoke all on function private.prepare_supabase_auth_user_delete_cascade()
  from public, anon, authenticated, service_role, supabase_auth_admin;

drop trigger if exists prepare_walkthru_auth_user_delete_cascade
  on auth.users;
create trigger prepare_walkthru_auth_user_delete_cascade
  before delete on auth.users
  for each row execute function private.prepare_supabase_auth_user_delete_cascade();

create or replace function private.is_supabase_auth_user_delete_cascade(
  p_owner_id uuid,
  p_walkthrough_id uuid default null
)
returns boolean
language sql
stable
security invoker
set search_path = pg_catalog, auth, public, pg_temp
as $$
  select session_user = 'supabase_auth_admin'
    and pg_trigger_depth() > 1
    and p_walkthrough_id is not null
    and exists (
      select 1
      from public.walkthrough_deletion_tombstones tombstone
      where tombstone.walkthrough_id = p_walkthrough_id
        and not exists (
          select 1
          from auth.users auth_user
          where auth_user.id = tombstone.owner_id
        )
        and (
          p_owner_id = tombstone.owner_id
          or not exists (
            select 1
            from public.walkthroughs walkthrough
            where walkthrough.id = p_walkthrough_id
          )
        )
    );
$$;

revoke all on function private.is_supabase_auth_user_delete_cascade(uuid, uuid)
  from public, anon, authenticated, service_role, supabase_auth_admin;

comment on function private.is_supabase_auth_user_delete_cascade(uuid, uuid) is
  'True only inside a nested GoTrue FK cascade for an exact parent prepared in the durable deletion lifecycle.';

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

commit;
