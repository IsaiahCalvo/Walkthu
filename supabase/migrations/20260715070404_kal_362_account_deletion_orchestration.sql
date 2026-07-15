-- KAL-362: account deletion is a server-orchestrated boundary. The server
-- freezes new user-owned uploads, removes only Storage objects whose Supabase
-- owner is the deleting Auth user, verifies that manifest is empty, and only
-- then calls Auth Admin deleteUser. The Auth trigger remains the atomic
-- database boundary for organization succession and protected FK cascades.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '30s';
set local search_path = pg_catalog;

select pg_advisory_xact_lock(
  hashtextextended('walkthru:kal-362:account-deletion', 0)
);

do $$
declare
  v_invited_by_constraint "char";
begin
  if to_regprocedure('private.is_trusted_audio_server_request()') is null
     or to_regprocedure('private.protect_walkthrough_deletion_fields()') is null
     or to_regprocedure('private.protect_audio_recording_deletion_fields()') is null
     or to_regprocedure('private.prepare_supabase_auth_user_delete_cascade()') is null
     or to_regprocedure('private.is_supabase_auth_user_delete_cascade(uuid,uuid)') is null then
    raise exception 'KAL-362 prepared Auth cascade contract is required';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'public.walkthroughs'::regclass
      and trigger.tgname = 'protect_walkthrough_deletion_fields'
      and trigger.tgfoid =
        'private.protect_walkthrough_deletion_fields()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 27
      and not trigger.tgisinternal
  ) or not exists (
    select 1
    from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'public.audio_recordings'::regclass
      and trigger.tgname = 'protect_audio_recording_deletion_fields'
      and trigger.tgfoid =
        'private.protect_audio_recording_deletion_fields()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 31
      and not trigger.tgisinternal
  ) or not exists (
    select 1
    from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'auth.users'::regclass
      and trigger.tgname = 'prepare_walkthru_auth_user_delete_cascade'
      and trigger.tgfoid =
        'private.prepare_supabase_auth_user_delete_cascade()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 11
      and not trigger.tgisinternal
  ) then
    raise exception 'KAL-321 protected deletion trigger contract is required';
  end if;

  if to_regclass('public.organizations') is null
     or to_regclass('public.organization_members') is null
     or to_regclass('public.organization_invites') is null
     or to_regclass('public.walkthrough_deletion_tombstones') is null
     or to_regclass('public.walkthrough_storage_ledger') is null
     or to_regclass('public.audio_upload_reservations') is null
     or to_regclass('storage.objects') is null then
    raise exception 'KAL-362 account deletion dependencies are required';
  end if;

  select constraint_record.confdeltype
  into v_invited_by_constraint
  from pg_catalog.pg_constraint constraint_record
  where constraint_record.conrelid = 'public.organization_invites'::regclass
    and constraint_record.conname = 'organization_invites_invited_by_fkey'
    and constraint_record.contype = 'f'
    and constraint_record.confrelid = 'auth.users'::regclass;
  if v_invited_by_constraint is distinct from 'c'::"char" then
    raise exception 'KAL-362 organization invite ownership contract is required';
  end if;
end;
$$;

create table private.account_deletion_requests (
  user_id uuid primary key,
  requested_at timestamptz not null default now(),
  cascade_transaction_id bigint,
  cascade_started_at timestamptz,
  completed_at timestamptz
);

create table private.account_deletion_organization_transfers (
  user_id uuid not null,
  organization_id uuid not null,
  successor_id uuid not null,
  prepared_at timestamptz not null default now(),
  primary key (user_id, organization_id)
);

create table private.account_deletion_organization_candidates (
  user_id uuid not null,
  organization_id uuid not null,
  primary key (user_id, organization_id)
);

revoke all on private.account_deletion_requests
  from public, anon, authenticated, service_role, supabase_auth_admin;
revoke all on private.account_deletion_organization_transfers
  from public, anon, authenticated, service_role, supabase_auth_admin;
revoke all on private.account_deletion_organization_candidates
  from public, anon, authenticated, service_role, supabase_auth_admin;

alter table public.organization_invites
  alter column invited_by drop not null;
alter table public.organization_invites
  drop constraint organization_invites_invited_by_fkey;
alter table public.organization_invites
  add constraint organization_invites_invited_by_fkey
  foreign key (invited_by) references auth.users(id) on delete set null;

