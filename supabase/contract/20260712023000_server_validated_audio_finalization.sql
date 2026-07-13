-- KAL-321 contract artifact. Intentionally outside supabase/migrations.
-- Apply only after every assertion below passes in the live project and the
-- rollout runbook confirms compatible web/mobile versions are deployed.

begin;

-- Hold every mutation source behind the gate until the restrictive functions,
-- triggers, policies, and rollout flag commit together.
lock table
  public.organization_members,
  public.walkthroughs,
  public.walkthrough_deletion_tombstones,
  public.audio_recordings,
  public.audio_recording_deletion_tombstones,
  public.audio_upload_reservations,
  public.floor_assets,
  public.media_assets,
  public.transcripts,
  public.tts_assets,
  public.movement_paths,
  public.node_types,
  storage.objects,
  public.walkthrough_storage_ledger,
  public.walkthrough_storage_workspace_usage,
  public.audio_ranges,
  public.transcript_cues,
  public.transcript_insights,
  public.action_items,
  private.audio_upload_rollout_config,
  private.audio_upload_rollout_metrics
in share row exclusive mode;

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
    where o.bucket_id = 'walkthrough-assets'
      and (
        o.metadata is null
        or not (o.metadata ? 'size')
        or not ((o.metadata->>'size') ~ '^[0-9]+$')
        or length(o.metadata->>'size') > 18
      )
  ) then
    raise exception 'live Storage objects have invalid byte metadata';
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
    select 1
    from public.walkthrough_storage_ledger l
    left join storage.objects o
      on o.bucket_id = l.bucket_id and o.name = l.object_name
    where l.present and o.name is null
  ) then
    raise exception 'live exact-path ledger rows are missing Storage objects';
  end if;
  if exists (
    select 1
    from storage.objects o
    join public.walkthrough_storage_ledger l
      on l.bucket_id = o.bucket_id and l.object_name = o.name and l.present
    where o.bucket_id = 'walkthrough-assets'
      and l.size_bytes is distinct from case
        when o.metadata ? 'size'
          and (o.metadata->>'size') ~ '^[0-9]+$'
          and length(o.metadata->>'size') <= 18
          then (o.metadata->>'size')::bigint
        else 0::bigint
      end
  ) then
    raise exception 'live Storage object sizes differ from the exact-path ledger';
  end if;
  if exists (
    with expected as (
      select l.workspace_kind, l.workspace_id,
        sum(l.size_bytes)::bigint used_bytes,
        count(*)::bigint object_count
      from public.walkthrough_storage_ledger l
      where l.present and l.workspace_id is not null
      group by l.workspace_kind, l.workspace_id
    )
    select 1
    from expected e
    full join public.walkthrough_storage_workspace_usage u
      on u.workspace_kind = e.workspace_kind and u.workspace_id = e.workspace_id
    where (
        e.workspace_kind is null
        and (u.used_bytes <> 0 or u.object_count <> 0)
      )
      or u.workspace_kind is null
      or (
        e.workspace_kind is not null
        and (
          u.used_bytes is distinct from e.used_bytes
          or u.object_count is distinct from e.object_count
        )
      )
  ) then
    raise exception 'workspace usage counters differ from the exact-path ledger';
  end if;
  if exists (
    select 1 from public.walkthrough_storage_ledger l
    where l.present and l.workspace_kind = 'unclassified'
  ) then
    raise exception 'unclassified live Storage objects remain';
  end if;
  if exists (
    select 1
    from public.walkthrough_storage_ledger l
    where l.present
      and l.walkthrough_id is not null
      and not exists (
        select 1 from public.walkthroughs w where w.id = l.walkthrough_id
      )
      and not exists (
        select 1 from public.walkthrough_deletion_tombstones t
        where t.walkthrough_id = l.walkthrough_id
      )
  ) then
    raise exception 'live Storage ledger walkthroughs are missing parents and tombstones';
  end if;
  if exists (
    select 1
    from public.walkthrough_storage_ledger l
    where l.present
      and l.recording_id is not null
      and not exists (
        select 1 from public.audio_recordings a where a.id = l.recording_id
      )
      and not exists (
        select 1 from public.audio_recording_deletion_tombstones t
        where t.recording_id = l.recording_id
      )
  ) then
    raise exception 'live Storage ledger recordings are missing parents and tombstones';
  end if;
  if exists (
    select 1
    from public.walkthrough_deletion_tombstones t
    join public.walkthrough_storage_ledger l
      on l.present
      and (
        l.walkthrough_id = t.walkthrough_id
        or l.object_name = any(t.object_names)
      )
    where t.status = 'completed'
    union all
    select 1
    from public.walkthrough_deletion_tombstones t
    join storage.objects o
      on o.bucket_id = 'walkthrough-assets'
      and o.name = any(t.object_names)
    where t.status = 'completed'
    union all
    select 1
    from public.audio_recording_deletion_tombstones t
    join public.walkthrough_storage_ledger l
      on l.present
      and (
        l.recording_id = t.recording_id
        or l.object_name = any(t.object_names)
      )
    where t.status = 'completed'
    union all
    select 1
    from public.audio_recording_deletion_tombstones t
    join storage.objects o
      on o.bucket_id = 'walkthrough-assets'
      and o.name = any(t.object_names)
    where t.status = 'completed'
  ) then
    raise exception 'completed deletion tombstones retain live Storage bytes';
  end if;
  if exists (
    select 1
    from storage.objects o
    join public.walkthrough_storage_ledger l
      on l.bucket_id = o.bucket_id and l.object_name = o.name and l.present
    cross join lateral private.resolve_walkthrough_storage_identity(
      o.bucket_id, o.name, o.created_at
    ) identity
    where o.bucket_id = 'walkthrough-assets'
      and (
        l.path_owner_id is distinct from identity.resolved_path_owner_id
        or l.owner_id is distinct from identity.resolved_owner_id
        or l.organization_id is distinct from identity.resolved_organization_id
        or l.walkthrough_id is distinct from identity.resolved_walkthrough_id
        or l.recording_id is distinct from identity.resolved_recording_id
        or l.workspace_kind is distinct from identity.resolved_workspace_kind
        or l.workspace_id is distinct from identity.resolved_workspace_id
      )
  ) then
    raise exception 'exact Storage references differ from ledger attribution';
  end if;
  if exists (
    select 1
    from public.walkthrough_storage_ledger l
    where l.present and (
      (
        l.workspace_kind = 'personal'
        and (
          l.path_owner_id is distinct from l.owner_id
          or l.organization_id is not null
          or l.workspace_id is distinct from l.owner_id
        )
      )
      or (
        l.workspace_kind = 'organization'
        and (
          l.workspace_id is distinct from l.organization_id
          or not private.path_owner_can_attribute_organization(
            l.path_owner_id,
            l.owner_id,
            l.organization_id,
            l.first_seen_at
          )
        )
      )
      or (
        l.walkthrough_id is not null
        and split_part(l.object_name, '/', 2) = 'walkthroughs'
        and split_part(l.object_name, '/', 3)
          ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        and l.walkthrough_id is distinct from
          split_part(l.object_name, '/', 3)::uuid
      )
      or exists (
        select 1 from public.walkthroughs w
        where w.id = l.walkthrough_id
          and (
            l.owner_id is distinct from w.owner_id
            or l.organization_id is distinct from w.organization_id
          )
      )
      or (
        not exists (
          select 1 from public.walkthroughs w where w.id = l.walkthrough_id
        )
        and exists (
          select 1 from public.walkthrough_deletion_tombstones t
          where t.walkthrough_id = l.walkthrough_id
            and (
              l.owner_id is distinct from t.owner_id
              or l.organization_id is distinct from t.organization_id
            )
        )
      )
    )
  ) then
    raise exception 'classified Storage attribution poison remains';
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
    select 1 from public.audio_recordings a
    where a.deleted_at is not null and not exists (
      select 1 from public.audio_recording_deletion_tombstones t
      where t.recording_id = a.id
    )
  ) then
    raise exception 'soft-deleted recordings are missing durable tombstones';
  end if;
  if exists (
    select 1
    from public.walkthrough_deletion_tombstones t
    join public.walkthroughs w on w.id = t.walkthrough_id
    where w.deleted_at is null
  ) then
    raise exception 'walkthrough tombstones reference active walkthroughs';
  end if;
  if exists (
    select 1
    from public.audio_recording_deletion_tombstones t
    join public.audio_recordings a on a.id = t.recording_id
    where a.deleted_at is null
  ) then
    raise exception 'recording tombstones reference active recordings';
  end if;
  if exists (
    select 1
    from public.audio_recording_deletion_tombstones t
    join public.audio_ranges r on r.recording_id = t.recording_id
    where r.deleted_at is null
    union all
    select 1
    from public.audio_recording_deletion_tombstones t
    join public.transcripts tr on tr.recording_id = t.recording_id
    where tr.deleted_at is null
    union all
    select 1
    from public.audio_recording_deletion_tombstones t
    join public.transcript_cues c on c.recording_id = t.recording_id
    where c.deleted_at is null
    union all
    select 1
    from public.audio_recording_deletion_tombstones t
    join public.transcript_insights i on i.recording_id = t.recording_id
    where i.deleted_at is null
    union all
    select 1
    from public.audio_recording_deletion_tombstones t
    join public.transcripts tr on tr.recording_id = t.recording_id
    join public.action_items ai on ai.transcript_id = tr.id
    where ai.deleted_at is null
  ) then
    raise exception 'deleted recordings retain active dependent rows';
  end if;
  if exists (
    select 1
    from public.audio_recording_deletion_tombstones t
    join public.audio_upload_reservations r on r.recording_id = t.recording_id
    where r.status not in ('rejected', 'expired')
      or r.reserved_bytes <> 0
      or r.finalization_claim_id is not null
      or r.finalization_lease_expires_at is not null
  ) then
    raise exception 'deleted recordings retain active upload reservations';
  end if;
  if exists (
    select 1
    from public.audio_recording_deletion_tombstones t
    join public.walkthrough_storage_ledger l
      on l.recording_id = t.recording_id
    where not (l.object_name = any(t.object_names))
  ) or exists (
    select 1
    from public.audio_recording_deletion_tombstones t
    join public.audio_recordings a on a.id = t.recording_id
    where a.storage_path is not null
      and not (a.storage_path = any(t.object_names))
  ) then
    raise exception 'deleted recording ledger names are missing from tombstones';
  end if;
  if exists (
    select 1 from private.audio_upload_rollout_metrics m
    where m.metric_name in (
      'direct_audio_storage_write',
      'direct_audio_delete',
      'direct_walkthrough_delete',
      'legacy_finalization'
    )
      and m.last_seen_at > now() - interval '28 hours'
  ) then
    raise exception 'legacy or direct audio writes remain inside the grace window';
  end if;
