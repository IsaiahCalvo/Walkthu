-- KAL-321 expand phase: authorize audio bytes before upload. This migration is
-- compatibility-preserving. The contract SQL lives outside migrations until
-- the old-client and signed-capability grace has completed.

create table if not exists private.audio_upload_rollout_config (
  singleton boolean primary key default true check (singleton),
  enforce_reservations boolean not null default false,
  contract_enforced_at timestamptz,
  check (
    (not enforce_reservations and contract_enforced_at is null)
    or (enforce_reservations and contract_enforced_at is not null)
  )
);

insert into private.audio_upload_rollout_config(singleton)
values (true)
on conflict (singleton) do nothing;

revoke all on private.audio_upload_rollout_config
  from public, anon, authenticated;

create table if not exists public.audio_upload_reservations (
  recording_id uuid primary key,
  -- These identities deliberately outlive their parent rows. A signed upload
  -- capability cannot be revoked by deleting a user, organization, or parent,
  -- so its quota attribution and cleanup record must not cascade away either.
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  storage_path text not null unique,
  content_type text not null check (
    content_type in (
      'audio/mp4',
      'audio/x-m4a',
      'audio/aac',
      'audio/mpeg',
      'audio/wav',
      'audio/webm'
    )
  ),
  expected_size_bytes bigint not null
    check (expected_size_bytes > 0 and expected_size_bytes <= 104857600),
  -- A signed upload capability is path-bound, not size-bound. Reserve up to
  -- the bucket cap independently from the client-declared expected size.
  reserved_bytes bigint not null
    check (reserved_bytes >= 0 and reserved_bytes <= 104857600),
  plan text not null check (plan in ('free', 'pro', 'enterprise', 'developer')),
  status text not null default 'reserved'
    check (status in ('reserved', 'finalizing', 'finalized', 'rejected', 'expired')),
  -- This horizon outlives Supabase's 24-hour TUS URL lifetime. Capacity stays
  -- reserved through it because a finalized/rejected token can upload late.
  expires_at timestamptz not null,
  finalization_claim_id uuid,
  finalization_lease_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (
      status = 'finalizing'
      and finalization_claim_id is not null
      and finalization_lease_expires_at is not null
    )
    or (
      status <> 'finalizing'
      and finalization_claim_id is null
      and finalization_lease_expires_at is null
    )
  )
);

create index if not exists audio_upload_reservations_scope_cleanup_idx
  on public.audio_upload_reservations(expires_at, recording_id)
  where status in ('reserved', 'finalized', 'rejected', 'expired');

create index if not exists audio_upload_reservations_finalization_lease_idx
  on public.audio_upload_reservations(finalization_lease_expires_at, recording_id)
  where status = 'finalizing';

create index if not exists audio_upload_reservations_owner_capacity_idx
  on public.audio_upload_reservations(owner_id, expires_at)
  where status <> 'expired' and reserved_bytes > 0;

create index if not exists audio_upload_reservations_org_capacity_idx
  on public.audio_upload_reservations(organization_id, expires_at)
  where status <> 'expired'
    and organization_id is not null
    and reserved_bytes > 0;

alter table public.audio_upload_reservations enable row level security;
revoke all on public.audio_upload_reservations from public, anon, authenticated;
grant select, insert, update, delete on public.audio_upload_reservations
  to service_role;

-- Soft-deleted walkthroughs remain as authorization tombstones until every
-- pre-delete upload capability has expired and Storage has been swept.
create table if not exists public.walkthrough_deletion_tombstones (
  walkthrough_id uuid primary key,
  owner_id uuid not null,
  organization_id uuid,
  storage_owner_ids uuid[] not null check (cardinality(storage_owner_ids) > 0),
  purge_after timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending', 'purging')),
  purge_claim_id uuid,
  purge_lease_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (
      status = 'purging'
      and purge_claim_id is not null
      and purge_lease_expires_at is not null
    )
    or (
      status = 'pending'
      and purge_claim_id is null
      and purge_lease_expires_at is null
    )
  )
);

