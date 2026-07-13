-- KAL-321 contract artifact. Intentionally outside supabase/migrations so an
-- expand deploy cannot apply it accidentally. Move/apply it only after the
-- rollout runbook's old-client and signed-capability gates are satisfied.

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
     and coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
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

-- Contract phase: audio bytes require a server-issued signed capability.
-- Existing capabilities cannot be revoked, so the runbook waits their full
-- lifetime before this artifact is applied and before deferred hard purges.
drop policy if exists walkthrough_assets_owner_insert on storage.objects;

create policy walkthrough_assets_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and case
      when (storage.foldername(name))[2] = 'walkthroughs' then
        (storage.foldername(name))[3]
          ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        and private.current_user_can_write_walkthrough(
          (storage.foldername(name))[3]::uuid
        )
      when (storage.foldername(name))[2]
        ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
        private.current_user_can_write_walkthrough(
          (storage.foldername(name))[2]::uuid
        )
      else true
    end
    and not (
      'recording-uploads' = any (storage.foldername(name))
      or 'recordings' = any (storage.foldername(name))
    )
  );

drop policy if exists walkthrough_assets_owner_delete on storage.objects;

create policy walkthrough_assets_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and case
      when (storage.foldername(name))[2] = 'walkthroughs' then
        (storage.foldername(name))[3]
          ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        and private.current_user_can_write_walkthrough(
          (storage.foldername(name))[3]::uuid
        )
      when (storage.foldername(name))[2]
        ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
        private.current_user_can_write_walkthrough(
          (storage.foldername(name))[2]::uuid
        )
      else true
    end
    and not (
      'recording-uploads' = any (storage.foldername(name))
      or 'recordings' = any (storage.foldername(name))
    )
  );

update private.audio_upload_rollout_config
set enforce_reservations = true,
    contract_enforced_at = now()
where singleton;
