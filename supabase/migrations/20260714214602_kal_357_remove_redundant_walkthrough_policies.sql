-- KAL-357: KAL-187's canonical policies supersede the separately named
-- KAL-321 insert/update policies. Remove the redundant permissive paths only
-- after proving the restrictive contract and canonical replacements exist.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '2min';
set local search_path = pg_catalog;

select pg_advisory_xact_lock(
  hashtextextended('walkthru:kal-357:walkthrough-policy-cleanup', 0)
);

do $$
declare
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
    raise exception 'KAL-357 requires the active KAL-321 contract';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_policy policy_record
    join pg_catalog.pg_class table_record
      on table_record.oid = policy_record.polrelid
    join pg_catalog.pg_namespace namespace_record
      on namespace_record.oid = table_record.relnamespace
    where namespace_record.nspname = 'public'
      and table_record.relname = 'walkthroughs'
      and policy_record.polname = 'walkthroughs_canonical_insert'
      and policy_record.polpermissive
      and policy_record.polroles =
        array['authenticated'::regrole::oid]
      and policy_record.polcmd = 'a'
      and policy_record.polqual is null
      and regexp_replace(
        pg_catalog.pg_get_expr(
          policy_record.polwithcheck, policy_record.polrelid, false
        ),
        '[[:space:]]+', ' ', 'g'
      ) = v_insert_with_check
  ) or not exists (
    select 1
    from pg_catalog.pg_policy policy_record
    join pg_catalog.pg_class table_record
      on table_record.oid = policy_record.polrelid
    join pg_catalog.pg_namespace namespace_record
      on namespace_record.oid = table_record.relnamespace
    where namespace_record.nspname = 'public'
      and table_record.relname = 'walkthroughs'
      and policy_record.polname = 'walkthroughs_canonical_update'
      and policy_record.polpermissive
      and policy_record.polroles =
        array['authenticated'::regrole::oid]
      and policy_record.polcmd = 'w'
      and pg_catalog.pg_get_expr(
        policy_record.polqual, policy_record.polrelid, false
      ) = v_update_predicate
      and pg_catalog.pg_get_expr(
        policy_record.polwithcheck, policy_record.polrelid, false
      ) = v_update_predicate
  ) then
    raise exception 'KAL-357 requires canonical walkthrough write policies';
  end if;
end;
$$;

drop policy if exists walkthroughs_owner_or_org_insert
  on public.walkthroughs;
drop policy if exists walkthroughs_owner_or_org_update
  on public.walkthroughs;

commit;
