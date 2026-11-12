begin;

-- KAL-387: a recording delete is now one of two choices, and either one can
-- be undone for 30 days.
--   audio_only         hides the recording and its audio ranges. Transcripts,
--                      cues, summaries and action items stay.
--   audio_and_derived  also hides everything made from the audio (the old
--                      behaviour).
-- Notes, photos, videos and nodes are never touched by either choice.
--
-- Restore puts back exactly the rows the delete hid. Every row hidden by one
-- delete gets the same deleted_at value, recorded on the tombstone as
-- scheduled_at, so rows that were already hidden before stay hidden.

alter table public.audio_recording_deletion_tombstones
  add column if not exists deletion_mode text not null
    default 'audio_and_derived'
    check (deletion_mode in ('audio_only', 'audio_and_derived')),
  add column if not exists scheduled_at timestamptz,
  add column if not exists scheduled_by uuid;

create or replace function public.schedule_audio_recording_deletion(
  p_recording_id uuid,
  p_actor_id uuid,
  p_mode text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_recording public.audio_recordings%rowtype;
  v_walkthrough_id uuid;
  v_names text[];
  v_name text;
  v_purge_after timestamptz;
  v_now timestamptz := now();
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_mode is null or p_mode not in ('audio_only', 'audio_and_derived') then
    raise exception 'invalid recording deletion mode' using errcode = '22023';
  end if;
  select a.walkthrough_id into v_walkthrough_id
  from public.audio_recordings a
  where a.id = p_recording_id;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(
    hashtextextended('audio-walkthrough:' || v_walkthrough_id::text, 0)
  );
  perform pg_advisory_xact_lock(
    hashtextextended('audio-recording:' || p_recording_id::text, 0)
  );
  select * into v_recording
  from public.audio_recordings a
  where a.id = p_recording_id
  for update;
  if not found or v_recording.walkthrough_id <> v_walkthrough_id then
    return false;
  end if;
  if not private.audio_actor_can_write_walkthrough(
    p_actor_id, v_recording.walkthrough_id
  ) then
    raise exception 'audio recording deletion authorization failed'
      using errcode = '42501';
  end if;
  -- A second delete of a hidden recording is a no-op, so the undo window and
  -- the restore set from the first delete stay intact.
  if v_recording.deleted_at is not null then
    return true;
  end if;

  v_names := private.audio_recording_cleanup_names(
    v_recording.id, v_recording.owner_id, v_recording.walkthrough_id,
    v_recording.storage_path
  );
  foreach v_name in array v_names loop
    perform pg_advisory_xact_lock(
      hashtextextended('audio-object:' || v_name, 0)
    );
  end loop;
  select greatest(
    v_now + interval '30 days',
    coalesce(max(r.expires_at), v_now + interval '30 days')
  ) into v_purge_after
  from public.audio_upload_reservations r
  where r.recording_id = v_recording.id;

  insert into public.audio_recording_deletion_tombstones(
    recording_id, owner_id, organization_id, walkthrough_id, object_names,
    purge_after, status, deletion_mode, scheduled_at, scheduled_by,
    created_at, updated_at
  ) values (
    v_recording.id, v_recording.owner_id, v_recording.organization_id,
    v_recording.walkthrough_id, v_names, v_purge_after, 'pending', p_mode,
    v_now, p_actor_id, v_now, v_now
  )
  on conflict (recording_id) do update
  set object_names = (
        select array_agg(distinct name order by name)
        from unnest(
          public.audio_recording_deletion_tombstones.object_names
          || excluded.object_names
        ) name
      ),
      purge_after = greatest(
        public.audio_recording_deletion_tombstones.purge_after,
        excluded.purge_after
      ),
      status = case
        when public.audio_recording_deletion_tombstones.status = 'completed'
          then 'completed' else 'pending' end,
      deletion_mode = excluded.deletion_mode,
      scheduled_at = excluded.scheduled_at,
      scheduled_by = excluded.scheduled_by,
      purge_claim_id = null,
      purge_lease_expires_at = null,
      updated_at = v_now;

  update public.audio_upload_reservations r
  set status = 'rejected', reserved_bytes = 0, finalization_claim_id = null,
      finalization_lease_expires_at = null, updated_at = v_now
  where r.recording_id = v_recording.id and r.status <> 'expired';

  update public.audio_ranges
  set deleted_at = v_now, updated_at = v_now
  where recording_id = v_recording.id and deleted_at is null;

  if p_mode = 'audio_and_derived' then
    update public.transcript_cues
    set deleted_at = v_now, updated_at = v_now
    where recording_id = v_recording.id and deleted_at is null;
    update public.transcript_insights
    set deleted_at = v_now, updated_at = v_now
    where deleted_at is null
      and (
        recording_id = v_recording.id
        or transcript_id in (
          select t.id from public.transcripts t
          where t.recording_id = v_recording.id
        )
      );
    update public.action_items
    set deleted_at = v_now, updated_at = v_now
    where deleted_at is null
      and transcript_id in (
        select t.id from public.transcripts t
        where t.recording_id = v_recording.id
      );
    update public.transcripts
    set deleted_at = v_now, updated_at = v_now
    where recording_id = v_recording.id and deleted_at is null;
  end if;

  update public.audio_recordings
  set deleted_at = v_now, updated_at = v_now
  where id = v_recording.id;
  return true;
end;
$$;

revoke all on function public.schedule_audio_recording_deletion(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.schedule_audio_recording_deletion(uuid, uuid, text)
  to service_role;

-- The old two-argument call keeps its old meaning until every client sends a
-- mode.
create or replace function public.schedule_audio_recording_deletion(
  p_recording_id uuid,
  p_actor_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
  select public.schedule_audio_recording_deletion(
    p_recording_id, p_actor_id, 'audio_and_derived'
  );
$$;

revoke all on function public.schedule_audio_recording_deletion(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.schedule_audio_recording_deletion(uuid, uuid)
  to service_role;

create or replace function public.schedule_audio_recording_deletion_for_walkthrough(
  p_recording_id uuid,
  p_actor_id uuid,
  p_walkthrough_id uuid,
  p_mode text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_matches boolean;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(
    hashtextextended('audio-walkthrough:' || p_walkthrough_id::text, 0)
  );
  perform pg_advisory_xact_lock(
    hashtextextended('audio-recording:' || p_recording_id::text, 0)
  );
  select true into v_matches
  from public.audio_recordings a
  where a.id = p_recording_id
    and a.walkthrough_id = p_walkthrough_id
  for update;
  if not coalesce(v_matches, false) then return false; end if;
  return public.schedule_audio_recording_deletion(
    p_recording_id, p_actor_id, p_mode
  );
end;
$$;

revoke all on function public.schedule_audio_recording_deletion_for_walkthrough(
  uuid, uuid, uuid, text
) from public, anon, authenticated;
grant execute on function public.schedule_audio_recording_deletion_for_walkthrough(
  uuid, uuid, uuid, text
) to service_role;

create or replace function public.schedule_audio_recording_deletion_for_walkthrough(
  p_recording_id uuid,
  p_actor_id uuid,
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
  select public.schedule_audio_recording_deletion_for_walkthrough(
    p_recording_id, p_actor_id, p_walkthrough_id, 'audio_and_derived'
  );
$$;

revoke all on function public.schedule_audio_recording_deletion_for_walkthrough(
  uuid, uuid, uuid
) from public, anon, authenticated;
grant execute on function public.schedule_audio_recording_deletion_for_walkthrough(
  uuid, uuid, uuid
) to service_role;

-- Undo a recording delete while its tombstone is still pending and inside the
-- 30-day window. Returns false when there is nothing left to restore.
create or replace function public.restore_audio_recording_deletion(
  p_recording_id uuid,
  p_actor_id uuid,
  p_walkthrough_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_recording public.audio_recordings%rowtype;
  v_tombstone public.audio_recording_deletion_tombstones%rowtype;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(
    hashtextextended('audio-walkthrough:' || p_walkthrough_id::text, 0)
  );
  perform pg_advisory_xact_lock(
    hashtextextended('audio-recording:' || p_recording_id::text, 0)
  );
  select * into v_recording
  from public.audio_recordings a
  where a.id = p_recording_id and a.walkthrough_id = p_walkthrough_id
  for update;
  if not found then return false; end if;
  if not private.audio_actor_can_write_walkthrough(
    p_actor_id, v_recording.walkthrough_id
  ) then
    raise exception 'audio recording restore authorization failed'
      using errcode = '42501';
  end if;
  -- The parent walkthrough has its own delete and undo; restoring a recording
  -- inside a deleted walkthrough would leave it orphaned.
  if exists (
    select 1 from public.walkthroughs w
    where w.id = v_recording.walkthrough_id and w.deleted_at is not null
  ) then
    return false;
  end if;
  select * into v_tombstone
  from public.audio_recording_deletion_tombstones t
  where t.recording_id = p_recording_id
  for update;
  if not found
     or v_tombstone.status <> 'pending'
     or v_tombstone.purge_after <= now()
     or v_tombstone.scheduled_at is null
     or v_recording.deleted_at is null then
    return false;
  end if;

  update public.audio_ranges
  set deleted_at = null, updated_at = now()
  where recording_id = p_recording_id
    and deleted_at = v_tombstone.scheduled_at;
  update public.transcript_cues
  set deleted_at = null, updated_at = now()
  where recording_id = p_recording_id
    and deleted_at = v_tombstone.scheduled_at;
  update public.transcript_insights
  set deleted_at = null, updated_at = now()
  where deleted_at = v_tombstone.scheduled_at
    and (
      recording_id = p_recording_id
      or transcript_id in (
        select t.id from public.transcripts t
        where t.recording_id = p_recording_id
      )
    );
  update public.action_items
  set deleted_at = null, updated_at = now()
  where deleted_at = v_tombstone.scheduled_at
    and transcript_id in (
      select t.id from public.transcripts t
      where t.recording_id = p_recording_id
    );
  update public.transcripts
  set deleted_at = null, updated_at = now()
  where recording_id = p_recording_id
    and deleted_at = v_tombstone.scheduled_at;
  update public.audio_recordings
  set deleted_at = null, updated_at = now()
  where id = p_recording_id;
  delete from public.audio_recording_deletion_tombstones t
  where t.recording_id = p_recording_id;
  return true;
end;
$$;

revoke all on function public.restore_audio_recording_deletion(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.restore_audio_recording_deletion(uuid, uuid, uuid)
  to service_role;

-- After an audio-only delete the purge removes the audio bytes but keeps the
-- recording row: transcript cues, summaries and cleanup records are tied to it
-- with on-delete-cascade keys, so deleting the row would take the kept
-- content with it.
create or replace function public.complete_audio_recording_deletion_purge(
  p_recording_id uuid,
  p_purge_claim_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, storage, private, pg_temp
as $$
declare
  v_tombstone public.audio_recording_deletion_tombstones%rowtype;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  select * into v_tombstone
  from public.audio_recording_deletion_tombstones t
  where t.recording_id = p_recording_id
    and t.status = 'purging'
    and t.purge_claim_id = p_purge_claim_id
    and t.purge_lease_expires_at > now()
  for update;
  if not found then return false; end if;
  if exists (
    select 1 from public.walkthrough_storage_ledger l
    where l.present and (
      l.recording_id = p_recording_id
      or l.object_name = any(v_tombstone.object_names)
    )
  ) or exists (
    select 1 from storage.objects o
    where o.bucket_id = 'walkthrough-assets'
      and o.name = any(v_tombstone.object_names)
  ) then
    return false;
  end if;
  delete from public.audio_upload_reservations r
  where r.recording_id = p_recording_id and r.expires_at <= now();
  if v_tombstone.deletion_mode = 'audio_and_derived' then
    delete from public.audio_recordings a
    where a.id = p_recording_id and a.deleted_at is not null;
    if exists (
      select 1 from public.audio_recordings a where a.id = p_recording_id
    ) then
      return false;
    end if;
  elsif not exists (
    select 1 from public.audio_recordings a
    where a.id = p_recording_id and a.deleted_at is not null
  ) then
    -- A live row means a restore raced this purge; never finish over it.
    if exists (
      select 1 from public.audio_recordings a where a.id = p_recording_id
    ) then
      return false;
    end if;
  end if;
  update public.audio_recording_deletion_tombstones t
  set status = 'completed', purge_claim_id = null,
      purge_lease_expires_at = null, completed_at = now(), updated_at = now()
  where t.recording_id = p_recording_id;
  return true;
end;
$$;

revoke all on function public.complete_audio_recording_deletion_purge(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.complete_audio_recording_deletion_purge(uuid, uuid)
  to service_role;

-- What the walkthrough's "Recently deleted" list and the "Source audio
-- deleted" marker read. Readers of the walkthrough may call it; it reports
-- only recordings of that walkthrough.
create or replace function public.list_walkthrough_deleted_recordings(
  p_walkthrough_id uuid
)
returns table(
  recording_id uuid,
  started_at timestamptz,
  duration_ms integer,
  deleted_at timestamptz,
  deletion_mode text,
  restorable_until timestamptz,
  restorable boolean
)
language sql
stable
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
  select a.id, a.started_at, a.duration_ms, a.deleted_at, t.deletion_mode,
    t.purge_after,
    t.status = 'pending' and t.purge_after > now()
  from public.audio_recordings a
  join public.audio_recording_deletion_tombstones t on t.recording_id = a.id
  where a.walkthrough_id = p_walkthrough_id
    and a.deleted_at is not null
    and (
      private.is_trusted_audio_server_request()
      or private.current_user_can_read_walkthrough(p_walkthrough_id)
      or private.current_user_can_write_walkthrough(p_walkthrough_id)
    )
  order by a.deleted_at desc;
$$;

revoke all on function public.list_walkthrough_deleted_recordings(uuid)
  from public, anon;
grant execute on function public.list_walkthrough_deleted_recordings(uuid)
  to authenticated, service_role;

commit;
