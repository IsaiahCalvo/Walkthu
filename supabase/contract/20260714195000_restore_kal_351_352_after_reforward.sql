-- Run only after reapplying, in order, KAL-321 contract, KAL-187, and KAL-326.
-- KAL-351/KAL-352/KAL-358/KAL-353/KAL-359 schema and receipts remain deployed
-- during rollback, so re-forward restores both RPC boundaries' exact grants.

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
    raise exception 'KAL-355 re-forward requires the active KAL-321 contract';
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
     or not exists (
       select 1
       from pg_constraint constraint_record
       where constraint_record.conrelid =
         to_regclass('private.annotation_mutation_receipts')
         and constraint_record.conname =
           'annotation_mutation_receipts_result_metadata_size'
     ) then
    raise exception 'KAL-355 re-forward requires retained KAL-351/KAL-352/KAL-358/KAL-353/KAL-359 state';
  end if;
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'annotations'
      and policyname = 'annotations_canonical_read'
  ) or not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'walkthroughs'
      and policyname = 'walkthroughs_canonical_read'
  ) then
    raise exception 'KAL-355 re-forward requires reapplied KAL-187/KAL-326 policies';
  end if;
end;
$$;

revoke all on function
  private.mutate_saved_annotations_internal(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.mutate_saved_annotations(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function
  private.commit_imported_pdf_annotation_edits_internal(
    uuid, uuid, uuid, uuid, uuid, integer, uuid, jsonb
  ) from public, anon, authenticated, service_role;
revoke all on function public.commit_imported_pdf_annotation_edits(
  uuid, uuid, uuid, uuid, uuid, integer, uuid, jsonb
) from public, anon, authenticated, service_role;

grant execute on function
  private.mutate_saved_annotations_internal(uuid, uuid, jsonb)
  to authenticated;
grant execute on function public.mutate_saved_annotations(uuid, uuid, jsonb)
  to authenticated;
grant execute on function
  private.commit_imported_pdf_annotation_edits_internal(
    uuid, uuid, uuid, uuid, uuid, integer, uuid, jsonb
  ) to authenticated;
grant execute on function public.commit_imported_pdf_annotation_edits(
  uuid, uuid, uuid, uuid, uuid, integer, uuid, jsonb
) to authenticated;

commit;
