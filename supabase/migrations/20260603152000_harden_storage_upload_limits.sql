-- Match the app-level upload cap at the storage boundary. This limits damage
-- from direct mobile/browser Storage uploads that bypass a server finalize step.
update storage.buckets
set file_size_limit = 104857600
where id = 'walkthrough-assets';

create or replace function private.current_storage_limit_bytes()
returns bigint
language sql
security definer
set search_path = pg_catalog, public, pg_temp
stable
as $$
  select case
    when lower(coalesce(
      (auth.jwt() -> 'app_metadata' ->> 'account_plan'),
      (auth.jwt() -> 'app_metadata' ->> 'accountPlan')
    )) in ('enterprise', 'developer') then null::bigint
    when lower(coalesce(
      (auth.jwt() -> 'app_metadata' ->> 'account_plan'),
      (auth.jwt() -> 'app_metadata' ->> 'accountPlan')
    )) = 'pro'
      or lower(coalesce(
        (auth.jwt() -> 'app_metadata' ->> 'billing_plan_id'),
        (auth.jwt() -> 'app_metadata' ->> 'billingPlanId')
      )) like 'pro\_%' escape '\'
      then 100::bigint * 1024 * 1024 * 1024
    else 2::bigint * 1024 * 1024 * 1024
  end;
$$;

create or replace function private.current_walkthrough_storage_usage_bytes()
returns bigint
language sql
security definer
set search_path = pg_catalog, public, storage, pg_temp
stable
as $$
  select coalesce(
    sum(
      case
        when o.metadata ? 'size'
          and (o.metadata->>'size') ~ '^[0-9]+$'
        then (o.metadata->>'size')::bigint
        else 0
      end
    ),
    0
  )::bigint
  from storage.objects o
  where o.bucket_id = 'walkthrough-assets'
    and (storage.foldername(o.name))[1] = (select auth.uid())::text;
$$;

grant execute on function private.current_storage_limit_bytes() to authenticated;
grant execute on function private.current_walkthrough_storage_usage_bytes() to authenticated;

drop policy if exists walkthrough_assets_owner_insert on storage.objects;
create policy walkthrough_assets_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (metadata->>'size') ~ '^[0-9]+$'
    and (metadata->>'size')::bigint > 0
    and (metadata->>'size')::bigint <= 104857600
    and (
      private.current_storage_limit_bytes() is null
      or private.current_walkthrough_storage_usage_bytes()
        + (metadata->>'size')::bigint
        <= private.current_storage_limit_bytes()
    )
  );
