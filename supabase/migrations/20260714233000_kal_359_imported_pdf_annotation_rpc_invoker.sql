begin;

set local lock_timeout = '5s';
set local statement_timeout = '2min';
set local search_path = pg_catalog;

select pg_advisory_xact_lock(
  hashtextextended('walkthru:kal-359:imported-pdf-rpc-invoker', 0)
);

do $$
declare
  v_import_rpc regprocedure := to_regprocedure(
    'public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'
  );
  v_saved_public_rpc regprocedure := to_regprocedure(
    'public.mutate_saved_annotations(uuid,uuid,jsonb)'
  );
  v_saved_internal_rpc regprocedure := to_regprocedure(
    'private.mutate_saved_annotations_internal(uuid,uuid,jsonb)'
  );
  v_import_language name;
  v_import_return_type regtype;
  v_import_returns_set boolean;
  v_import_security_definer boolean;
  v_import_config text[];
begin
  if v_saved_public_rpc is null
     or v_saved_internal_rpc is null
     or exists (
       select 1
       from pg_proc procedure_record
       where procedure_record.oid = v_saved_public_rpc
         and procedure_record.prosecdef
     )
     or not exists (
       select 1
       from pg_proc procedure_record
       where procedure_record.oid = v_saved_internal_rpc
         and procedure_record.prosecdef
     )
     or not has_function_privilege(
       'authenticated', v_saved_public_rpc, 'execute'
     )
     or not has_function_privilege(
       'authenticated', v_saved_internal_rpc, 'execute'
     )
     or has_function_privilege('anon', v_saved_public_rpc, 'execute')
     or has_function_privilege('anon', v_saved_internal_rpc, 'execute')
     or has_function_privilege('service_role', v_saved_public_rpc, 'execute')
     or has_function_privilege('service_role', v_saved_internal_rpc, 'execute')
     or exists (
       select 1
       from pg_proc procedure_record
       cross join lateral aclexplode(procedure_record.proacl) privilege
       where procedure_record.oid in (
         v_saved_public_rpc::oid,
         v_saved_internal_rpc::oid
       )
         and privilege.privilege_type = 'EXECUTE'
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
     or not has_schema_privilege('authenticated', 'private', 'usage') then
    raise exception 'KAL-359 requires the reviewed KAL-358 RPC boundary';
  end if;

  if v_import_rpc is null
     or to_regprocedure(
       'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'
     ) is not null then
    raise exception 'KAL-359 requires the reviewed KAL-353 RPC';
  end if;

  select
    language_record.lanname,
    procedure_record.prorettype::regtype,
    procedure_record.proretset,
    procedure_record.prosecdef,
    procedure_record.proconfig
  into
    v_import_language,
    v_import_return_type,
    v_import_returns_set,
    v_import_security_definer,
    v_import_config
  from pg_proc procedure_record
  join pg_language language_record
    on language_record.oid = procedure_record.prolang
  where procedure_record.oid = v_import_rpc;

  if v_import_language is distinct from 'plpgsql'
     or v_import_return_type is distinct from 'record'::regtype
     or not coalesce(v_import_returns_set, false)
     or not coalesce(v_import_security_definer, false)
     or not coalesce(v_import_config @> array['search_path=""'], false)
     or not has_function_privilege('authenticated', v_import_rpc, 'execute')
     or has_function_privilege('anon', v_import_rpc, 'execute')
     or has_function_privilege('service_role', v_import_rpc, 'execute')
     or exists (
       select 1
       from pg_proc procedure_record
       cross join lateral aclexplode(procedure_record.proacl) privilege
       where procedure_record.oid = v_import_rpc
         and privilege.privilege_type = 'EXECUTE'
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
     ) then
    raise exception 'KAL-359 requires the reviewed KAL-353 RPC';
  end if;
end;
$$;

alter function public.commit_imported_pdf_annotation_edits(
  uuid,
  uuid,
  uuid,
  uuid,
  uuid,
  integer,
  uuid,
  jsonb
) set schema private;
alter function private.commit_imported_pdf_annotation_edits(
  uuid,
  uuid,
  uuid,
  uuid,
  uuid,
  integer,
  uuid,
  jsonb
) rename to commit_imported_pdf_annotation_edits_internal;
alter function private.commit_imported_pdf_annotation_edits_internal(
  uuid,
  uuid,
  uuid,
  uuid,
  uuid,
  integer,
  uuid,
  jsonb
) security definer;

revoke all on function private.commit_imported_pdf_annotation_edits_internal(
  uuid,
  uuid,
  uuid,
  uuid,
  uuid,
  integer,
  uuid,
  jsonb
) from public, anon, authenticated, service_role;
grant execute on function private.commit_imported_pdf_annotation_edits_internal(
  uuid,
  uuid,
  uuid,
  uuid,
  uuid,
  integer,
  uuid,
  jsonb
) to authenticated;

create function public.commit_imported_pdf_annotation_edits(
  p_actor_id uuid,
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_source_asset_id uuid,
  p_page_index integer,
  p_mutation_id uuid,
  p_edits jsonb
)
returns table (
  status text,
  walkthrough_id uuid,
  floor_id uuid,
  asset_id uuid,
  source_asset_id uuid,
  page_index integer,
  source_id text,
  present boolean,
  left_pct double precision,
  top_pct double precision,
  width_pct double precision,
  height_pct double precision,
  rotation_deg double precision,
  hidden boolean,
  revision integer,
  updated_at timestamptz
)
language sql
security invoker
set search_path = ''
as $$
  select *
  from private.commit_imported_pdf_annotation_edits_internal(
    p_actor_id,
    p_walkthrough_id,
    p_floor_id,
    p_asset_id,
    p_source_asset_id,
    p_page_index,
    p_mutation_id,
    p_edits
  );
$$;

revoke all on function public.commit_imported_pdf_annotation_edits(
  uuid,
  uuid,
  uuid,
  uuid,
  uuid,
  integer,
  uuid,
  jsonb
) from public, anon, authenticated, service_role;
grant execute on function public.commit_imported_pdf_annotation_edits(
  uuid,
  uuid,
  uuid,
  uuid,
  uuid,
  integer,
  uuid,
  jsonb
) to authenticated;

comment on function private.commit_imported_pdf_annotation_edits_internal(
  uuid,
  uuid,
  uuid,
  uuid,
  uuid,
  integer,
  uuid,
  jsonb
) is 'KAL-359 non-exposed privileged implementation for imported PDF annotation edit commits.';
comment on function public.commit_imported_pdf_annotation_edits(
  uuid,
  uuid,
  uuid,
  uuid,
  uuid,
  integer,
  uuid,
  jsonb
) is 'KAL-359 SECURITY INVOKER PostgREST entrypoint for imported PDF annotation edit commits.';

do $$
declare
  v_public_rpc regprocedure := to_regprocedure(
    'public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'
  );
  v_internal_rpc regprocedure := to_regprocedure(
    'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'
  );
begin
  if v_public_rpc is null
     or v_internal_rpc is null
     or exists (
       select 1
       from pg_proc procedure_record
       where procedure_record.oid = v_public_rpc
         and procedure_record.prosecdef
     )
     or not exists (
       select 1
       from pg_proc procedure_record
       where procedure_record.oid = v_internal_rpc
         and procedure_record.prosecdef
     )
     or pg_get_function_result(v_public_rpc) is distinct from
        pg_get_function_result(v_internal_rpc)
     or not has_function_privilege('authenticated', v_public_rpc, 'execute')
     or not has_function_privilege('authenticated', v_internal_rpc, 'execute')
     or has_function_privilege('anon', v_public_rpc, 'execute')
     or has_function_privilege('anon', v_internal_rpc, 'execute')
     or has_function_privilege('service_role', v_public_rpc, 'execute')
     or has_function_privilege('service_role', v_internal_rpc, 'execute')
     or exists (
       select 1
       from pg_proc procedure_record
       cross join lateral aclexplode(procedure_record.proacl) privilege
       where procedure_record.oid in (v_public_rpc::oid, v_internal_rpc::oid)
         and privilege.privilege_type = 'EXECUTE'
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
     ) then
    raise exception 'KAL-359 RPC split postcondition failed';
  end if;
end;
$$;

notify pgrst, 'reload schema';

commit;
