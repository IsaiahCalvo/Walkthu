-- Re-forward the compatibility surfaces that KAL-321's rollback intentionally
-- changes. All other KAL-187 state remains deployed. Run after the KAL-321
-- contract and before reapplying the idempotent KAL-326 policy migration.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '2min';

select pg_advisory_xact_lock(
  hashtextextended('walkthru:kal-355:composite-database-rollback', 0)
);

do $$
declare
  v_enforce_reservations boolean;
  v_contract_enforced_at timestamptz;
begin
  select enforce_reservations, contract_enforced_at
    into v_enforce_reservations, v_contract_enforced_at
  from private.audio_upload_rollout_config
  where singleton;
  if not found
     or not coalesce(v_enforce_reservations, false)
     or v_contract_enforced_at is null then
    raise exception 'KAL-355 KAL-187 restore requires the active KAL-321 contract';
  end if;
  if to_regclass('private.walkthrough_upload_scaffolds') is null
     or to_regprocedure(
       'private.current_user_can_read_walkthrough(uuid)'
     ) is null
     or to_regprocedure(
       'private.current_user_can_manage_walkthrough(uuid)'
     ) is null then
    raise exception 'KAL-355 KAL-187 restore requires retained KAL-187 state';
  end if;
end;
$$;

create or replace function private.current_user_can_write_walkthrough(
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public, private
stable
as $$
  select private.user_can_write_walkthrough(
      (select auth.uid()), p_walkthrough_id
    )
    and private.user_can_access_pending_walkthrough(
      (select auth.uid()), p_walkthrough_id
    );
$$;

revoke all on function private.current_user_can_write_walkthrough(uuid)
  from public, anon;
grant execute on function private.current_user_can_write_walkthrough(uuid)
  to authenticated;

drop policy if exists walkthroughs_owner_or_org_all on public.walkthroughs;
drop policy if exists walkthroughs_shared_select on public.walkthroughs;
drop policy if exists walkthroughs_owner_or_org_select on public.walkthroughs;
drop policy if exists walkthroughs_owner_or_org_insert on public.walkthroughs;
drop policy if exists walkthroughs_owner_or_org_update on public.walkthroughs;
drop policy if exists walkthroughs_capability_rollback_update
  on public.walkthroughs;
drop policy if exists walkthroughs_canonical_read on public.walkthroughs;
drop policy if exists walkthroughs_canonical_insert on public.walkthroughs;
drop policy if exists walkthroughs_canonical_update on public.walkthroughs;
drop policy if exists walkthroughs_canonical_delete on public.walkthroughs;
create policy walkthroughs_canonical_read on public.walkthroughs
  for select to authenticated
  using (private.current_user_can_read_walkthrough(id));
create policy walkthroughs_canonical_insert on public.walkthroughs
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (
      organization_id is null
      or exists (
        select 1 from public.organization_members member
        where member.organization_id = walkthroughs.organization_id
          and member.user_id = (select auth.uid())
          and member.status = 'active'
      )
    )
  );
create policy walkthroughs_canonical_update on public.walkthroughs
  for update to authenticated
  using (private.current_user_can_write_walkthrough(id))
  with check (private.current_user_can_write_walkthrough(id));
create policy walkthroughs_canonical_delete on public.walkthroughs
  for delete to authenticated
  using (private.current_user_can_manage_walkthrough(id));

drop policy if exists walkthrough_assets_owner_insert on storage.objects;
create policy walkthrough_assets_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'walkthrough-assets'
    and not (
      'recording-uploads' = any(storage.foldername(name))
      or 'recordings' = any(storage.foldername(name))
    )
    and (
      private.current_user_can_write_walkthrough_storage_object(name)
      or (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and private.current_user_can_write_unreferenced_storage_object(name)
      )
    )
  );

drop policy if exists walkthrough_assets_owner_select on storage.objects;
create policy walkthrough_assets_owner_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (
      private.current_user_can_read_walkthrough_storage_object(name)
      or private.current_user_can_read_unreferenced_storage_object(name)
    )
  );

drop policy if exists walkthrough_assets_shared_select on storage.objects;
create policy walkthrough_assets_shared_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and private.current_user_can_read_walkthrough_storage_object(name)
  );

drop policy if exists walkthrough_assets_owner_delete on storage.objects;
create policy walkthrough_assets_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and not (
      'recording-uploads' = any(storage.foldername(name))
      or 'recordings' = any(storage.foldername(name))
    )
    and (
      private.current_user_can_write_walkthrough_storage_object(name)
      or (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and private.current_user_can_write_unreferenced_storage_object(name)
      )
    )
  );

drop policy if exists walkthrough_assets_collaborator_update on storage.objects;
create policy walkthrough_assets_collaborator_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and not (
      'recording-uploads' = any(storage.foldername(name))
      or 'recordings' = any(storage.foldername(name))
    )
    and (
      private.current_user_can_write_walkthrough_storage_object(name)
      or (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and private.current_user_can_write_unreferenced_storage_object(name)
      )
    )
  )
  with check (
    bucket_id = 'walkthrough-assets'
    and not (
      'recording-uploads' = any(storage.foldername(name))
      or 'recordings' = any(storage.foldername(name))
    )
    and (
      private.current_user_can_write_walkthrough_storage_object(name)
      or (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and private.current_user_can_write_unreferenced_storage_object(name)
      )
    )
  );

grant select, insert, update, delete on storage.objects to authenticated;

commit;
