-- KAL-321 contract rollback. This intentionally preserves reservations,
-- ledgers, tombstones, observers, and cleanup functions. It only restores the
-- pre-contract browser capabilities and disables reservation enforcement.

begin;

update private.audio_upload_rollout_config
set enforce_reservations = false,
    contract_enforced_at = null
where singleton;

drop trigger if exists protect_walkthrough_deletion_fields
  on public.walkthroughs;
drop trigger if exists protect_audio_recording_deletion_fields
  on public.audio_recordings;
drop function if exists private.protect_walkthrough_deletion_fields();
drop function if exists private.protect_audio_recording_deletion_fields();

-- Restore the pre-contract helper: an organization walkthrough's historical
-- owner or a current member may use the legacy browser write surface.
create or replace function private.user_can_write_walkthrough(
  p_user_id uuid,
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select p_user_id is not null
    and p_walkthrough_id is not null
    and exists (
      select 1
      from public.walkthroughs w
      where w.id = p_walkthrough_id
        and w.deleted_at is null
        and (
          w.owner_id = p_user_id
          or (
            w.organization_id is not null
            and exists (
              select 1
              from public.organization_members m
              where m.organization_id = w.organization_id
                and m.user_id = p_user_id
                and m.status = 'active'
            )
          )
        )
    );
$$;

create or replace function private.current_user_can_write_walkthrough(
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select private.user_can_write_walkthrough(
    (select auth.uid()), p_walkthrough_id
  );
$$;

revoke all on function private.user_can_write_walkthrough(uuid, uuid)
  from public, anon, authenticated;
grant execute on function private.current_user_can_write_walkthrough(uuid)
  to authenticated;

drop policy if exists walkthroughs_owner_or_org_select
  on public.walkthroughs;
drop policy if exists walkthroughs_owner_or_org_insert
  on public.walkthroughs;
drop policy if exists walkthroughs_owner_or_org_update
  on public.walkthroughs;
drop policy if exists walkthroughs_owner_or_org_all
  on public.walkthroughs;
create policy walkthroughs_owner_or_org_all on public.walkthroughs
  for all to authenticated
  using (
    owner_id = (select auth.uid())
    or (
      organization_id is not null
      and exists (
        select 1 from public.organization_members m
        where m.organization_id = walkthroughs.organization_id
          and m.user_id = (select auth.uid())
          and m.status = 'active'
      )
    )
  )
  with check (
    owner_id = (select auth.uid())
    or (
      organization_id is not null
      and exists (
        select 1 from public.organization_members m
        where m.organization_id = walkthroughs.organization_id
          and m.user_id = (select auth.uid())
          and m.status = 'active'
      )
    )
  );

drop policy if exists audio_recordings_owner_or_org_select
  on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_insert
  on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_update
  on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_all
  on public.audio_recordings;
create policy audio_recordings_owner_or_org_all on public.audio_recordings
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

grant select, insert, update, delete on public.walkthroughs,
  public.audio_recordings to authenticated;

drop policy if exists walkthrough_assets_owner_insert on storage.objects;
create policy walkthrough_assets_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists walkthrough_assets_owner_delete on storage.objects;
create policy walkthrough_assets_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
