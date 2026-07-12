-- KAL-321: clients upload to immutable recording-uploads staging paths. Only
-- the server may promote validated bytes into canonical recordings paths or
-- attach those paths to audio_recordings.

create or replace function private.enforce_server_validated_audio_storage_path()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  protected_audio_identity_changed boolean;
begin
  protected_audio_identity_changed := case
    when tg_op = 'INSERT' then new.storage_path is not null
    else new.storage_path is distinct from old.storage_path
      or (
        coalesce(new.storage_path, old.storage_path) is not null
        and (
          new.id is distinct from old.id
          or new.owner_id is distinct from old.owner_id
          or new.organization_id is distinct from old.organization_id
          or new.walkthrough_id is distinct from old.walkthrough_id
          or new.client_id is distinct from old.client_id
          or new.version is distinct from old.version
          or new.duration_ms is distinct from old.duration_ms
          or new.started_at is distinct from old.started_at
          or new.ended_at is distinct from old.ended_at
        )
      )
  end;

  if protected_audio_identity_changed
     and coalesce((select auth.role()), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'audio storage path requires server validation'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_server_validated_audio_storage_path()
  from public, anon, authenticated;

drop trigger if exists enforce_server_validated_audio_storage_path
  on public.audio_recordings;

create trigger enforce_server_validated_audio_storage_path
  before insert or update on public.audio_recordings
  for each row execute function private.enforce_server_validated_audio_storage_path();

-- Authenticated clients may create staging objects but not canonical masters.
-- The bucket-level 100 MiB cap remains unchanged.
drop policy if exists walkthrough_assets_owner_insert on storage.objects;

create policy walkthrough_assets_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and coalesce((storage.foldername(name))[4], '') <> 'recordings'
  );

-- Staging and canonical audio stay immutable between validation and promotion.
-- Rejected staging cleanup and master deletion are server operations.
drop policy if exists walkthrough_assets_owner_delete on storage.objects;

create policy walkthrough_assets_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and coalesce((storage.foldername(name))[4], '')
      not in ('recording-uploads', 'recordings')
  );