create or replace function private.current_user_account_is_active()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, auth, private, pg_temp
as $$
  select exists (
    select 1 from auth.users auth_user
    where auth_user.id = (select auth.uid())
  ) and not exists (
    select 1 from private.account_deletion_requests request
    where request.user_id = (select auth.uid())
  );
$$;

revoke all on function private.current_user_account_is_active()
  from public, anon, service_role, supabase_auth_admin;
grant execute on function private.current_user_account_is_active()
  to authenticated;

create or replace function private.prevent_deleting_account_reservation_write()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, private, pg_temp
as $$
begin
  if exists (
    select 1
    from private.account_deletion_requests request
    where request.user_id = new.owner_id
      and request.completed_at is null
  ) and not (
    session_user = 'supabase_auth_admin'
    and exists (
      select 1
      from private.account_deletion_requests request
      where request.user_id = new.owner_id
        and request.cascade_transaction_id = txid_current()
    )
  ) then
    raise exception 'account deletion is in progress' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.prevent_deleting_account_reservation_write()
  from public, anon, authenticated, service_role, supabase_auth_admin;

drop trigger if exists prevent_deleting_account_reservation_write
  on public.audio_upload_reservations;
create trigger prevent_deleting_account_reservation_write
  before insert or update on public.audio_upload_reservations
  for each row
  execute function private.prevent_deleting_account_reservation_write();

create or replace function private.prevent_deleting_account_storage_owner_write()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, private, pg_temp
as $$
begin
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

drop trigger if exists prevent_deleting_account_storage_owner_write
  on storage.objects;
create trigger prevent_deleting_account_storage_owner_write
  before insert or update on storage.objects
  for each row
  execute function private.prevent_deleting_account_storage_owner_write();

drop policy if exists account_deletion_active_insert on storage.objects;
create policy account_deletion_active_insert on storage.objects
  as restrictive for insert to authenticated
  with check (private.current_user_account_is_active());

drop policy if exists account_deletion_active_update on storage.objects;
create policy account_deletion_active_update on storage.objects
  as restrictive for update to authenticated
  using (true)
  with check (private.current_user_account_is_active());