create index if not exists walkthrough_deletion_tombstones_due_idx
  on public.walkthrough_deletion_tombstones(purge_after, walkthrough_id);

alter table public.walkthrough_deletion_tombstones enable row level security;
revoke all on public.walkthrough_deletion_tombstones
  from public, anon, authenticated;
grant select, insert, update, delete on public.walkthrough_deletion_tombstones
  to service_role;

create or replace function private.audio_quota_storage_usage_bytes(
  p_owner_id uuid,
  p_organization_id uuid
)
returns bigint
language sql
stable
security definer
set search_path = pg_catalog, public, storage, pg_temp
as $$
  select coalesce(
    sum(
      case
        when o.metadata ? 'size'
          and (o.metadata->>'size') ~ '^[0-9]+$'
        then (o.metadata->>'size')::bigint
        else 0
      end
    ),
    0
  )::bigint
  from storage.objects o
  where o.bucket_id = 'walkthrough-assets'
    and exists (
      select 1
      from (
        -- The parent row remains through deferred deletion. The tombstone is
        -- also included so quota attribution cannot disappear if a future
        -- purge implementation changes parent-row retention ordering.
        select w.id, w.owner_id, w.organization_id
        from public.walkthroughs w
        union
        select
          t.walkthrough_id,
          t.owner_id,
          t.organization_id
        from public.walkthrough_deletion_tombstones t
      ) as scope
      where (
          (p_organization_id is null
            and scope.organization_id is null
            and scope.owner_id = p_owner_id)
          or (p_organization_id is not null
            and scope.organization_id = p_organization_id)
        )
        and (
          (
            (storage.foldername(o.name))[2] = 'walkthroughs'
            and (storage.foldername(o.name))[3] = scope.id::text
          )
          or (storage.foldername(o.name))[2] = scope.id::text
        )
    );
$$;

