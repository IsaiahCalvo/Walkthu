-- Deleting a photo, video, audio clip or node now keeps the file in Storage
-- so undo can bring it back. The nightly cleanup cron removes the file once
-- the row has stayed deleted for a day and no live row still points at it.
create or replace function public.list_purgeable_deleted_media_paths(p_limit integer)
returns table (storage_path text)
language sql
stable
security definer
set search_path = pg_catalog, public, storage, pg_temp
as $$
  select distinct m.storage_path
  from public.media_assets m
  join storage.objects o
    on o.bucket_id = 'walkthrough-assets'
   and o.name = m.storage_path
  where m.deleted_at is not null
    and m.deleted_at < now() - interval '1 day'
    and not exists (
      select 1
      from public.media_assets live
      where live.storage_path = m.storage_path
        and live.deleted_at is null
    )
  limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;

revoke all on function public.list_purgeable_deleted_media_paths(integer) from public;
revoke all on function public.list_purgeable_deleted_media_paths(integer) from anon, authenticated;
grant execute on function public.list_purgeable_deleted_media_paths(integer) to service_role;
