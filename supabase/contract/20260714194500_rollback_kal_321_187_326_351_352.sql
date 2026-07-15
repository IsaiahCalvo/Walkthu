-- KAL-355 composite capability rollback for the KAL-321/KAL-187/KAL-326/
-- KAL-351/KAL-352/KAL-358/KAL-353/KAL-359/KAL-362 stack. This preserves all additive
-- schema, mutation receipts, canonical attribution repairs, and hardening.
-- The annotation RPC is disabled by revoking both entrypoint and internal
-- execution. The tested KAL-321 rollback is inlined to keep this atomic.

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
    raise exception 'KAL-355 requires the active KAL-321 contract';
  end if;
  if to_regclass('private.account_deletion_requests') is null
     or to_regclass(
       'private.account_deletion_organization_candidates'
     ) is null
     or to_regclass(
       'private.account_deletion_organization_transfers'
     ) is null
     or to_regprocedure(
       'private.current_user_account_is_active()'
     ) is null
     or to_regprocedure(
       'private.prepare_supabase_auth_user_delete_cascade()'
     ) is null
     or to_regprocedure(
       'private.is_supabase_auth_user_delete_cascade(uuid,uuid)'
     ) is null
     or to_regprocedure(
       'private.account_deletion_has_untransferred_shared_ownership(uuid)'
     ) is null
     or to_regprocedure(
       'public.prepare_account_deletion(uuid)'
     ) is null
     or to_regprocedure(
       'public.list_account_deletion_owned_storage(uuid)'
     ) is null
     or to_regprocedure(
       'private.prevent_deleting_account_reservation_write()'
     ) is null
     or to_regprocedure(
       'private.prevent_deleting_account_storage_owner_write()'
     ) is null
     or not exists (
       select 1 from pg_catalog.pg_trigger trigger
       where trigger.tgrelid = to_regclass('auth.users')
         and trigger.tgname = 'prepare_walkthru_auth_user_delete_cascade'
         and trigger.tgfoid =
           'private.prepare_supabase_auth_user_delete_cascade()'::regprocedure
         and trigger.tgenabled = 'O'
         and trigger.tgtype::integer = 11
         and not trigger.tgisinternal
     ) or not exists (
       select 1 from pg_catalog.pg_trigger trigger
       where trigger.tgrelid = 'public.audio_upload_reservations'::regclass
         and trigger.tgname = 'prevent_deleting_account_reservation_write'
         and trigger.tgfoid =
           'private.prevent_deleting_account_reservation_write()'::regprocedure
         and trigger.tgenabled = 'O'
         and trigger.tgtype::integer = 23
         and not trigger.tgisinternal
     ) or not exists (
       select 1 from pg_catalog.pg_trigger trigger
       where trigger.tgrelid = 'storage.objects'::regclass
         and trigger.tgname = 'prevent_deleting_account_storage_owner_write'
         and trigger.tgfoid =
           'private.prevent_deleting_account_storage_owner_write()'::regprocedure
         and trigger.tgenabled = 'O'
         and trigger.tgtype::integer = 23
         and not trigger.tgisinternal
     ) or not exists (
       select 1 from pg_catalog.pg_policy policy
       where policy.polrelid = 'storage.objects'::regclass
         and policy.polname = 'account_deletion_active_insert'
         and not policy.polpermissive
         and policy.polcmd = 'a'
         and policy.polroles = array['authenticated'::regrole::oid]
         and position(
           'current_user_account_is_active' in
           pg_catalog.pg_get_expr(policy.polwithcheck, policy.polrelid)
         ) > 0
     ) or not exists (
       select 1 from pg_catalog.pg_policy policy
       where policy.polrelid = 'storage.objects'::regclass
         and policy.polname = 'account_deletion_active_update'
         and not policy.polpermissive
         and policy.polcmd = 'w'
         and policy.polroles = array['authenticated'::regrole::oid]
         and position(
           'current_user_account_is_active' in
           pg_catalog.pg_get_expr(policy.polwithcheck, policy.polrelid)
         ) > 0
     ) then
    raise exception 'KAL-355 requires the deployed KAL-362 account deletion boundary';
  end if;
  if to_regclass('private.annotation_mutation_receipts') is null
     or to_regprocedure(
       'public.mutate_saved_annotations(uuid,uuid,jsonb)'
     ) is null
     or to_regprocedure(
       'private.mutate_saved_annotations_internal(uuid,uuid,jsonb)'
     ) is null
     or to_regprocedure(
       'private.annotation_restorable_stroke_point_count(jsonb)'
     ) is null
     or to_regprocedure(
       'public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'
     ) is null
     or to_regprocedure(
       'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'
     ) is null
     or exists (
       select 1
       from pg_proc procedure_record
       where procedure_record.oid = to_regprocedure(
         'public.mutate_saved_annotations(uuid,uuid,jsonb)'
       )
         and procedure_record.prosecdef
     )
     or not exists (
       select 1
       from pg_proc procedure_record
       where procedure_record.oid = to_regprocedure(
         'private.mutate_saved_annotations_internal(uuid,uuid,jsonb)'
       )
         and procedure_record.prosecdef
     )
     or exists (
       select 1
       from pg_proc procedure_record
       where procedure_record.oid = to_regprocedure(
         'public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'
       )
         and procedure_record.prosecdef
     )
     or not exists (
       select 1
       from pg_proc procedure_record
       where procedure_record.oid = to_regprocedure(
         'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'
       )
         and procedure_record.prosecdef
     )
     or exists (
       select 1
       from pg_proc procedure_record
       where procedure_record.oid in (
         to_regprocedure(
           'public.mutate_saved_annotations(uuid,uuid,jsonb)'
         )::oid,
         to_regprocedure(
           'private.mutate_saved_annotations_internal(uuid,uuid,jsonb)'
         )::oid,
         to_regprocedure(
           'public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'
         )::oid,
         to_regprocedure(
           'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'
         )::oid
       )
         and (
           not has_function_privilege(
             'authenticated', procedure_record.oid, 'execute'
           )
           or has_function_privilege(
             'anon', procedure_record.oid, 'execute'
           )
           or has_function_privilege(
             'service_role', procedure_record.oid, 'execute'
           )
           or exists (
             select 1
             from aclexplode(procedure_record.proacl) privilege
             where privilege.privilege_type = 'EXECUTE'
               and (
                 privilege.grantee not in (
                   procedure_record.proowner,
                   'authenticated'::regrole::oid
                 )
                 or (
                   privilege.grantee = 'authenticated'::regrole::oid
                   and privilege.is_grantable
                 )
               )
           )
         )
     )
     or not exists (
       select 1
       from pg_constraint constraint_record
       where constraint_record.conrelid =
         to_regclass('private.annotation_mutation_receipts')
         and constraint_record.conname =
           'annotation_mutation_receipts_result_metadata_size'
     ) then
    raise exception 'KAL-355 requires the deployed KAL-351/KAL-352/KAL-358/KAL-353/KAL-359 contract';
  end if;
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'annotations'
      and policyname = 'annotations_canonical_read'
  ) then
    raise exception 'KAL-355 requires the deployed KAL-187/KAL-326 policies';
  end if;