revoke all on function private.audio_quota_storage_usage_bytes(uuid, uuid)
  from public, anon, authenticated;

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
set search_path = pg_catalog, public, storage, pg_temp
as $$
declare
  v_existing public.audio_upload_reservations%rowtype;
  v_used_bytes bigint;
  v_other_reserved_bytes bigint;
  v_expires_at timestamptz := now() + interval '26 hours';
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'service role required' using errcode = '42501';
  end if;

  if p_expected_size_bytes <= 0
     or p_expected_size_bytes > 104857600
     or p_reserved_bytes < 0
     or p_reserved_bytes > 104857600
     or p_storage_path = '' then
    raise exception 'invalid audio quota reservation' using errcode = '22023';
  end if;

  -- The walkthrough lock serializes authorization against soft deletion.
  perform pg_advisory_xact_lock(
    hashtextextended('audio-walkthrough:' || p_walkthrough_id::text, 0)
  );
  perform pg_advisory_xact_lock(
    hashtextextended('audio-recording:' || p_recording_id::text, 0)
  );
  perform pg_advisory_xact_lock(
    hashtextextended(
      case
        when p_organization_id is null
          then 'audio-owner:' || p_owner_id::text
        else 'audio-org:' || p_organization_id::text
      end,
      0
    )
  );

  if not exists (
    select 1
    from public.walkthroughs w
    where w.id = p_walkthrough_id
      and w.deleted_at is null
      and (
        (p_organization_id is null
          and w.organization_id is null
          and w.owner_id = p_owner_id)
        or (p_organization_id is not null
          and w.organization_id = p_organization_id
          and exists (
            select 1
            from public.organization_members m
            where m.organization_id = p_organization_id
              and m.user_id = p_owner_id
              and m.status = 'active'
          ))
      )
  ) then
    return query select 'conflict'::text, null::timestamptz;
    return;
  end if;

  select * into v_existing
  from public.audio_upload_reservations r
  where r.recording_id = p_recording_id;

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

  v_used_bytes := private.audio_quota_storage_usage_bytes(
    p_owner_id,
    p_organization_id
  );
  select coalesce(sum(r.reserved_bytes), 0)::bigint
  into v_other_reserved_bytes
  from public.audio_upload_reservations r
  where r.status <> 'expired'
    and r.expires_at > now()
    and r.recording_id <> p_recording_id
    and (
      (p_organization_id is null
        and r.organization_id is null
        and r.owner_id = p_owner_id)
      or (p_organization_id is not null
        and r.organization_id = p_organization_id)
    );

  if p_quota_limit_bytes is not null
     and v_used_bytes + v_other_reserved_bytes + p_reserved_bytes
       > p_quota_limit_bytes then
    return query select 'quota_exceeded'::text, null::timestamptz;
    return;
  end if;

  insert into public.audio_upload_reservations (
    recording_id,
    owner_id,
    organization_id,
    walkthrough_id,
    storage_path,
    content_type,
    expected_size_bytes,
    reserved_bytes,
    plan,
    status,
    expires_at,
    updated_at
  ) values (
    p_recording_id,
    p_owner_id,
    p_organization_id,
    p_walkthrough_id,
    p_storage_path,
    p_content_type,
    p_expected_size_bytes,
    p_reserved_bytes,
    p_plan,
    'reserved',
    v_expires_at,
    now()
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

revoke all on function public.reserve_audio_upload_quota(
  uuid, uuid, uuid, uuid, text, text, bigint, bigint, text, bigint
) from public, anon, authenticated;
grant execute on function public.reserve_audio_upload_quota(
  uuid, uuid, uuid, uuid, text, text, bigint, bigint, text, bigint
) to service_role;

create or replace function public.claim_audio_upload_reservation(
  p_recording_id uuid,
  p_owner_id uuid
)
returns table(
  outcome text,
  out_recording_id uuid,
  out_owner_id uuid,
  out_organization_id uuid,
  out_walkthrough_id uuid,
  out_storage_path text,
  out_content_type text,
  out_expected_size_bytes bigint,
  out_plan text,
  out_expires_at timestamptz,
  out_claim_id uuid
)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_reservation public.audio_upload_reservations%rowtype;
  v_claim_id uuid := gen_random_uuid();
  v_enforce boolean;
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'service role required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('audio-recording:' || p_recording_id::text, 0)
  );
  select * into v_reservation
  from public.audio_upload_reservations r
  where r.recording_id = p_recording_id
  for update;

  if not found then
    select c.enforce_reservations into v_enforce
    from private.audio_upload_rollout_config c
    where c.singleton;
    return query select
      case when coalesce(v_enforce, false)
        then 'missing'::text
        else 'legacy_allowed'::text
      end,
      null::uuid, null::uuid, null::uuid, null::uuid, null::text,
      null::text, null::bigint, null::text, null::timestamptz, null::uuid;
    return;
  end if;

  if v_reservation.owner_id <> p_owner_id then
    return query select 'missing'::text,
      null::uuid, null::uuid, null::uuid, null::uuid, null::text,
      null::text, null::bigint, null::text, null::timestamptz, null::uuid;
    return;
  end if;

  if v_reservation.status = 'finalizing'
     and v_reservation.finalization_lease_expires_at > now() then
    return query select 'busy'::text,
      null::uuid, null::uuid, null::uuid, null::uuid, null::text,
      null::text, null::bigint, null::text, null::timestamptz, null::uuid;
    return;
  end if;

  if v_reservation.status <> 'reserved'
     or v_reservation.expires_at <= now() then
    return query select 'missing'::text,
      null::uuid, null::uuid, null::uuid, null::uuid, null::text,
      null::text, null::bigint, null::text, null::timestamptz, null::uuid;
    return;
  end if;

  update public.audio_upload_reservations r
  set status = 'finalizing',
      finalization_claim_id = v_claim_id,
      finalization_lease_expires_at = now() + interval '5 minutes',
      updated_at = now()
  where r.recording_id = p_recording_id
  returning * into v_reservation;

  return query select
    'claimed'::text,
    v_reservation.recording_id,
    v_reservation.owner_id,
    v_reservation.organization_id,
    v_reservation.walkthrough_id,
    v_reservation.storage_path,
    v_reservation.content_type,
    v_reservation.expected_size_bytes,
    v_reservation.plan,
    v_reservation.expires_at,
    v_claim_id;
