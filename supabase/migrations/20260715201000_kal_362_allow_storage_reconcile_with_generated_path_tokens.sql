-- KAL-362: storage.objects.path_tokens is generated after BEFORE triggers,
-- so NEW.path_tokens is not comparable to the stored OLD value during the
-- KAL-321 exact no-op reconciliation UPDATE. Ignore only that non-writable
-- generated column while keeping every writable column in the equality fence.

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
  v_generation_expression text;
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
     or position('to_jsonb(new)' in v_definition) > 0
     or position('session_user' in v_definition) > 0
     or position('is_trusted' in v_definition) > 0
     or (
       position('new is not distinct from old' in v_definition) = 0
       and position('tg_op' in v_definition) > 0
     ) then
    raise exception 'KAL-362 Storage no-op fence has an unexpected definition';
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
    raise exception 'Supabase Storage generated path_tokens column is required';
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

do $$
declare
  v_definition text;
begin
  select lower(pg_catalog.pg_get_functiondef(
    'private.prevent_deleting_account_storage_owner_write()'::regprocedure
  )) into v_definition;
  if position('to_jsonb(new) - ''path_tokens''' in v_definition) = 0
     or position('to_jsonb(old) - ''path_tokens''' in v_definition) = 0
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
    raise exception 'KAL-362 generated-column Storage no-op postcondition failed';
  end if;
end;
$$;

commit;