end;
$$;

-- Contract tightens the shared browser helper only after old clients have aged
-- out. Expand uses audio-specific service helpers so existing RLS semantics do
-- not change early.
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
          (w.organization_id is null and w.owner_id = p_user_id)
          or (w.organization_id is not null and exists (
            select 1
            from public.organization_members m
            where m.organization_id = w.organization_id
              and m.user_id = p_user_id
              and m.status = 'active'
          ))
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

create or replace function private.protect_walkthrough_deletion_fields()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if private.is_trusted_audio_server_request() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'walkthrough deletion requires trusted server scheduling'
      using errcode = '42501';
  end if;
  if new.id is distinct from old.id
     or new.owner_id is distinct from old.owner_id
     or new.organization_id is distinct from old.organization_id
     or new.client_id is distinct from old.client_id
     or new.deleted_at is distinct from old.deleted_at then
    raise exception 'protected walkthrough identity requires trusted server mutation'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.protect_walkthrough_deletion_fields()
  from public, anon, authenticated;
drop trigger if exists protect_walkthrough_deletion_fields
  on public.walkthroughs;
create trigger protect_walkthrough_deletion_fields
  before update or delete on public.walkthroughs
  for each row execute function private.protect_walkthrough_deletion_fields();

create or replace function private.protect_audio_recording_deletion_fields()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_storage_identity_changed boolean;
begin
  if tg_op <> 'DELETE'
     and new.storage_path is not null
     and (tg_op = 'INSERT' or new.storage_path is distinct from old.storage_path)
     and not private.is_valid_audio_recording_storage_path(
       new.storage_path, new.id, new.owner_id, new.walkthrough_id
     ) then
    raise exception 'invalid audio storage identity' using errcode = '42501';
  end if;
  if private.is_trusted_audio_server_request() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'audio recording deletion requires trusted server scheduling'
      using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (
    new.id is distinct from old.id
    or new.owner_id is distinct from old.owner_id
    or new.organization_id is distinct from old.organization_id
    or new.walkthrough_id is distinct from old.walkthrough_id
    or new.client_id is distinct from old.client_id
    or new.deleted_at is distinct from old.deleted_at
  ) then
    raise exception 'protected audio identity requires trusted server mutation'
      using errcode = '42501';
  end if;
  v_storage_identity_changed := case
    when tg_op = 'INSERT' then new.storage_path is not null
    else new.storage_path is distinct from old.storage_path
      or (
        coalesce(new.storage_path, old.storage_path) is not null
        and (
          new.version is distinct from old.version
          or new.duration_ms is distinct from old.duration_ms
          or new.started_at is distinct from old.started_at
          or new.ended_at is distinct from old.ended_at
        )
      )
  end;
  if v_storage_identity_changed then
    raise exception 'audio storage path requires server validation'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.protect_audio_recording_deletion_fields()
  from public, anon, authenticated;