end;
$$;

revoke all on function public.claim_audio_upload_reservation(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.claim_audio_upload_reservation(uuid, uuid)
  to service_role;

create or replace function public.release_audio_upload_reservation_claim(
  p_recording_id uuid,
  p_owner_id uuid,
  p_claim_id uuid,
  p_status text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_rows integer;
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_status not in ('reserved', 'finalized', 'rejected') then
    raise exception 'invalid reservation release status' using errcode = '22023';
  end if;

  update public.audio_upload_reservations r
  set status = case
        when p_status = 'reserved' and r.expires_at <= now() then 'expired'
        else p_status
      end,
      reserved_bytes = case
        when p_status = 'reserved' and r.expires_at <= now() then 0
        else r.reserved_bytes
      end,
      finalization_claim_id = null,
      finalization_lease_expires_at = null,
      updated_at = now()
  where r.recording_id = p_recording_id
    and r.owner_id = p_owner_id
    and r.status = 'finalizing'
    and r.finalization_claim_id = p_claim_id;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

revoke all on function public.release_audio_upload_reservation_claim(
  uuid, uuid, uuid, text
) from public, anon, authenticated;
grant execute on function public.release_audio_upload_reservation_claim(
  uuid, uuid, uuid, text
) to service_role;

create or replace function public.expire_audio_upload_reservations(
  p_limit integer default 25
)
returns table(
  recording_id uuid,
  owner_id uuid,
  walkthrough_id uuid,
  storage_path text,
  content_type text
)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'service role required' using errcode = '42501';
  end if;

  return query
  with candidates as (
    select r.recording_id
    from public.audio_upload_reservations r
    where r.status = 'expired'
      or (r.status in ('reserved', 'finalized', 'rejected')
        and r.expires_at <= now())
      or (r.status = 'finalizing'
        and r.finalization_lease_expires_at <= now())
    order by least(
      r.expires_at,
      coalesce(r.finalization_lease_expires_at, r.expires_at)
    ), r.recording_id
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  ), updated as (
    update public.audio_upload_reservations r
    set status = case
          when r.status = 'finalizing' and r.expires_at > now()
            then 'reserved'
          else 'expired'
        end,
        reserved_bytes = case
          when r.status = 'finalizing' and r.expires_at > now()
            then r.reserved_bytes
          else 0
        end,
        finalization_claim_id = null,
        finalization_lease_expires_at = null,
        updated_at = now()
    from candidates c
    where r.recording_id = c.recording_id
    returning r.*
  )
  select
    u.recording_id,
    u.owner_id,
    u.walkthrough_id,
    u.storage_path,
    u.content_type
  from updated u
  where u.status = 'expired';
end;
$$;

revoke all on function public.expire_audio_upload_reservations(integer)
  from public, anon, authenticated;
grant execute on function public.expire_audio_upload_reservations(integer)
  to service_role;

create or replace function public.expire_audio_upload_reservation(
  p_recording_id uuid
)
returns table(
  recording_id uuid,
  owner_id uuid,
  walkthrough_id uuid,
  storage_path text,
  content_type text
)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_reservation public.audio_upload_reservations%rowtype;
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'service role required' using errcode = '42501';
  end if;

  select * into v_reservation
  from public.audio_upload_reservations r
  where r.recording_id = p_recording_id
  for update;
  if not found then return; end if;

  if v_reservation.status = 'finalizing'
     and v_reservation.finalization_lease_expires_at <= now()
     and v_reservation.expires_at > now() then
    update public.audio_upload_reservations r
    set status = 'reserved',
        finalization_claim_id = null,
        finalization_lease_expires_at = null,
        updated_at = now()
    where r.recording_id = p_recording_id;
    return;
  end if;

  if v_reservation.status = 'expired'
     or (v_reservation.status in ('reserved', 'finalized', 'rejected')
       and v_reservation.expires_at <= now())
     or (v_reservation.status = 'finalizing'
       and v_reservation.finalization_lease_expires_at <= now()
       and v_reservation.expires_at <= now()) then
    update public.audio_upload_reservations r
    set status = 'expired',
        reserved_bytes = 0,
        finalization_claim_id = null,
        finalization_lease_expires_at = null,
        updated_at = now()
    where r.recording_id = p_recording_id
    returning * into v_reservation;
    return query select
      v_reservation.recording_id,
      v_reservation.owner_id,
      v_reservation.walkthrough_id,
      v_reservation.storage_path,
      v_reservation.content_type;
  end if;
end;
$$;

revoke all on function public.expire_audio_upload_reservation(uuid)
  from public, anon, authenticated;
grant execute on function public.expire_audio_upload_reservation(uuid)
  to service_role;

create or replace function public.schedule_walkthrough_deletions(
  p_walkthrough_ids uuid[],
  p_owner_id uuid
)
returns table(scheduled_walkthrough_id uuid)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_walkthrough public.walkthroughs%rowtype;
  v_storage_owner_ids uuid[];
  v_requested_ids uuid[];
  v_authorized_ids uuid[];
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'service role required' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct requested_id order by requested_id), array[]::uuid[])
  into v_requested_ids
  from unnest(coalesce(p_walkthrough_ids, array[]::uuid[])) requested(requested_id);

  if cardinality(v_requested_ids) = 0 then return; end if;

  select coalesce(array_agg(authorized.id order by authorized.id), array[]::uuid[])
  into v_authorized_ids
  from (
    select w.id
    from public.walkthroughs w
    where w.id = any(v_requested_ids)
      and w.owner_id = p_owner_id
      and w.deleted_at is null
    order by w.id
    for update
  ) authorized;

  -- Never turn a mixed authorized/unauthorized request into a partial delete.
  if cardinality(v_authorized_ids) <> cardinality(v_requested_ids) then
    raise exception 'walkthrough deletion authorization failed'
      using errcode = '42501';
  end if;

  for v_walkthrough in
    select w.*
    from public.walkthroughs w
    where w.id = any(v_authorized_ids)
      and w.owner_id = p_owner_id
      and w.deleted_at is null
    order by w.id
    for update
  loop
    perform pg_advisory_xact_lock(
      hashtextextended('audio-walkthrough:' || v_walkthrough.id::text, 0)
    );

    select array_agg(owners.owner_id order by owners.owner_id)
    into v_storage_owner_ids
    from (
      select v_walkthrough.owner_id
      union
      select a.owner_id
      from public.audio_recordings a
      where a.walkthrough_id = v_walkthrough.id
      union
      select r.owner_id
      from public.audio_upload_reservations r
      where r.walkthrough_id = v_walkthrough.id
      union
      select m.user_id
      from public.organization_members m
      where v_walkthrough.organization_id is not null
        and m.organization_id = v_walkthrough.organization_id
    ) owners(owner_id);

    insert into public.walkthrough_deletion_tombstones (
      walkthrough_id,
      owner_id,
      organization_id,
      storage_owner_ids,
      purge_after,
      status,
      updated_at
    ) values (
      v_walkthrough.id,
      v_walkthrough.owner_id,
      v_walkthrough.organization_id,
      v_storage_owner_ids,
      now() + interval '26 hours',
      'pending',
      now()
    )
    on conflict (walkthrough_id) do update
    set storage_owner_ids = excluded.storage_owner_ids,
        purge_after = greatest(
          public.walkthrough_deletion_tombstones.purge_after,
          excluded.purge_after
        ),
        status = 'pending',
        purge_claim_id = null,
        purge_lease_expires_at = null,
        updated_at = now();

    update public.audio_upload_reservations r
    set status = 'rejected',
        finalization_claim_id = null,
        finalization_lease_expires_at = null,
        updated_at = now()
    where r.walkthrough_id = v_walkthrough.id
      and r.status <> 'finalizing';

    update public.walkthroughs w
    set deleted_at = now(), updated_at = now()
    where w.id = v_walkthrough.id;

    return query select v_walkthrough.id;
  end loop;
