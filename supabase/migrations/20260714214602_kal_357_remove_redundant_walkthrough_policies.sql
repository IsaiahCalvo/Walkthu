-- KAL-357: KAL-187's canonical policies supersede the separately named
-- KAL-321 insert/update policies. Remove the redundant permissive paths only
-- after proving the restrictive contract and canonical replacements exist.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '2min';

select pg_advisory_xact_lock(
  hashtextextended('walkthru:kal-357:walkthrough-policy-cleanup', 0)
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
    raise exception 'KAL-357 requires the active KAL-321 contract';
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'walkthroughs'
      and policyname = 'walkthroughs_canonical_insert'
      and cmd = 'INSERT'
  ) or not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'walkthroughs'
      and policyname = 'walkthroughs_canonical_update'
      and cmd = 'UPDATE'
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
