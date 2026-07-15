-- KAL-362: KAL-321 refreshes Storage ledger validation with an exact row
-- no-op UPDATE after organization reference transfers. Permit only that
-- unchanged row through the account-deletion Storage fence.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '30s';
set local search_path = pg_catalog;

select pg_advisory_xact_lock(
  hashtextextended('walkthru:kal-362:account-deletion', 0)
);

do $$
declare
  v_definition text;
begin
  if to_regclass('private.account_deletion_requests') is null
     or to_regprocedure(
       'private.prevent_deleting_account_storage_owner_write()'
     ) is null then
    raise exception 'KAL-362 Storage fence is required';
  end if;

  select lower(pg_catalog.pg_get_functiondef(
    'private.prevent_deleting_account_storage_owner_write()'::regprocedure
  )) into v_definition;
  if position(
       'where request.user_id::text = new.owner_id::text' in v_definition
     ) = 0
     or position('new is not distinct from old' in v_definition) > 0 then
    raise exception 'KAL-362 Storage fence has an unexpected definition';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_trigger trigger
    where trigger.tgrelid = 'storage.objects'::regclass
      and trigger.tgname = 'prevent_deleting_account_storage_owner_write'
      and trigger.tgfoid =
        'private.prevent_deleting_account_storage_owner_write()'::regprocedure
      and trigger.tgenabled = 'O'
      and trigger.tgtype::integer = 23
      and not trigger.tgisinternal
  ) then
    raise exception 'KAL-362 exact Storage fence trigger is required';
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
  if tg_op = 'UPDATE' then
    if new is not distinct from old then
      return new;
    end if;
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

do $$
declare
  v_definition text;
begin
  select lower(pg_catalog.pg_get_functiondef(
    'private.prevent_deleting_account_storage_owner_write()'::regprocedure
  )) into v_definition;
  if position('new is not distinct from old' in v_definition) = 0
     or not exists (
       select 1
       from pg_catalog.pg_trigger trigger
       where trigger.tgrelid = 'storage.objects'::regclass
         and trigger.tgname = 'prevent_deleting_account_storage_owner_write'
         and trigger.tgfoid =
           'private.prevent_deleting_account_storage_owner_write()'::regprocedure
         and trigger.tgenabled = 'O'
         and trigger.tgtype::integer = 23
         and not trigger.tgisinternal
     ) then
    raise exception 'KAL-362 Storage reconcile no-op postcondition failed';
  end if;
end;
$$;

commit;