end;
$$;

revoke all on function public.schedule_walkthrough_deletions(uuid[], uuid)
  from public, anon, authenticated;
grant execute on function public.schedule_walkthrough_deletions(uuid[], uuid)
  to service_role;

create or replace function public.claim_walkthrough_deletion_purges(
  p_limit integer default 10
)
returns table(
  walkthrough_id uuid,
  owner_id uuid,
  storage_owner_ids uuid[],
  purge_claim_id uuid
)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'service role required' using errcode = '42501';
  end if;

  return query
  with due as (
    select t.walkthrough_id
    from public.walkthrough_deletion_tombstones t
    cross join private.audio_upload_rollout_config c
    where c.singleton
      and c.enforce_reservations
      and c.contract_enforced_at <= now() - interval '26 hours'
      and t.purge_after <= now()
      and not exists (
        select 1
        from public.audio_upload_reservations r
        where r.walkthrough_id = t.walkthrough_id
          and (
            r.expires_at > now()
            or (
              r.status = 'finalizing'
              and r.finalization_lease_expires_at > now()
            )
          )
      )
      and (
        t.status = 'pending'
        or (t.status = 'purging' and t.purge_lease_expires_at <= now())
      )
    order by t.purge_after, t.walkthrough_id
    for update of t skip locked
    limit greatest(1, least(coalesce(p_limit, 10), 25))
  )
  update public.walkthrough_deletion_tombstones t
  set status = 'purging',
      purge_claim_id = gen_random_uuid(),
      purge_lease_expires_at = now() + interval '15 minutes',
      updated_at = now()
  from due d
  where t.walkthrough_id = d.walkthrough_id
  returning
    t.walkthrough_id,
    t.owner_id,
    t.storage_owner_ids,
    t.purge_claim_id;
