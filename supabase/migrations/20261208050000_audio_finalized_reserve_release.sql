-- Walkthu #922: a finished audio upload kept holding its 100 MiB quota
-- reserve for 28 hours. reserve_audio_upload_quota summed every reservation
-- that was not expired, finalized ones included, so about 20 finished takes
-- in a day held 2 GiB and a Free account got quota_exceeded with almost
-- nothing stored. A finished take's bytes are already in
-- walkthrough_storage_workspace_usage (the storage ledger counts the object),
-- so it was also counted twice.
--
-- Now finalized reservations no longer hold bytes and no longer count toward
-- the 32 outstanding uploads an account may have at once. Every other status
-- counts as before.
--
-- Live Walkthru runs on Survey's database in schema walkthru: the companion
-- Survey migration 20261208020000_walkthru_finished_audio_frees_its_reserve.sql
-- (Survey PR 2317) makes the same two changes there. This file keeps the
-- repo's own schema in step.

create or replace function public.reserve_audio_upload_quota(
  p_recording_id uuid,
  p_owner_id uuid,
  p_organization_id uuid,
  p_walkthrough_id uuid,
  p_storage_path text,
  p_content_type text,
  p_expected_size_bytes bigint,
  p_reserved_bytes bigint,
  p_plan text,
  p_quota_limit_bytes bigint
)
returns table(outcome text, expires_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_existing public.audio_upload_reservations%rowtype;
  v_walkthrough public.walkthroughs%rowtype;
  v_used_bytes bigint := 0;
  v_other_reserved_bytes bigint := 0;
  v_actor_outstanding integer := 0;
  v_workspace_kind text;
  v_workspace_id uuid;
  v_extension text;
  v_expected_path text;
  v_expires_at timestamptz := now() + interval '28 hours';
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  v_extension := case p_content_type
    when 'audio/aac' then 'aac'
    when 'audio/mpeg' then 'mp3'
    when 'audio/wav' then 'wav'
    when 'audio/webm' then 'webm'
    when 'audio/mp4' then 'm4a'
    when 'audio/x-m4a' then 'm4a'
    else null
  end;
  v_expected_path := p_owner_id::text || '/walkthroughs/'
    || p_walkthrough_id::text || '/recording-uploads/'
    || p_recording_id::text || '.' || coalesce(v_extension, '');
  if p_expected_size_bytes <= 0
     or p_expected_size_bytes > 104857600
     or p_reserved_bytes < 0
     or p_reserved_bytes > 104857600
     or p_plan not in ('free', 'pro', 'enterprise', 'developer')
     or v_extension is null
     or p_storage_path <> v_expected_path then
    raise exception 'invalid audio quota reservation' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('audio-walkthrough:' || p_walkthrough_id::text, 0)
  );
  perform pg_advisory_xact_lock(
    hashtextextended('audio-recording:' || p_recording_id::text, 0)
  );
  select * into v_walkthrough
  from public.walkthroughs w
  where w.id = p_walkthrough_id
  for update;
  if not found or v_walkthrough.deleted_at is not null
     or v_walkthrough.organization_id is distinct from p_organization_id
     or not private.audio_actor_can_write_walkthrough(
       p_owner_id, p_walkthrough_id
     ) then
    return query select 'conflict'::text, null::timestamptz;
    return;
  end if;

  if p_organization_id is null then
    v_workspace_kind := 'personal';
    v_workspace_id := v_walkthrough.owner_id;
    perform pg_advisory_xact_lock(
      hashtextextended('audio-owner:' || v_workspace_id::text, 0)
    );
  else
    v_workspace_kind := 'organization';
    v_workspace_id := p_organization_id;
    perform pg_advisory_xact_lock(
      hashtextextended('audio-org:' || p_organization_id::text, 0)
    );
  end if;

  select * into v_existing
  from public.audio_upload_reservations r
  where r.recording_id = p_recording_id
  for update;
  if found and (
    v_existing.owner_id <> p_owner_id
    or v_existing.organization_id is distinct from p_organization_id
    or v_existing.walkthrough_id <> p_walkthrough_id
    or v_existing.storage_path <> p_storage_path
    or v_existing.content_type <> p_content_type
    or v_existing.expected_size_bytes <> p_expected_size_bytes
  ) then
    return query select 'conflict'::text, null::timestamptz;
    return;
  end if;
  if found and v_existing.status in ('expired', 'finalizing') then
    return query select 'cleanup_pending'::text, null::timestamptz;
    return;
  end if;
  if exists (
    select 1 from public.audio_recording_deletion_tombstones t
    where t.recording_id = p_recording_id
  ) then
    return query select 'conflict'::text, null::timestamptz;
    return;
  end if;

  select count(*)::integer into v_actor_outstanding
  from public.audio_upload_reservations r
  where r.owner_id = p_owner_id
    and r.recording_id <> p_recording_id
    and r.expires_at > now()
    and r.status not in ('expired', 'finalized');
  if v_actor_outstanding >= 32 then
    perform private.record_audio_rollout_metric('reservation_rate_limit');
    return query select 'rate_limited'::text, null::timestamptz;
    return;
  end if;

  select coalesce(u.used_bytes, 0) into v_used_bytes
  from public.walkthrough_storage_workspace_usage u
  where u.workspace_kind = v_workspace_kind
    and u.workspace_id = v_workspace_id;
  if not found then v_used_bytes := 0; end if;

  select coalesce(sum(r.reserved_bytes), 0)::bigint
  into v_other_reserved_bytes
  from public.audio_upload_reservations r
  where r.status not in ('expired', 'finalized')
    and r.expires_at > now()
    and r.recording_id <> p_recording_id
    and (
      (v_workspace_kind = 'personal'
        and r.organization_id is null
        and r.walkthrough_id in (
          select w.id from public.walkthroughs w
          where w.organization_id is null and w.owner_id = v_workspace_id
          union
          select t.walkthrough_id
          from public.walkthrough_deletion_tombstones t
          where t.organization_id is null and t.owner_id = v_workspace_id
        ))
      or (v_workspace_kind = 'organization'
        and r.organization_id = v_workspace_id)
    );
  if p_quota_limit_bytes is not null
     and v_used_bytes + v_other_reserved_bytes + p_reserved_bytes
       > p_quota_limit_bytes then
    perform private.record_audio_rollout_metric('quota_denial');
    return query select 'quota_exceeded'::text, null::timestamptz;
    return;
  end if;

  insert into public.audio_upload_reservations(
    recording_id, owner_id, organization_id, walkthrough_id, storage_path,
    content_type, expected_size_bytes, reserved_bytes, plan, status,
    expires_at, updated_at
  ) values (
    p_recording_id, p_owner_id, p_organization_id, p_walkthrough_id,
    p_storage_path, p_content_type, p_expected_size_bytes, p_reserved_bytes,
    p_plan, 'reserved', v_expires_at, now()
  )
  on conflict (recording_id) do update
  set reserved_bytes = greatest(
        public.audio_upload_reservations.reserved_bytes,
        excluded.reserved_bytes
      ),
      plan = excluded.plan,
      status = 'reserved',
      expires_at = greatest(
        public.audio_upload_reservations.expires_at,
        excluded.expires_at
      ),
      finalization_claim_id = null,
      finalization_lease_expires_at = null,
      updated_at = now();
  select r.expires_at into v_expires_at
  from public.audio_upload_reservations r
  where r.recording_id = p_recording_id;
  return query select 'reserved'::text, v_expires_at;
end;
$$;
