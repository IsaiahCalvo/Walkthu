-- KAL-321 contract artifact. Intentionally outside supabase/migrations.
-- Apply only after every assertion below passes in the live project and the
-- rollout runbook confirms compatible web/mobile versions are deployed.

do $$
declare
  v_ledger_backfilled_at timestamptz;
begin
  select c.ledger_backfilled_at into v_ledger_backfilled_at
  from private.audio_upload_rollout_config c
  where c.singleton;
  if v_ledger_backfilled_at is null
     or not (v_ledger_backfilled_at <= now() - interval '28 hours') then
    raise exception 'exact-path ledger grace is incomplete';
  end if;
  if exists (
    select 1
    from storage.objects o
    left join public.walkthrough_storage_ledger l
      on l.bucket_id = o.bucket_id and l.object_name = o.name and l.present
    where o.bucket_id = 'walkthrough-assets' and l.object_name is null
  ) then
    raise exception 'live Storage objects are missing from the exact-path ledger';
  end if;
  if exists (
    select 1 from public.walkthrough_storage_ledger l
    where l.present and l.workspace_kind = 'unclassified'
  ) then
    raise exception 'unclassified live Storage objects remain';
  end if;
  if exists (
    select 1 from public.walkthroughs w
    where w.deleted_at is not null and not exists (
      select 1 from public.walkthrough_deletion_tombstones t
      where t.walkthrough_id = w.id
    )
  ) then
    raise exception 'soft-deleted walkthroughs are missing durable tombstones';
  end if;
  if exists (
    select 1 from private.audio_upload_rollout_metrics m
    where m.metric_name in ('direct_audio_storage_write', 'legacy_finalization')
      and m.last_seen_at > now() - interval '28 hours'
  ) then
    raise exception 'legacy or direct audio writes remain inside the grace window';
  end if;
end;
$$;

-- Contract phase: only the server may create or delete objects in the two
-- audio namespaces. Other authenticated writes retain canonical parent checks
-- and are synchronously attributed by the exact-path ledger trigger.
drop policy if exists walkthrough_assets_owner_insert on storage.objects;
create policy walkthrough_assets_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not (
      'recording-uploads' = any(storage.foldername(name))
      or 'recordings' = any(storage.foldername(name))
    )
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
  );

drop policy if exists walkthrough_assets_owner_delete on storage.objects;
create policy walkthrough_assets_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not (
      'recording-uploads' = any(storage.foldername(name))
      or 'recordings' = any(storage.foldername(name))
    )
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
  );

update private.audio_upload_rollout_config
set enforce_reservations = true,
    contract_enforced_at = now()
where singleton;