drop trigger if exists protect_audio_recording_deletion_fields
  on public.audio_recordings;
create trigger protect_audio_recording_deletion_fields
  before insert or update or delete on public.audio_recordings
  for each row execute function private.protect_audio_recording_deletion_fields();

-- Delete and identity restrictions belong to contract, after the compatible
-- server/mobile release and grace window, never to expand.
drop policy if exists walkthroughs_owner_all on public.walkthroughs;
drop policy if exists walkthroughs_owner_or_org_all on public.walkthroughs;
drop policy if exists walkthroughs_owner_or_org_select on public.walkthroughs;
drop policy if exists walkthroughs_owner_or_org_insert on public.walkthroughs;
drop policy if exists walkthroughs_owner_or_org_update on public.walkthroughs;
create policy walkthroughs_owner_or_org_select on public.walkthroughs
  for select to authenticated
  using (private.user_can_write_walkthrough((select auth.uid()), id));
create policy walkthroughs_owner_or_org_insert on public.walkthroughs
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (
      organization_id is null
      or exists (
        select 1 from public.organization_members m
        where m.organization_id = walkthroughs.organization_id
          and m.user_id = (select auth.uid())
          and m.status = 'active'
      )
    )
  );
create policy walkthroughs_owner_or_org_update on public.walkthroughs
  for update to authenticated
  using (private.user_can_write_walkthrough((select auth.uid()), id))
  with check (private.user_can_write_walkthrough((select auth.uid()), id));
revoke delete on public.walkthroughs from authenticated;
grant select, insert, update on public.walkthroughs to authenticated;

drop policy if exists audio_recordings_owner_all on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_all
  on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_select
  on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_insert
  on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_update
  on public.audio_recordings;
create policy audio_recordings_owner_or_org_select on public.audio_recordings
  for select to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id));
create policy audio_recordings_owner_or_org_insert on public.audio_recordings
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and private.current_user_can_write_walkthrough(walkthrough_id)
  );
create policy audio_recordings_owner_or_org_update on public.audio_recordings
  for update to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));
revoke delete on public.audio_recordings from authenticated;
grant select, insert, update on public.audio_recordings to authenticated;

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

commit;