create or replace function private.account_deletion_storage_manifest_internal(
  p_user_id uuid,
  p_prepare boolean
)
returns table(bucket_id text, object_name text)
language plpgsql
security definer
set search_path = pg_catalog, auth, storage, private, pg_temp
as $$
declare
  v_owner_relation record;
  v_remaining bigint;
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role' then
    raise exception 'account deletion preparation requires service role'
      using errcode = '42501';
  end if;
  if not exists (
    select 1 from auth.users auth_user where auth_user.id = p_user_id
  ) then
    raise exception 'account deletion user not found' using errcode = 'P0002';
  end if;

  if p_prepare then
    perform pg_advisory_xact_lock(
      hashtextextended('account-deletion:' || p_user_id::text, 0)
    );

    if exists (
      select 1 from private.account_deletion_requests request
      where request.user_id = p_user_id
        and request.cascade_started_at is not null
        and request.completed_at is null
    ) then
      raise exception 'account deletion is already in progress' using errcode = '40001';
    end if;

    insert into private.account_deletion_requests(
      user_id, requested_at, cascade_transaction_id,
      cascade_started_at, completed_at
    ) values (p_user_id, now(), null, null, null)
    on conflict (user_id) do update
    set requested_at = excluded.requested_at,
        cascade_transaction_id = null,
        cascade_started_at = null,
        completed_at = null;

    delete from private.account_deletion_organization_transfers transfer
    where transfer.user_id = p_user_id;

    delete from private.account_deletion_organization_candidates candidate
    where candidate.user_id = p_user_id;

    insert into private.account_deletion_organization_candidates(
      user_id, organization_id
    )
    select p_user_id, relevant.organization_id
    from (
      select organization.id organization_id
      from public.organizations organization
      where organization.created_by = p_user_id
      union
      select member.organization_id
      from public.organization_members member
      where member.user_id = p_user_id
      union
      select walkthrough.organization_id
      from public.walkthroughs walkthrough
      where walkthrough.owner_id = p_user_id
        and walkthrough.organization_id is not null
      union
      select reservation.organization_id
      from public.audio_upload_reservations reservation
      where reservation.owner_id = p_user_id
        and reservation.organization_id is not null
      union
      select ledger.organization_id
      from public.walkthrough_storage_ledger ledger
      where ledger.owner_id = p_user_id
        and ledger.organization_id is not null
      union
      select ledger.organization_id
      from storage.objects object
      join public.walkthrough_storage_ledger ledger
        on ledger.bucket_id = object.bucket_id
       and ledger.object_name = object.name
       and ledger.present
      where object.owner_id::text = p_user_id::text
        and ledger.organization_id is not null
    ) relevant
    on conflict (user_id, organization_id) do nothing;

    for v_owner_relation in
      select namespace.nspname schema_name,
        relation.relname table_name,
        exists (
          select 1 from pg_catalog.pg_attribute attribute
          where attribute.attrelid = relation.oid
            and attribute.attname = 'organization_id'
            and attribute.attnum > 0
            and not attribute.attisdropped
        ) has_organization_id,
        exists (
          select 1 from pg_catalog.pg_attribute attribute
          where attribute.attrelid = relation.oid
            and attribute.attname = 'walkthrough_id'
            and attribute.attnum > 0
            and not attribute.attisdropped
        ) has_walkthrough_id
      from pg_catalog.pg_constraint constraint_record
      join pg_catalog.pg_class relation
        on relation.oid = constraint_record.conrelid
      join pg_catalog.pg_namespace namespace
        on namespace.oid = relation.relnamespace
      join pg_catalog.pg_attribute owner_attribute
        on owner_attribute.attrelid = constraint_record.conrelid
       and owner_attribute.attnum = constraint_record.conkey[1]
      join pg_catalog.pg_attribute referenced_attribute
        on referenced_attribute.attrelid = constraint_record.confrelid
       and referenced_attribute.attnum = constraint_record.confkey[1]
      where constraint_record.contype = 'f'
        and constraint_record.confrelid = 'auth.users'::regclass
        and array_length(constraint_record.conkey, 1) = 1
        and array_length(constraint_record.confkey, 1) = 1
        and owner_attribute.attname = 'owner_id'
        and referenced_attribute.attname = 'id'
        and namespace.nspname = 'public'
        and relation.relkind in ('r', 'p')
      order by relation.oid
    loop
      if v_owner_relation.has_organization_id then
        execute format(
          'insert into private.account_deletion_organization_candidates(user_id, organization_id) select $1, owned.organization_id from %I.%I owned where owned.owner_id = $1 and owned.organization_id is not null on conflict (user_id, organization_id) do nothing',
          v_owner_relation.schema_name,
          v_owner_relation.table_name
        ) using p_user_id;
      elsif v_owner_relation.has_walkthrough_id then
        execute format(
          'insert into private.account_deletion_organization_candidates(user_id, organization_id) select $1, walkthrough.organization_id from %I.%I owned join public.walkthroughs walkthrough on walkthrough.id = owned.walkthrough_id where owned.owner_id = $1 and walkthrough.organization_id is not null on conflict (user_id, organization_id) do nothing',
          v_owner_relation.schema_name,
          v_owner_relation.table_name
        ) using p_user_id;
      end if;
    end loop;

    insert into private.account_deletion_organization_transfers(
      user_id, organization_id, successor_id, prepared_at
    )
    select p_user_id, organization.id, successor.user_id, now()
    from private.account_deletion_organization_candidates candidate
    join public.organizations organization
      on organization.id = candidate.organization_id
    cross join lateral (
      select member.user_id
      from public.organization_members member
      where member.organization_id = organization.id
        and member.user_id <> p_user_id
        and member.status = 'active'
        and exists (
          select 1 from auth.users auth_user
          where auth_user.id = member.user_id
        )
      order by
        case member.role when 'owner' then 0 when 'admin' then 1 else 2 end,
        member.joined_at nulls last,
        member.id
      limit 1
    ) successor
    where candidate.user_id = p_user_id;

    update public.organizations organization
    set created_by = transfer.successor_id,
        updated_at = now()
    from private.account_deletion_organization_transfers transfer
    where transfer.user_id = p_user_id
      and transfer.organization_id = organization.id
      and organization.created_by = p_user_id;

    update public.organization_members successor
    set role = 'owner',
        updated_at = now()
    from public.organization_members deleting_member,
      private.account_deletion_organization_transfers transfer
    where transfer.user_id = p_user_id
      and transfer.organization_id = successor.organization_id
      and successor.organization_id = deleting_member.organization_id
      and successor.user_id = transfer.successor_id
      and deleting_member.user_id = p_user_id
      and deleting_member.status = 'active'
      and deleting_member.role = 'owner';

    for v_owner_relation in
      select namespace.nspname schema_name,
        relation.relname table_name,
        exists (
          select 1 from pg_catalog.pg_attribute attribute
          where attribute.attrelid = relation.oid
            and attribute.attname = 'organization_id'
            and attribute.attnum > 0
            and not attribute.attisdropped
        ) has_organization_id,
        exists (
          select 1 from pg_catalog.pg_attribute attribute
          where attribute.attrelid = relation.oid
            and attribute.attname = 'walkthrough_id'
            and attribute.attnum > 0
            and not attribute.attisdropped
        ) has_walkthrough_id
      from pg_catalog.pg_constraint constraint_record
      join pg_catalog.pg_class relation
        on relation.oid = constraint_record.conrelid
      join pg_catalog.pg_namespace namespace
        on namespace.oid = relation.relnamespace
      join pg_catalog.pg_attribute owner_attribute
        on owner_attribute.attrelid = constraint_record.conrelid
       and owner_attribute.attnum = constraint_record.conkey[1]
      join pg_catalog.pg_attribute referenced_attribute
        on referenced_attribute.attrelid = constraint_record.confrelid
       and referenced_attribute.attnum = constraint_record.confkey[1]
      where constraint_record.contype = 'f'
        and constraint_record.confrelid = 'auth.users'::regclass
        and array_length(constraint_record.conkey, 1) = 1
        and array_length(constraint_record.confkey, 1) = 1
        and owner_attribute.attname = 'owner_id'
        and referenced_attribute.attname = 'id'
        and namespace.nspname = 'public'
        and relation.relkind in ('r', 'p')
      order by relation.oid
    loop
      if v_owner_relation.has_organization_id then
        execute format(
          'update %I.%I owned set owner_id = transfer.successor_id from private.account_deletion_organization_transfers transfer where transfer.user_id = $1 and owned.owner_id = $1 and owned.organization_id = transfer.organization_id',
          v_owner_relation.schema_name,
          v_owner_relation.table_name
        ) using p_user_id;
      elsif v_owner_relation.has_walkthrough_id then
        execute format(
          'update %I.%I owned set owner_id = transfer.successor_id from public.walkthroughs walkthrough, private.account_deletion_organization_transfers transfer where transfer.user_id = $1 and owned.owner_id = $1 and owned.walkthrough_id = walkthrough.id and walkthrough.organization_id = transfer.organization_id',
          v_owner_relation.schema_name,
          v_owner_relation.table_name
        ) using p_user_id;
      end if;
    end loop;

    update public.audio_upload_reservations reservation
    set owner_id = transfer.successor_id,
        updated_at = now()
    from private.account_deletion_organization_transfers transfer
    where transfer.user_id = p_user_id
      and reservation.owner_id = p_user_id
      and reservation.organization_id = transfer.organization_id;

    update storage.objects object
    set owner_id = transfer.successor_id::text
    from public.walkthrough_storage_ledger ledger,
      private.account_deletion_organization_transfers transfer
    where transfer.user_id = p_user_id
      and ledger.organization_id = transfer.organization_id
      and ledger.bucket_id = object.bucket_id
      and ledger.object_name = object.name
      and ledger.present
      and object.owner_id::text = p_user_id::text;

    update public.walkthrough_storage_ledger ledger
    set owner_id = transfer.successor_id,
        updated_at = now()
    from private.account_deletion_organization_transfers transfer
    where transfer.user_id = p_user_id
      and ledger.owner_id = p_user_id
      and ledger.organization_id = transfer.organization_id
      and ledger.workspace_kind = 'organization';

    for v_owner_relation in
      select namespace.nspname schema_name,
        relation.relname table_name,
        exists (
          select 1 from pg_catalog.pg_attribute attribute
          where attribute.attrelid = relation.oid
            and attribute.attname = 'organization_id'
            and attribute.attnum > 0
            and not attribute.attisdropped
        ) has_organization_id,
        exists (
          select 1 from pg_catalog.pg_attribute attribute
          where attribute.attrelid = relation.oid
            and attribute.attname = 'walkthrough_id'
            and attribute.attnum > 0
            and not attribute.attisdropped
        ) has_walkthrough_id
      from pg_catalog.pg_constraint constraint_record
      join pg_catalog.pg_class relation
        on relation.oid = constraint_record.conrelid
      join pg_catalog.pg_namespace namespace
        on namespace.oid = relation.relnamespace
      join pg_catalog.pg_attribute owner_attribute
        on owner_attribute.attrelid = constraint_record.conrelid
       and owner_attribute.attnum = constraint_record.conkey[1]
      join pg_catalog.pg_attribute referenced_attribute
        on referenced_attribute.attrelid = constraint_record.confrelid
       and referenced_attribute.attnum = constraint_record.confkey[1]
      where constraint_record.contype = 'f'
        and constraint_record.confrelid = 'auth.users'::regclass
        and array_length(constraint_record.conkey, 1) = 1
        and array_length(constraint_record.confkey, 1) = 1
        and owner_attribute.attname = 'owner_id'
        and referenced_attribute.attname = 'id'
        and namespace.nspname = 'public'
        and relation.relkind in ('r', 'p')
      order by relation.oid
    loop
      if v_owner_relation.has_organization_id then
        execute format(
          'select count(*) from %I.%I owned join private.account_deletion_organization_transfers transfer on transfer.user_id = $1 and transfer.organization_id = owned.organization_id where owned.owner_id = $1',
          v_owner_relation.schema_name,
          v_owner_relation.table_name
        ) into v_remaining using p_user_id;
      elsif v_owner_relation.has_walkthrough_id then
        execute format(
          'select count(*) from %I.%I owned join public.walkthroughs walkthrough on walkthrough.id = owned.walkthrough_id join private.account_deletion_organization_transfers transfer on transfer.user_id = $1 and transfer.organization_id = walkthrough.organization_id where owned.owner_id = $1',
          v_owner_relation.schema_name,
          v_owner_relation.table_name
        ) into v_remaining using p_user_id;
      else
        v_remaining := 0;
      end if;
      if v_remaining <> 0 then
        raise exception 'account deletion organization owner transfer incomplete for %.%',
          v_owner_relation.schema_name, v_owner_relation.table_name
          using errcode = '23514';
      end if;
    end loop;

    if exists (
      select 1
      from public.audio_upload_reservations reservation
      join private.account_deletion_organization_transfers transfer
        on transfer.user_id = p_user_id
       and transfer.organization_id = reservation.organization_id
      where reservation.owner_id = p_user_id
    ) or exists (
      select 1
      from public.walkthrough_storage_ledger ledger
      join private.account_deletion_organization_transfers transfer
        on transfer.user_id = p_user_id
       and transfer.organization_id = ledger.organization_id
      where ledger.owner_id = p_user_id
    ) or exists (
      select 1
      from storage.objects object
      join public.walkthrough_storage_ledger ledger
        on ledger.bucket_id = object.bucket_id
       and ledger.object_name = object.name
       and ledger.present
      join private.account_deletion_organization_transfers transfer
        on transfer.user_id = p_user_id
       and transfer.organization_id = ledger.organization_id
      where object.owner_id::text = p_user_id::text
    ) then
      raise exception 'account deletion organization storage transfer incomplete'
        using errcode = '23514';
    end if;

    delete from private.account_deletion_organization_candidates candidate
    where candidate.user_id = p_user_id;
  elsif not exists (
    select 1 from private.account_deletion_requests request
    where request.user_id = p_user_id
  ) then
    raise exception 'account deletion was not prepared' using errcode = '42501';
  end if;

  return query
  select object.bucket_id, object.name
  from storage.objects object
  where object.owner_id::text = p_user_id::text
  order by object.bucket_id, object.name;