end;
$$;

-- Disable both layers of the additive annotation mutation surface without
-- deleting either function, receipts, helpers, revisions, or user data.
revoke all on function public.mutate_saved_annotations(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function
  private.mutate_saved_annotations_internal(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.commit_imported_pdf_annotation_edits(
  uuid, uuid, uuid, uuid, uuid, integer, uuid, jsonb
) from public, anon, authenticated, service_role;
revoke all on function
  private.commit_imported_pdf_annotation_edits_internal(
    uuid, uuid, uuid, uuid, uuid, integer, uuid, jsonb
  ) from public, anon, authenticated, service_role;

do $$
begin
  if exists (
    select 1
    from pg_proc procedure_record
    where procedure_record.oid in (
      'public.mutate_saved_annotations(uuid,uuid,jsonb)'::regprocedure::oid,
      'private.mutate_saved_annotations_internal(uuid,uuid,jsonb)'::regprocedure::oid,
      'public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure::oid,
      'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure::oid
    )
      and exists (
        select 1
        from aclexplode(procedure_record.proacl) privilege
        where privilege.privilege_type = 'EXECUTE'
          and privilege.grantee <> procedure_record.proowner
      )
  ) then
    raise exception 'KAL-355 rollback RPC revocation postcondition failed';
  end if;
end;
$$;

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

-- Retain KAL-187's canonical helpers and walkthrough policies. Reverting
-- those would let a removed historical organization creator back into every
-- KAL-326 child-table policy. KAL-321's browser delete capability only needs
-- the table grant because KAL-187 already has an explicit canonical policy.
-- Its canonical UPDATE check intentionally excludes a proposed soft-deleted
-- row, so replace only that check while rollback compatibility is active. The
-- retained trigger keeps parent identity immutable and blocks pending uploads;
-- USING still evaluates canonical access against the existing active row.
drop policy if exists walkthroughs_owner_or_org_insert on public.walkthroughs;
drop policy if exists walkthroughs_owner_or_org_update on public.walkthroughs;
drop policy if exists walkthroughs_capability_rollback_update
  on public.walkthroughs;
drop policy if exists walkthroughs_canonical_update on public.walkthroughs;
create policy walkthroughs_capability_rollback_update on public.walkthroughs
  for update to authenticated
  using (private.current_user_can_write_walkthrough(id))
  with check (
    (organization_id is null and owner_id = (select auth.uid()))
    or (
      organization_id is not null
      and exists (
        select 1 from public.organization_members member
        where member.organization_id = walkthroughs.organization_id
          and member.user_id = (select auth.uid())
          and member.status = 'active'
      )
    )
  );
grant select, insert, update, delete on public.walkthroughs to authenticated;

-- Retain KAL-326's read/insert/update policies and restore only the browser
-- delete capability removed by KAL-321.
drop policy if exists audio_recordings_owner_or_org_select
  on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_insert
  on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_update
  on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_all
  on public.audio_recordings;
drop policy if exists audio_recordings_canonical_delete
  on public.audio_recordings;
create policy audio_recordings_canonical_delete on public.audio_recordings
  for delete to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id));
grant select, insert, update, delete on public.audio_recordings to authenticated;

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
