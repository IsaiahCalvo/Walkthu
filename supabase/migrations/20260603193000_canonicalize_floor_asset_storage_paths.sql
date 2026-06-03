-- Signed upload URLs are percent-encoded, but Supabase Storage stores the
-- object name decoded. Keep floor_assets.storage_path aligned with the actual
-- storage object as soon as the object exists, including stale browser tabs
-- still running older upload code.
create or replace function private.canonicalize_floor_asset_storage_path()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, storage, pg_temp
as $$
begin
  if new.bucket_id <> 'walkthrough-assets' then
    return new;
  end if;

  update public.floor_assets
     set storage_path = new.name
   where deleted_at is null
     and storage_path <> new.name
     and replace(storage_path, '%20', ' ') = new.name;

  return new;
end;
$$;

revoke all on function private.canonicalize_floor_asset_storage_path()
  from public, anon, authenticated;

drop trigger if exists canonicalize_floor_asset_storage_path
  on storage.objects;

create trigger canonicalize_floor_asset_storage_path
  after insert or update of name on storage.objects
  for each row execute function private.canonicalize_floor_asset_storage_path();

update public.floor_assets fa
   set storage_path = o.name
  from storage.objects o
 where o.bucket_id = 'walkthrough-assets'
   and fa.deleted_at is null
   and fa.storage_path <> o.name
   and replace(fa.storage_path, '%20', ' ') = o.name;

update public.floors f
   set active_asset_id = fa.id
  from public.floor_assets fa
  join storage.objects o
    on o.bucket_id = 'walkthrough-assets'
   and o.name = fa.storage_path
 where f.id = fa.floor_id
   and f.active_asset_id is null
   and f.deleted_at is null
   and fa.deleted_at is null
   and fa.kind = 'source';