end;
$$;

create or replace function public.prepare_account_deletion(p_user_id uuid)
returns table(bucket_id text, object_name text)
language sql
security invoker
set search_path = pg_catalog, private, pg_temp
as $$
  select *
  from private.account_deletion_storage_manifest_internal(p_user_id, true);
$$;

create or replace function public.list_account_deletion_owned_storage(
  p_user_id uuid
)
returns table(bucket_id text, object_name text)
language sql
security invoker
set search_path = pg_catalog, private, pg_temp
as $$
  select *
  from private.account_deletion_storage_manifest_internal(p_user_id, false);
$$;

create or replace function private.complete_account_deletion_internal(
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, auth, private, pg_temp
as $$
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role' then
    raise exception 'account deletion completion requires service role'
      using errcode = '42501';
  end if;
  update private.account_deletion_requests request
  set completed_at = now()
  where request.user_id = p_user_id;
end;
$$;

create or replace function public.complete_account_deletion(p_user_id uuid)
returns void
language sql
security invoker
set search_path = pg_catalog, private, pg_temp
as $$
  select private.complete_account_deletion_internal(p_user_id);
$$;

revoke all on function
  private.account_deletion_storage_manifest_internal(uuid, boolean)
  from public, anon, authenticated, service_role, supabase_auth_admin;
revoke all on function public.prepare_account_deletion(uuid)
  from public, anon, authenticated, service_role, supabase_auth_admin;
revoke all on function public.list_account_deletion_owned_storage(uuid)
  from public, anon, authenticated, service_role, supabase_auth_admin;
revoke all on function private.complete_account_deletion_internal(uuid)
  from public, anon, authenticated, service_role, supabase_auth_admin;
revoke all on function public.complete_account_deletion(uuid)
  from public, anon, authenticated, service_role, supabase_auth_admin;
grant usage on schema private to service_role;
grant execute on function
  private.account_deletion_storage_manifest_internal(uuid, boolean)
  to service_role;
grant execute on function public.prepare_account_deletion(uuid)
  to service_role;
grant execute on function public.list_account_deletion_owned_storage(uuid)
  to service_role;
grant execute on function private.complete_account_deletion_internal(uuid)
  to service_role;
grant execute on function public.complete_account_deletion(uuid)
  to service_role;

create or replace function private.account_deletion_has_untransferred_shared_ownership(
  p_user_id uuid
)
returns boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog, auth, public, private, storage, pg_temp
as $$
declare
  v_owner_relation record;
  v_found boolean;
begin
  if exists (
    select 1
    from private.account_deletion_organization_transfers transfer
    join public.organizations organization
      on organization.id = transfer.organization_id
    where transfer.user_id = p_user_id
      and not exists (
        select 1
        from public.organization_members member
        where member.organization_id = transfer.organization_id
          and member.user_id = transfer.successor_id
          and member.status = 'active'
          and exists (
            select 1 from auth.users auth_user
            where auth_user.id = transfer.successor_id
          )
      )
  ) then
    return true;
  end if;

  if exists (
    select 1
    from public.organizations organization
    where organization.created_by = p_user_id
      and exists (
        select 1
        from public.organization_members member
        where member.organization_id = organization.id
          and member.user_id <> p_user_id
          and member.status = 'active'
          and exists (
            select 1 from auth.users auth_user
            where auth_user.id = member.user_id
          )
      )
  ) then
    return true;
  end if;

  for v_owner_relation in
    select namespace.nspname schema_name,
      relation.relname table_name,
      exists (
        select 1 from pg_catalog.pg_attribute attribute
        where attribute.attrelid = relation.oid
          and attribute.attname = 'organization_id'
          and attribute.attnum > 0
          and not attribute.attisdropped
      ) has_organization_id,
      exists (
        select 1 from pg_catalog.pg_attribute attribute
        where attribute.attrelid = relation.oid
          and attribute.attname = 'walkthrough_id'
          and attribute.attnum > 0
          and not attribute.attisdropped
      ) has_walkthrough_id
    from pg_catalog.pg_constraint constraint_record
    join pg_catalog.pg_class relation
      on relation.oid = constraint_record.conrelid
    join pg_catalog.pg_namespace namespace
      on namespace.oid = relation.relnamespace
    join pg_catalog.pg_attribute owner_attribute
      on owner_attribute.attrelid = constraint_record.conrelid
     and owner_attribute.attnum = constraint_record.conkey[1]
    join pg_catalog.pg_attribute referenced_attribute
      on referenced_attribute.attrelid = constraint_record.confrelid
     and referenced_attribute.attnum = constraint_record.confkey[1]
    where constraint_record.contype = 'f'
      and constraint_record.confrelid = 'auth.users'::regclass
      and array_length(constraint_record.conkey, 1) = 1
      and array_length(constraint_record.confkey, 1) = 1
      and owner_attribute.attname = 'owner_id'
      and referenced_attribute.attname = 'id'
      and namespace.nspname = 'public'
      and relation.relkind in ('r', 'p')
    order by relation.oid
  loop
    if v_owner_relation.has_organization_id then
      execute format(
        'select exists (select 1 from %I.%I owned where owned.owner_id = $1 and owned.organization_id is not null and exists (select 1 from public.organization_members member where member.organization_id = owned.organization_id and member.user_id <> $1 and member.status = ''active'' and exists (select 1 from auth.users auth_user where auth_user.id = member.user_id)))',
        v_owner_relation.schema_name,
        v_owner_relation.table_name
      ) into v_found using p_user_id;
    elsif v_owner_relation.has_walkthrough_id then
      execute format(
        'select exists (select 1 from %I.%I owned join public.walkthroughs walkthrough on walkthrough.id = owned.walkthrough_id where owned.owner_id = $1 and walkthrough.organization_id is not null and exists (select 1 from public.organization_members member where member.organization_id = walkthrough.organization_id and member.user_id <> $1 and member.status = ''active'' and exists (select 1 from auth.users auth_user where auth_user.id = member.user_id)))',
        v_owner_relation.schema_name,
        v_owner_relation.table_name
      ) into v_found using p_user_id;
    else
      v_found := false;
    end if;
    if v_found then
      return true;
    end if;
  end loop;

  if exists (
    select 1
    from public.audio_upload_reservations reservation
    where reservation.owner_id = p_user_id
      and reservation.organization_id is not null
      and exists (
        select 1 from public.organization_members member
        where member.organization_id = reservation.organization_id
          and member.user_id <> p_user_id
          and member.status = 'active'
          and exists (
            select 1 from auth.users auth_user
            where auth_user.id = member.user_id
          )
      )
  ) or exists (
    select 1
    from public.walkthrough_storage_ledger ledger
    where ledger.owner_id = p_user_id
      and ledger.organization_id is not null
      and exists (
        select 1 from public.organization_members member
        where member.organization_id = ledger.organization_id
          and member.user_id <> p_user_id
          and member.status = 'active'
          and exists (
            select 1 from auth.users auth_user
            where auth_user.id = member.user_id
          )
      )
  ) or exists (
    select 1
    from storage.objects object
    join public.walkthrough_storage_ledger ledger
      on ledger.bucket_id = object.bucket_id
     and ledger.object_name = object.name
     and ledger.present
    where object.owner_id::text = p_user_id::text
      and ledger.organization_id is not null
      and exists (
        select 1 from public.organization_members member
        where member.organization_id = ledger.organization_id
          and member.user_id <> p_user_id
          and member.status = 'active'
          and exists (
            select 1 from auth.users auth_user
            where auth_user.id = member.user_id
          )
      )
  ) then
    return true;
  end if;

  return false;
end;
$$;

revoke all on function
  private.account_deletion_has_untransferred_shared_ownership(uuid)
  from public, anon, authenticated, service_role, supabase_auth_admin;

create or replace function private.prepare_supabase_auth_user_delete_cascade()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth, pg_temp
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

  update private.account_deletion_requests request
  set cascade_transaction_id = txid_current(),
      cascade_started_at = v_now,
      completed_at = null
  where request.user_id = old.id;
  if not found then
    raise exception 'account deletion requires prepared server orchestration'
      using errcode = '42501';
  end if;

  if private.account_deletion_has_untransferred_shared_ownership(old.id) then
    raise exception
      'shared organization ownership changed after preparation; retry account deletion'
      using errcode = '40001';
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
      coalesce(max(reservation.expires_at), v_now + interval '28 hours')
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
begin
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
    where trigger.tgrelid = 'auth.users'::regclass
      and trigger.tgname = 'prepare_walkthru_auth_user_delete_cascade'
      and trigger.tgfoid =
        'private.prepare_supabase_auth_user_delete_cascade()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 11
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
  ) is null then
    raise exception 'KAL-362 account deletion postcondition failed';
  end if;
end;
$$;

commit;