end;
$$;

revoke all on function public.claim_walkthrough_deletion_purges(integer)
  from public, anon, authenticated;
grant execute on function public.claim_walkthrough_deletion_purges(integer)
  to service_role;

create or replace function public.release_walkthrough_deletion_purge(
  p_walkthrough_id uuid,
  p_purge_claim_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_rows integer;
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'service role required' using errcode = '42501';
  end if;
  update public.walkthrough_deletion_tombstones t
  set status = 'pending',
      purge_claim_id = null,
      purge_lease_expires_at = null,
      updated_at = now()
  where t.walkthrough_id = p_walkthrough_id
    and t.status = 'purging'
    and t.purge_claim_id = p_purge_claim_id;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

revoke all on function public.release_walkthrough_deletion_purge(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.release_walkthrough_deletion_purge(uuid, uuid)
  to service_role;

create or replace function public.complete_walkthrough_deletion_purge(
  p_walkthrough_id uuid,
  p_purge_claim_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_rows integer;
begin
  if coalesce((select auth.jwt() ->> 'role'), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'service role required' using errcode = '42501';
  end if;

  perform 1
  from public.walkthrough_deletion_tombstones t
  where t.walkthrough_id = p_walkthrough_id
    and t.status = 'purging'
    and t.purge_claim_id = p_purge_claim_id
    and t.purge_lease_expires_at > now()
  for update;
  if not found then return false; end if;

  delete from public.audio_upload_reservations r
  where r.walkthrough_id = p_walkthrough_id
    and r.expires_at <= now()
    and not (
      r.status = 'finalizing'
      and r.finalization_lease_expires_at > now()
    );
  delete from public.walkthroughs w
  where w.id = p_walkthrough_id
    and w.deleted_at is not null;
  delete from public.walkthrough_deletion_tombstones t
  where t.walkthrough_id = p_walkthrough_id
    and t.purge_claim_id = p_purge_claim_id;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

revoke all on function public.complete_walkthrough_deletion_purge(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.complete_walkthrough_deletion_purge(uuid, uuid)
  to service_role;
