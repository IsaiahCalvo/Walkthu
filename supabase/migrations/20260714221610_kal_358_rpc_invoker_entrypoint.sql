begin;

set local lock_timeout = '5s';
set local statement_timeout = '2min';
set local search_path = pg_catalog;

select pg_advisory_xact_lock(
  hashtextextended('walkthru:kal-358:rpc-invoker-entrypoint', 0)
);

do $$
declare
  v_public_function regprocedure := to_regprocedure(
    'public.mutate_saved_annotations(uuid,uuid,jsonb)'
  );
  v_public_security_definer boolean;
  v_public_return_type regtype;
  v_enforce_reservations boolean;
  v_contract_enforced_at timestamptz;
  v_insert_with_check constant text :=
    '((owner_id = ( SELECT auth.uid() AS uid)) AND ' ||
    '((organization_id IS NULL) OR (EXISTS ( SELECT 1 FROM ' ||
    'public.organization_members member WHERE ' ||
    '((member.organization_id = walkthroughs.organization_id) AND ' ||
    '(member.user_id = ( SELECT auth.uid() AS uid)) AND ' ||
    '(member.status = ''active''::text))))))';
  v_update_predicate constant text :=
    'private.current_user_can_write_walkthrough(id)';
begin
  select enforce_reservations, contract_enforced_at
    into v_enforce_reservations, v_contract_enforced_at
  from private.audio_upload_rollout_config
  where singleton;

  if not found
     or not coalesce(v_enforce_reservations, false)
     or v_contract_enforced_at is null then
    raise exception 'KAL-358 requires the active KAL-321 contract';
  end if;

  if not exists (
    select 1
    from pg_policy policy_record
    join pg_class table_record on table_record.oid = policy_record.polrelid
    join pg_namespace namespace_record
      on namespace_record.oid = table_record.relnamespace
    where namespace_record.nspname = 'public'
      and table_record.relname = 'walkthroughs'
      and policy_record.polname = 'walkthroughs_canonical_insert'
      and policy_record.polpermissive
      and policy_record.polroles = array['authenticated'::regrole::oid]
      and policy_record.polcmd = 'a'
      and policy_record.polqual is null
      and regexp_replace(
        pg_get_expr(
          policy_record.polwithcheck, policy_record.polrelid, false
        ),
        '[[:space:]]+', ' ', 'g'
      ) = v_insert_with_check
  ) or not exists (
    select 1
    from pg_policy policy_record
    join pg_class table_record on table_record.oid = policy_record.polrelid
    join pg_namespace namespace_record
      on namespace_record.oid = table_record.relnamespace
    where namespace_record.nspname = 'public'
      and table_record.relname = 'walkthroughs'
      and policy_record.polname = 'walkthroughs_canonical_update'
      and policy_record.polpermissive
      and policy_record.polroles = array['authenticated'::regrole::oid]
      and policy_record.polcmd = 'w'
      and pg_get_expr(
        policy_record.polqual, policy_record.polrelid, false
      ) = v_update_predicate
      and pg_get_expr(
        policy_record.polwithcheck, policy_record.polrelid, false
      ) = v_update_predicate
  ) or (
    select count(*)
    from pg_policy policy_record
    join pg_class table_record on table_record.oid = policy_record.polrelid
    join pg_namespace namespace_record
      on namespace_record.oid = table_record.relnamespace
    where namespace_record.nspname = 'public'
      and table_record.relname = 'walkthroughs'
      and policy_record.polcmd in ('a', 'w')
  ) <> 2 then
    raise exception 'KAL-358 requires KAL-357 canonical-only walkthrough writes';
  end if;

  if v_public_function is null
     or to_regprocedure(
       'private.mutate_saved_annotations_internal(uuid,uuid,jsonb)'
     ) is not null then
    raise exception 'KAL-358 requires the unsplit KAL-352 annotation RPC';
  end if;

  select procedure_record.prosecdef, procedure_record.prorettype::regtype
    into v_public_security_definer, v_public_return_type
  from pg_proc procedure_record
  where procedure_record.oid = v_public_function;

  if not coalesce(v_public_security_definer, false)
     or v_public_return_type is distinct from 'jsonb'::regtype
     or not has_function_privilege(
       'authenticated', v_public_function, 'execute'
     )
     or has_function_privilege('anon', v_public_function, 'execute')
     or has_function_privilege('service_role', v_public_function, 'execute')
     or not has_schema_privilege('authenticated', 'private', 'usage') then
    raise exception 'KAL-358 requires the reviewed KAL-352 RPC privileges';
  end if;
end;
$$;

alter function public.mutate_saved_annotations(uuid, uuid, jsonb)
  set schema private;
alter function private.mutate_saved_annotations(uuid, uuid, jsonb)
  rename to mutate_saved_annotations_internal;
alter function private.mutate_saved_annotations_internal(uuid, uuid, jsonb)
  security definer;

revoke all on function
  private.mutate_saved_annotations_internal(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function
  private.mutate_saved_annotations_internal(uuid, uuid, jsonb)
  to authenticated;

create function public.mutate_saved_annotations(
  p_walkthrough_id uuid,
  p_mutation_id uuid,
  p_operations jsonb
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.mutate_saved_annotations_internal(
    p_walkthrough_id,
    p_mutation_id,
    p_operations
  );
$$;

revoke all on function public.mutate_saved_annotations(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.mutate_saved_annotations(uuid, uuid, jsonb)
  to authenticated;

comment on function
  private.mutate_saved_annotations_internal(uuid, uuid, jsonb) is
  'KAL-358 non-exposed privileged implementation for the saved-annotation mutation contract.';
comment on function public.mutate_saved_annotations(uuid, uuid, jsonb) is
  'KAL-358 SECURITY INVOKER PostgREST entrypoint for the saved-annotation mutation contract.';

do $$
declare
  v_public_function regprocedure := to_regprocedure(
    'public.mutate_saved_annotations(uuid,uuid,jsonb)'
  );
  v_internal_function regprocedure := to_regprocedure(
    'private.mutate_saved_annotations_internal(uuid,uuid,jsonb)'
  );
begin
  if v_public_function is null
     or v_internal_function is null
     or exists (
       select 1
       from pg_proc procedure_record
       where procedure_record.oid = v_public_function
         and procedure_record.prosecdef
     )
     or not exists (
       select 1
       from pg_proc procedure_record
       where procedure_record.oid = v_internal_function
         and procedure_record.prosecdef
     )
     or not has_function_privilege(
       'authenticated', v_public_function, 'execute'
     )
     or not has_function_privilege(
       'authenticated', v_internal_function, 'execute'
     )
     or has_function_privilege('anon', v_public_function, 'execute')
     or has_function_privilege('anon', v_internal_function, 'execute')
     or has_function_privilege('service_role', v_public_function, 'execute')
     or has_function_privilege('service_role', v_internal_function, 'execute') then
    raise exception 'KAL-358 RPC split postcondition failed';
  end if;
end;
$$;

notify pgrst, 'reload schema';

commit;
