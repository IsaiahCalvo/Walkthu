begin;

set local lock_timeout = '5s';
set local statement_timeout = '2min';
set local search_path = pg_catalog;

select pg_advisory_xact_lock(
  hashtextextended('walkthru:kal-363:aspect-truthful-imported-pdf-bounds', 0)
);

do $$
declare
  v_public_rpc regprocedure := to_regprocedure(
    'public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'
  );
  v_internal_rpc regprocedure := to_regprocedure(
    'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'
  );
  v_internal_source text;
  v_false_declarations constant text := $false_declarations$  v_center_x double precision;
  v_center_y double precision;
  v_extent_x double precision;
  v_extent_y double precision;
$false_declarations$;
  v_false_validation constant text := $false_validation$    v_center_x := v_left + v_width / 2;
    v_center_y := v_top + v_height / 2;
    v_extent_x := (
      abs(cos(v_rotation * pi() / 180)) * v_width
      + abs(sin(v_rotation * pi() / 180)) * v_height
    ) / 2;
    v_extent_y := (
      abs(sin(v_rotation * pi() / 180)) * v_width
      + abs(cos(v_rotation * pi() / 180)) * v_height
    ) / 2;
    if v_center_x - v_extent_x < -0.000001
       or v_center_x + v_extent_x > 1.000001
       or v_center_y - v_extent_y < -0.000001
       or v_center_y + v_extent_y > 1.000001 then
      raise exception 'rotated edit exceeds page bounds'
        using errcode = '22023';
    end if;
$false_validation$;
begin
  if to_regclass('public.imported_pdf_annotation_edits') is null
     or not exists (
       select 1
       from pg_constraint constraint_record
       where constraint_record.conrelid =
         'public.imported_pdf_annotation_edits'::regclass
         and constraint_record.conname =
           'imported_pdf_annotation_edits_rotated_bounds'
         and constraint_record.contype = 'c'
     )
     or not exists (
       select 1
       from pg_constraint constraint_record
       where constraint_record.conrelid =
         'public.imported_pdf_annotation_edits'::regclass
         and constraint_record.conname =
           'imported_pdf_annotation_edits_finite_geometry'
         and constraint_record.contype = 'c'
     )
     or not exists (
       select 1
       from pg_constraint constraint_record
       where constraint_record.conrelid =
         'public.imported_pdf_annotation_edits'::regclass
         and constraint_record.conname =
           'imported_pdf_annotation_edits_axis_bounds'
         and constraint_record.contype = 'c'
     )
     or not exists (
       select 1
       from pg_class table_record
       where table_record.oid =
         'public.imported_pdf_annotation_edits'::regclass
         and table_record.relrowsecurity
     ) then
    raise exception 'KAL-363 requires the reviewed KAL-353 table boundary';
  end if;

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
    raise exception 'KAL-363 requires the reviewed KAL-359 RPC boundary';
  end if;

  select procedure_record.prosrc
    into v_internal_source
  from pg_proc procedure_record
  where procedure_record.oid = v_internal_rpc;

  if v_internal_source is null
     or length(v_internal_source) - length(
       replace(v_internal_source, v_false_declarations, '')
     ) is distinct from length(v_false_declarations)
     or length(v_internal_source) - length(
       replace(v_internal_source, v_false_validation, '')
     ) is distinct from length(v_false_validation) then
    raise exception 'KAL-363 requires the reviewed square-coordinate validation';
  end if;
end;
$$;

alter table public.imported_pdf_annotation_edits
  drop constraint imported_pdf_annotation_edits_rotated_bounds;

do $$
declare
  v_internal_rpc regprocedure :=
    'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure;
  v_definition text;
  v_rewritten_definition text;
  v_false_declarations constant text := $false_declarations$  v_center_x double precision;
  v_center_y double precision;
  v_extent_x double precision;
  v_extent_y double precision;
$false_declarations$;
  v_false_validation constant text := $false_validation$    v_center_x := v_left + v_width / 2;
    v_center_y := v_top + v_height / 2;
    v_extent_x := (
      abs(cos(v_rotation * pi() / 180)) * v_width
      + abs(sin(v_rotation * pi() / 180)) * v_height
    ) / 2;
    v_extent_y := (
      abs(sin(v_rotation * pi() / 180)) * v_width
      + abs(cos(v_rotation * pi() / 180)) * v_height
    ) / 2;
    if v_center_x - v_extent_x < -0.000001
       or v_center_x + v_extent_x > 1.000001
       or v_center_y - v_extent_y < -0.000001
       or v_center_y + v_extent_y > 1.000001 then
      raise exception 'rotated edit exceeds page bounds'
        using errcode = '22023';
    end if;
$false_validation$;
begin
  select pg_get_functiondef(v_internal_rpc)
    into v_definition;
  v_rewritten_definition := replace(
    replace(v_definition, v_false_declarations, ''),
    v_false_validation,
    ''
  );
  if v_rewritten_definition is not distinct from v_definition then
    raise exception 'KAL-363 RPC rewrite made no change';
  end if;
  execute v_rewritten_definition;
end;
$$;

do $$
declare
  v_public_rpc regprocedure :=
    'public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure;
  v_internal_rpc regprocedure :=
    'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure;
  v_internal_source text;
begin
  select procedure_record.prosrc
    into v_internal_source
  from pg_proc procedure_record
  where procedure_record.oid = v_internal_rpc;

  if exists (
       select 1
       from pg_constraint constraint_record
       where constraint_record.conrelid =
         'public.imported_pdf_annotation_edits'::regclass
         and constraint_record.conname =
           'imported_pdf_annotation_edits_rotated_bounds'
     )
     or not exists (
       select 1
       from pg_constraint constraint_record
       where constraint_record.conrelid =
         'public.imported_pdf_annotation_edits'::regclass
         and constraint_record.conname in (
           'imported_pdf_annotation_edits_finite_geometry',
           'imported_pdf_annotation_edits_axis_bounds'
         )
       group by constraint_record.conrelid
       having count(*) = 2
     )
     or v_internal_source like '%rotated edit exceeds page bounds%'
     or v_internal_source like '%v_extent_x%'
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
     or has_function_privilege('service_role', v_internal_rpc, 'execute') then
    raise exception 'KAL-363 postcondition failed';
  end if;
end;
$$;

notify pgrst, 'reload schema';

commit;
