-- KAL-186 - Recursive storage usage aggregate for upload quota checks.
--
-- Storage list calls only inspect a prefix page. Query storage.objects directly
-- so upload actions count every object owned by the authenticated user.

create or replace function public.get_walkthrough_storage_usage_bytes()
returns bigint
language sql
stable
security invoker
set search_path = public, storage, pg_temp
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

revoke all on function public.get_walkthrough_storage_usage_bytes() from public;
grant execute on function public.get_walkthrough_storage_usage_bytes() to authenticated;
