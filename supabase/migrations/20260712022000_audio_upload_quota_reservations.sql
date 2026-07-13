-- KAL-321 expand phase. This migration adds exact-path storage accounting,
-- reservation-backed upload authorization, and durable deletion identities.
-- The restrictive Storage contract remains outside supabase/migrations until
-- the compatibility gates in docs/operational-guardrails.md are satisfied.

-- Linked migration execution does not provide the transaction required by the
-- attribution snapshot's LOCK TABLE, so keep the complete expand atomic.
begin;

create table if not exists private.audio_upload_rollout_config (
  singleton boolean primary key default true check (singleton),
  enforce_reservations boolean not null default false,
  ledger_backfilled_at timestamptz,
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

create table if not exists private.audio_upload_rollout_metrics (
  metric_name text primary key check (
    metric_name in (
      'direct_audio_storage_write',
      'direct_audio_delete',
      'direct_walkthrough_delete',
      'legacy_finalization',
      'quota_denial',
      'reservation_rate_limit'
    )
  ),
  event_count bigint not null default 0 check (event_count >= 0),
  last_seen_at timestamptz,
  updated_at timestamptz not null default now()
);

revoke all on private.audio_upload_rollout_metrics
  from public, anon, authenticated;

create table if not exists public.audio_upload_reservations (
  recording_id uuid primary key,
  -- Deliberately no foreign keys: signed upload capability attribution must
  -- survive user, membership, recording, and walkthrough deletion.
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
  -- Signed TUS capabilities are path-bound rather than size-bound. A new
  -- capability therefore reserves the full bucket object cap.
  reserved_bytes bigint not null
    check (reserved_bytes >= 0 and reserved_bytes <= 104857600),
  plan text not null check (plan in ('free', 'pro', 'enterprise', 'developer')),
  status text not null default 'reserved'
    check (status in ('reserved', 'finalizing', 'finalized', 'rejected', 'expired')),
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

create table if not exists public.walkthrough_deletion_tombstones (
  walkthrough_id uuid primary key,
  owner_id uuid not null,
  organization_id uuid,
  object_names text[] not null default array[]::text[],
  purge_after timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending', 'purging', 'completed')),
  purge_claim_id uuid,
  purge_lease_expires_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (status = 'purging' and purge_claim_id is not null
      and purge_lease_expires_at is not null and completed_at is null)
    or (status = 'pending' and purge_claim_id is null
      and purge_lease_expires_at is null and completed_at is null)
    or (status = 'completed' and purge_claim_id is null
      and purge_lease_expires_at is null and completed_at is not null)
  )
);

create index if not exists walkthrough_deletion_tombstones_due_idx
  on public.walkthrough_deletion_tombstones(purge_after, walkthrough_id)
  where status <> 'completed';
alter table public.walkthrough_deletion_tombstones enable row level security;
revoke all on public.walkthrough_deletion_tombstones
  from public, anon, authenticated;
grant select, insert, update, delete on public.walkthrough_deletion_tombstones
  to service_role;

create table if not exists public.audio_recording_deletion_tombstones (
  recording_id uuid primary key,
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  object_names text[] not null default array[]::text[],
  purge_after timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending', 'purging', 'completed')),
  purge_claim_id uuid,
  purge_lease_expires_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (status = 'purging' and purge_claim_id is not null
      and purge_lease_expires_at is not null and completed_at is null)
    or (status = 'pending' and purge_claim_id is null
      and purge_lease_expires_at is null and completed_at is null)
    or (status = 'completed' and purge_claim_id is null
      and purge_lease_expires_at is null and completed_at is not null)
  )
);

create index if not exists audio_recording_deletion_tombstones_due_idx
  on public.audio_recording_deletion_tombstones(purge_after, recording_id)
  where status <> 'completed';
alter table public.audio_recording_deletion_tombstones enable row level security;
revoke all on public.audio_recording_deletion_tombstones
  from public, anon, authenticated;
grant select, insert, update, delete on public.audio_recording_deletion_tombstones
  to service_role;

create table if not exists public.walkthrough_storage_ledger (
  bucket_id text not null,
  object_name text not null,
  path_owner_id uuid,
  owner_id uuid,
  organization_id uuid,
  walkthrough_id uuid,
  recording_id uuid,
  workspace_kind text not null check (
    workspace_kind in ('personal', 'organization', 'unclassified')
  ),
  workspace_id uuid,
  attribution text not null check (
    attribution in (
      'existing_identity',
      'exact_row',
      'canonical_path',
      'legacy_path',
      'owner_prefix',
      'conflict',
      'unclassified'
    )
  ),
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  present boolean not null default true,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  removed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint walkthrough_storage_ledger_pkey
    primary key (bucket_id, object_name),
  check (
    (workspace_kind = 'personal' and owner_id is not null
      and organization_id is null and workspace_id = owner_id)
    or (workspace_kind = 'organization' and organization_id is not null
      and workspace_id = organization_id)
    or (workspace_kind = 'unclassified' and workspace_id is null)
  )
);

create index if not exists walkthrough_storage_ledger_workspace_present_idx
  on public.walkthrough_storage_ledger(workspace_kind, workspace_id, object_name)
  where present and workspace_id is not null;
create index if not exists walkthrough_storage_ledger_walkthrough_present_idx
  on public.walkthrough_storage_ledger(walkthrough_id, object_name)
  where present and walkthrough_id is not null;
create index if not exists walkthrough_storage_ledger_recording_present_idx
  on public.walkthrough_storage_ledger(recording_id, object_name)
  where present and recording_id is not null;
create index if not exists walkthrough_storage_ledger_unclassified_present_idx
  on public.walkthrough_storage_ledger(object_name)
  where present and workspace_kind = 'unclassified';

alter table public.walkthrough_storage_ledger enable row level security;
revoke all on public.walkthrough_storage_ledger from public, anon, authenticated;
grant select, insert, update, delete on public.walkthrough_storage_ledger
  to service_role;

create table if not exists public.walkthrough_storage_workspace_usage (
  workspace_kind text not null check (workspace_kind in ('personal', 'organization')),
  workspace_id uuid not null,
  used_bytes bigint not null default 0 check (used_bytes >= 0),
  object_count bigint not null default 0 check (object_count >= 0),
  updated_at timestamptz not null default now(),
  constraint walkthrough_storage_workspace_usage_pkey
    primary key (workspace_kind, workspace_id)
);

alter table public.walkthrough_storage_workspace_usage enable row level security;
revoke all on public.walkthrough_storage_workspace_usage
  from public, anon, authenticated;
grant select, insert, update, delete on public.walkthrough_storage_workspace_usage
  to service_role;

create or replace function private.is_trusted_audio_server_request()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select coalesce((select auth.jwt() ->> 'role'), '') = 'service_role'
    or session_user in ('postgres', 'supabase_admin');
$$;

revoke all on function private.is_trusted_audio_server_request()
  from public, anon, authenticated;

create or replace function private.record_audio_rollout_metric(p_metric_name text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, private, pg_temp
as $$
begin
  insert into private.audio_upload_rollout_metrics(
    metric_name, event_count, last_seen_at, updated_at
  ) values (p_metric_name, 1, now(), now())
  on conflict (metric_name) do update
  set event_count = private.audio_upload_rollout_metrics.event_count + 1,
      last_seen_at = now(),
      updated_at = now();
end;
$$;

revoke all on function private.record_audio_rollout_metric(text)
  from public, anon, authenticated;

-- Organization walkthrough access requires active membership even when the
-- actor remains the historical creator in walkthroughs.owner_id.
create or replace function private.audio_actor_can_write_walkthrough(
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

create or replace function private.audio_actor_can_manage_walkthrough(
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
              and m.role in ('owner', 'admin')
          ))
        )
    );
$$;

revoke all on function private.audio_actor_can_write_walkthrough(uuid, uuid)
  from public, anon, authenticated;
revoke all on function private.audio_actor_can_manage_walkthrough(uuid, uuid)
  from public, anon, authenticated;

-- Only these two historical layouts are recording identities. Treating an
-- arbitrary exact-row storage_path as a recording object would let a client
-- attach another asset to a recording and poison its eventual purge ledger.
create or replace function private.is_valid_audio_recording_storage_path(
  p_object_name text,
  p_recording_id uuid,
  p_owner_id uuid,
  p_walkthrough_id uuid
)
returns boolean
language sql
immutable
strict
set search_path = pg_catalog, pg_temp
as $$
  select split_part(p_object_name, '/', 1) = p_owner_id::text
    and split_part(p_object_name, '/', 2) = 'walkthroughs'
    and split_part(p_object_name, '/', 3) = p_walkthrough_id::text
    and split_part(p_object_name, '/', 4) in (
      'recordings', 'recording-uploads'
    )
    and split_part(p_object_name, '/', 5) = any(array[
      p_recording_id::text || '.m4a',
      p_recording_id::text || '.aac',
      p_recording_id::text || '.mp3',
      p_recording_id::text || '.wav',
      p_recording_id::text || '.webm'
    ])
    and split_part(p_object_name, '/', 6) = '';
$$;

revoke all on function private.is_valid_audio_recording_storage_path(
  text, uuid, uuid, uuid
) from public, anon, authenticated;

create or replace function private.path_owner_can_attribute_organization(
  p_path_owner_id uuid,
  p_canonical_owner_id uuid,
  p_organization_id uuid,
  p_object_created_at timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select p_path_owner_id is not null
    and p_canonical_owner_id is not null
    and p_organization_id is not null
    and exists (
      select 1
      from public.organization_members m
      where m.organization_id = p_organization_id
        and m.user_id = p_path_owner_id
        and coalesce(m.joined_at, m.created_at) <= p_object_created_at
        and (m.status = 'active' or m.removed_at is not null)
        and (
          m.removed_at is null
          or m.removed_at >= p_object_created_at
        )
    );
$$;

revoke all on function private.path_owner_can_attribute_organization(
  uuid, uuid, uuid, timestamptz
) from public, anon, authenticated;

-- Exact-reference resolution runs for every walkthrough-assets mutation and
-- every contract audit row. These all-row indexes also cover retained deleted
-- references whose durable identity is still needed during cleanup.
create index if not exists transcripts_storage_path_exact_idx
  on public.transcripts(storage_path)
  where storage_path is not null;
create index if not exists movement_paths_storage_path_exact_idx
  on public.movement_paths(path_storage_path)
  where path_storage_path is not null;
create index if not exists node_types_icon_storage_path_exact_idx
  on public.node_types(icon_storage_path)
  where icon_storage_path is not null;

-- Expand only observes mutations that the later contract will restrict. It
-- must not revoke or block capabilities that deployed web/mobile clients still
-- use during the compatibility window.
create or replace function private.observe_walkthrough_legacy_deletion()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if not private.is_trusted_audio_server_request()
     and (
       tg_op = 'DELETE'
       or (tg_op = 'UPDATE' and new.deleted_at is distinct from old.deleted_at)
     ) then
    perform private.record_audio_rollout_metric('direct_walkthrough_delete');
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function private.observe_walkthrough_legacy_deletion()
  from public, anon, authenticated;
drop trigger if exists observe_walkthrough_legacy_deletion
  on public.walkthroughs;
create trigger observe_walkthrough_legacy_deletion
  before update or delete on public.walkthroughs
  for each row execute function private.observe_walkthrough_legacy_deletion();

create or replace function private.observe_audio_recording_legacy_mutation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_enforce boolean;
  v_storage_identity_changed boolean;
begin
  v_storage_identity_changed := case
    when tg_op = 'DELETE' then false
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

  if not private.is_trusted_audio_server_request()
     and v_storage_identity_changed then
    select c.enforce_reservations into v_enforce
    from private.audio_upload_rollout_config c
    where c.singleton;
    if coalesce(v_enforce, false) then
      raise exception 'audio storage path requires server validation'
        using errcode = '42501';
    end if;
    perform private.record_audio_rollout_metric('direct_audio_storage_write');
  end if;
  if not private.is_trusted_audio_server_request()
     and (
       tg_op = 'DELETE'
       or (tg_op = 'UPDATE' and new.deleted_at is distinct from old.deleted_at)
     ) then
    perform private.record_audio_rollout_metric('direct_audio_delete');
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function private.observe_audio_recording_legacy_mutation()
  from public, anon, authenticated;
drop trigger if exists observe_audio_recording_legacy_mutation
  on public.audio_recordings;
create trigger observe_audio_recording_legacy_mutation
  before insert or update or delete on public.audio_recordings
  for each row execute function private.observe_audio_recording_legacy_mutation();

create or replace function private.resolve_walkthrough_storage_identity(
  p_bucket_id text,
  p_object_name text,
  p_object_created_at timestamptz default null
)
returns table(
  resolved_path_owner_id uuid,
  resolved_owner_id uuid,
  resolved_organization_id uuid,
  resolved_walkthrough_id uuid,
  resolved_recording_id uuid,
  resolved_workspace_kind text,
  resolved_workspace_id uuid,
  resolved_attribution text
)
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_path_owner_id uuid;
  v_path_walkthrough_id uuid;
  v_walkthrough_id uuid;
  v_recording_id uuid;
  v_owner_id uuid;
  v_organization_id uuid;
  v_existing public.walkthrough_storage_ledger%rowtype;
  v_has_exact_reference boolean := false;
  v_exact_identity_count integer := 0;
  v_object_created_at timestamptz := coalesce(p_object_created_at, now());
  v_path_attribution text;
  v_segment text;
begin
  if p_bucket_id <> 'walkthrough-assets' then
    return query select null::uuid, null::uuid, null::uuid, null::uuid,
      null::uuid, 'unclassified'::text, null::uuid, 'unclassified'::text;
    return;
  end if;

  v_segment := split_part(p_object_name, '/', 1);
  if v_segment ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    v_path_owner_id := v_segment::uuid;
  end if;

  if split_part(p_object_name, '/', 2) = 'walkthroughs' then
    v_segment := split_part(p_object_name, '/', 3);
    if v_segment ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
      v_path_walkthrough_id := v_segment::uuid;
      v_path_attribution := 'canonical_path';
    end if;
  else
    v_segment := split_part(p_object_name, '/', 2);
    if v_segment ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
      v_path_walkthrough_id := v_segment::uuid;
      v_path_attribution := 'legacy_path';
    end if;
  end if;

  with candidates as (
    select r.walkthrough_id, r.recording_id,
      null::uuid owner_id, null::uuid organization_id, 1 as priority
    from public.audio_upload_reservations r
    where r.storage_path = p_object_name
    union all
    select a.walkthrough_id, a.id, null::uuid, null::uuid, 2
    from public.audio_recordings a
    where a.storage_path = p_object_name
      and private.is_valid_audio_recording_storage_path(
        a.storage_path, a.id, a.owner_id, a.walkthrough_id
      )
    union all
    select f.walkthrough_id, null::uuid, null::uuid, null::uuid, 3
    from public.floor_assets f where f.storage_path = p_object_name
    union all
    select m.walkthrough_id, null::uuid, null::uuid, null::uuid, 4
    from public.media_assets m where m.storage_path = p_object_name
    union all
    select t.walkthrough_id, t.recording_id, null::uuid, null::uuid, 5
    from public.transcripts t where t.storage_path = p_object_name
    union all
    select t.walkthrough_id, null::uuid, null::uuid, null::uuid, 6
    from public.tts_assets t where t.storage_path = p_object_name
    union all
    select m.walkthrough_id, null::uuid, null::uuid, null::uuid, 7
    from public.movement_paths m where m.path_storage_path = p_object_name
    union all
    select n.walkthrough_id, null::uuid, n.owner_id, n.organization_id, 8
    from public.node_types n where n.icon_storage_path = p_object_name
  ), candidate_stats as (
    select count(distinct case
      when c.walkthrough_id is not null then
        'walkthrough:' || c.walkthrough_id::text
          || ':recording:' || coalesce(c.recording_id::text, '')
      when c.organization_id is not null then
        'organization:' || c.organization_id::text
      else 'personal:' || coalesce(c.owner_id::text, '')
    end)::integer identity_count
    from candidates c
  )
  select candidate.walkthrough_id, candidate.recording_id,
    candidate.owner_id, candidate.organization_id, stats.identity_count
  into v_walkthrough_id, v_recording_id, v_owner_id, v_organization_id,
    v_exact_identity_count
  from candidates candidate
  cross join candidate_stats stats
  order by candidate.priority, candidate.walkthrough_id, candidate.recording_id
  limit 1;
  v_has_exact_reference := found;

  if v_has_exact_reference and v_exact_identity_count > 1 then
    return query select v_path_owner_id, null::uuid, null::uuid,
      coalesce(v_path_walkthrough_id, v_walkthrough_id), null::uuid,
      'unclassified'::text, null::uuid, 'conflict'::text;
    return;
  end if;

  if v_has_exact_reference and v_walkthrough_id is null then
    if v_path_walkthrough_id is not null then
      return query select v_path_owner_id, null::uuid, null::uuid,
        v_path_walkthrough_id, null::uuid, 'unclassified'::text,
        null::uuid, 'conflict'::text;
      return;
    end if;
    if (
      v_organization_id is null
      and v_path_owner_id is distinct from v_owner_id
    ) or (
      v_organization_id is not null
      and not private.path_owner_can_attribute_organization(
        v_path_owner_id, v_owner_id, v_organization_id, v_object_created_at
      )
    ) then
      return query select v_path_owner_id, null::uuid, null::uuid,
        null::uuid, null::uuid,
        'unclassified'::text, null::uuid, 'conflict'::text;
      return;
    end if;
    return query select v_path_owner_id, v_owner_id, v_organization_id,
      null::uuid, null::uuid,
      case when v_organization_id is null then 'personal' else 'organization' end,
      coalesce(v_organization_id, v_owner_id), 'exact_row'::text;
    return;
  end if;

  if v_has_exact_reference
     and v_walkthrough_id is not null
     and v_path_walkthrough_id is not null
     and v_walkthrough_id <> v_path_walkthrough_id then
    return query select v_path_owner_id, null::uuid, null::uuid,
      v_path_walkthrough_id, null::uuid, 'unclassified'::text,
      null::uuid, 'conflict'::text;
    return;
  end if;

  if not v_has_exact_reference then
    select * into v_existing
    from public.walkthrough_storage_ledger l
    where l.bucket_id = p_bucket_id and l.object_name = p_object_name;
    if found and v_existing.workspace_kind <> 'unclassified' then
      if v_path_walkthrough_id is not null
         and v_existing.walkthrough_id is distinct from v_path_walkthrough_id then
        return query select v_path_owner_id, null::uuid, null::uuid,
          v_path_walkthrough_id, null::uuid, 'unclassified'::text,
          null::uuid, 'conflict'::text;
        return;
      end if;
      if (
        v_existing.workspace_kind = 'personal'
        and v_existing.owner_id = v_path_owner_id
        and v_existing.organization_id is null
      ) or (
        v_existing.workspace_kind = 'organization'
        and private.path_owner_can_attribute_organization(
          v_path_owner_id,
          v_existing.owner_id,
          v_existing.organization_id,
          v_object_created_at
        )
      ) then
        return query select v_existing.path_owner_id, v_existing.owner_id,
          v_existing.organization_id, v_existing.walkthrough_id,
          v_existing.recording_id, v_existing.workspace_kind,
          v_existing.workspace_id, 'existing_identity'::text;
        return;
      end if;
      return query select v_path_owner_id, null::uuid, null::uuid,
        coalesce(v_path_walkthrough_id, v_existing.walkthrough_id), null::uuid,
        'unclassified'::text, null::uuid, 'conflict'::text;
      return;
    end if;
  end if;

  if not v_has_exact_reference then
    v_walkthrough_id := v_path_walkthrough_id;
    resolved_attribution := v_path_attribution;
  else
    resolved_attribution := 'exact_row';
  end if;

  if v_walkthrough_id is not null then
    select parent.owner_id, parent.organization_id
    into v_owner_id, v_organization_id
    from (
      select w.owner_id, w.organization_id, 1 as priority
      from public.walkthroughs w where w.id = v_walkthrough_id
      union all
      select t.owner_id, t.organization_id, 2
      from public.walkthrough_deletion_tombstones t
      where t.walkthrough_id = v_walkthrough_id
    ) parent
    order by parent.priority
    limit 1;
    if found then
      if (
        v_organization_id is null
        and v_path_owner_id is distinct from v_owner_id
      ) or (
        v_organization_id is not null
        and not private.path_owner_can_attribute_organization(
          v_path_owner_id, v_owner_id, v_organization_id, v_object_created_at
        )
      ) then
        return query select v_path_owner_id, null::uuid, null::uuid,
          v_walkthrough_id, v_recording_id, 'unclassified'::text,
          null::uuid, 'conflict'::text;
        return;
      end if;
      return query select v_path_owner_id, v_owner_id, v_organization_id,
        v_walkthrough_id, v_recording_id,
        case when v_organization_id is null then 'personal' else 'organization' end,
        coalesce(v_organization_id, v_owner_id),
        coalesce(resolved_attribution, 'canonical_path');
      return;
    end if;
    -- A walkthrough-shaped path without a live parent or retained tombstone
    -- must not silently fall back to an unrelated personal workspace. The
    -- deterministic orphan backfill below creates tombstones when one path
    -- owner is provable; ambiguous ownership blocks the contract gate.
    return query select v_path_owner_id, null::uuid, null::uuid,
      v_walkthrough_id, v_recording_id, 'unclassified'::text,
      null::uuid, 'unclassified'::text;
    return;
  end if;

  if v_path_owner_id is not null then
    return query select v_path_owner_id, v_path_owner_id, null::uuid,
      null::uuid, null::uuid, 'personal'::text, v_path_owner_id,
      'owner_prefix'::text;
    return;
  end if;

  return query select null::uuid, null::uuid, null::uuid, null::uuid,
    null::uuid, 'unclassified'::text, null::uuid, 'unclassified'::text;
end;
$$;

revoke all on function private.resolve_walkthrough_storage_identity(
  text, text, timestamptz
)
  from public, anon, authenticated;

create or replace function private.adjust_walkthrough_workspace_usage(
  p_workspace_kind text,
  p_workspace_id uuid,
  p_bytes_delta bigint,
  p_count_delta bigint
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if p_workspace_id is null or p_workspace_kind not in ('personal', 'organization') then
    return;
  end if;
  update public.walkthrough_storage_workspace_usage u
  set used_bytes = u.used_bytes + p_bytes_delta,
      object_count = u.object_count + p_count_delta,
      updated_at = now()
  where u.workspace_kind = p_workspace_kind
    and u.workspace_id = p_workspace_id;
  if found then return; end if;
  if p_bytes_delta < 0 or p_count_delta < 0 then
    raise exception 'walkthrough storage usage counter underflow'
      using errcode = '23514';
  end if;
  insert into public.walkthrough_storage_workspace_usage(
    workspace_kind, workspace_id, used_bytes, object_count, updated_at
  ) values (
    p_workspace_kind, p_workspace_id, p_bytes_delta, p_count_delta, now()
  )
  on conflict (workspace_kind, workspace_id) do update
  set used_bytes = public.walkthrough_storage_workspace_usage.used_bytes
        + p_bytes_delta,
      object_count = public.walkthrough_storage_workspace_usage.object_count
        + p_count_delta,
      updated_at = now();
end;
$$;

revoke all on function private.adjust_walkthrough_workspace_usage(text, uuid, bigint, bigint)
  from public, anon, authenticated;

create or replace function private.sync_walkthrough_storage_ledger()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, storage, private, pg_temp
as $$
declare
  v_old public.walkthrough_storage_ledger%rowtype;
  v_identity record;
  v_size bigint := 0;
  v_enforce boolean := false;
begin
  if tg_op in ('UPDATE', 'DELETE') and old.bucket_id = 'walkthrough-assets' then
    select * into v_old
    from public.walkthrough_storage_ledger l
    where l.bucket_id = old.bucket_id and l.object_name = old.name
    for update;
    if found and v_old.present then
      perform private.adjust_walkthrough_workspace_usage(
        v_old.workspace_kind, v_old.workspace_id,
        -v_old.size_bytes, -1
      );
      update public.walkthrough_storage_ledger l
      set present = false, size_bytes = 0, removed_at = now(), updated_at = now()
      where l.bucket_id = old.bucket_id and l.object_name = old.name;
    end if;
  end if;

  if tg_op = 'DELETE' or new.bucket_id <> 'walkthrough-assets' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('audio-object:' || new.name, 0)
  );
  if exists (
    select 1
    from public.audio_recording_deletion_tombstones t
    where new.name = any(t.object_names)
  ) then
    raise exception 'deleted recording rejects new Storage bytes'
      using errcode = '23514';
  end if;

  if new.metadata ? 'size'
     and (new.metadata->>'size') ~ '^[0-9]+$'
     and length(new.metadata->>'size') <= 18 then
    v_size := (new.metadata->>'size')::bigint;
  end if;
  select * into v_identity
  from private.resolve_walkthrough_storage_identity(
    new.bucket_id, new.name, new.created_at
  );
  if v_identity.resolved_workspace_kind = 'unclassified' then
    select c.enforce_reservations into v_enforce
    from private.audio_upload_rollout_config c
    where c.singleton;
    if coalesce(v_enforce, false) then
      raise exception 'walkthrough Storage object has no durable workspace attribution'
        using errcode = '23514';
    end if;
  end if;
  if v_identity.resolved_walkthrough_id is not null and exists (
    select 1 from public.walkthrough_deletion_tombstones t
    where t.walkthrough_id = v_identity.resolved_walkthrough_id
  ) then
    raise exception 'deleted walkthrough rejects new Storage bytes'
      using errcode = '23514';
  end if;
  if v_identity.resolved_recording_id is not null and exists (
    select 1 from public.audio_recording_deletion_tombstones t
    where t.recording_id = v_identity.resolved_recording_id
  ) then
    raise exception 'deleted recording rejects new Storage bytes'
      using errcode = '23514';
  end if;

  insert into public.walkthrough_storage_ledger(
    bucket_id, object_name, path_owner_id, owner_id, organization_id,
    walkthrough_id, recording_id, workspace_kind, workspace_id, attribution,
    size_bytes, present, first_seen_at, last_seen_at, removed_at, updated_at
  ) values (
    new.bucket_id, new.name, v_identity.resolved_path_owner_id,
    v_identity.resolved_owner_id, v_identity.resolved_organization_id,
    v_identity.resolved_walkthrough_id, v_identity.resolved_recording_id,
    v_identity.resolved_workspace_kind, v_identity.resolved_workspace_id,
    v_identity.resolved_attribution, v_size, true,
    coalesce(new.created_at, now()), now(), null, now()
  )
  on conflict (bucket_id, object_name) do update
  set path_owner_id = excluded.path_owner_id,
      owner_id = excluded.owner_id,
      organization_id = excluded.organization_id,
      walkthrough_id = excluded.walkthrough_id,
      recording_id = case
        when public.walkthrough_storage_ledger.present then coalesce(
          public.walkthrough_storage_ledger.recording_id,
          excluded.recording_id
        )
        else excluded.recording_id
      end,
      workspace_kind = excluded.workspace_kind,
      workspace_id = excluded.workspace_id,
      attribution = excluded.attribution,
      size_bytes = excluded.size_bytes,
      present = true,
      first_seen_at = case
        when public.walkthrough_storage_ledger.present
          then public.walkthrough_storage_ledger.first_seen_at
        else excluded.first_seen_at
      end,
      last_seen_at = now(),
      removed_at = null,
      updated_at = now();
  perform private.adjust_walkthrough_workspace_usage(
    v_identity.resolved_workspace_kind, v_identity.resolved_workspace_id,
    v_size, 1
  );
  return new;
end;
$$;

revoke all on function private.sync_walkthrough_storage_ledger()
  from public, anon, authenticated;

-- Freeze every attribution source before the parent/object snapshots. Waiting
-- mutations resume only after both Storage and late-reference triggers exist.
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
  storage.objects
in share row exclusive mode;

-- Preserve every existing soft-deleted parent before any restrictive contract
-- or purge can run. The fresh 28-hour horizon covers pre-expand capabilities.
insert into public.walkthrough_deletion_tombstones(
  walkthrough_id, owner_id, organization_id, object_names, purge_after,
  status, created_at, updated_at
)
select w.id, w.owner_id, w.organization_id, array[]::text[],
  now() + interval '28 hours', 'pending', now(), now()
from public.walkthroughs w
where w.deleted_at is not null
on conflict (walkthrough_id) do update
set owner_id = excluded.owner_id,
    organization_id = excluded.organization_id,
    purge_after = greatest(
      public.walkthrough_deletion_tombstones.purge_after,
      excluded.purge_after
    ),
    updated_at = now();

-- Recover hard-deleted legacy parents from their immutable object names.
-- Only a single provable path owner is auto-attributed; multi-owner orphan
-- namespaces remain unclassified and deliberately block contract rollout.
with parsed_objects as (
  select o.name,
    split_part(o.name, '/', 1)::uuid as path_owner_id,
    case
      when split_part(o.name, '/', 2) = 'walkthroughs'
        and split_part(o.name, '/', 3)
          ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then split_part(o.name, '/', 3)::uuid
      when split_part(o.name, '/', 2)
          ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then split_part(o.name, '/', 2)::uuid
      else null::uuid
    end as walkthrough_id
  from storage.objects o
  where o.bucket_id = 'walkthrough-assets'
    and split_part(o.name, '/', 1)
      ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
), orphan_namespaces as (
  select p.walkthrough_id,
    (array_agg(distinct p.path_owner_id order by p.path_owner_id))[1] owner_id,
    array_agg(distinct p.name order by p.name) object_names,
    count(distinct p.path_owner_id) owner_count
  from parsed_objects p
  where p.walkthrough_id is not null
    and not exists (
      select 1 from public.walkthroughs w where w.id = p.walkthrough_id
    )
    and not exists (
      select 1 from public.walkthrough_deletion_tombstones t
      where t.walkthrough_id = p.walkthrough_id
    )
  group by p.walkthrough_id
)
insert into public.walkthrough_deletion_tombstones(
  walkthrough_id, owner_id, organization_id, object_names, purge_after,
  status, created_at, updated_at
)
select o.walkthrough_id, o.owner_id, null, o.object_names,
  now() + interval '28 hours', 'pending', now(), now()
from orphan_namespaces o
where o.owner_count = 1;

insert into public.walkthrough_storage_ledger(
  bucket_id, object_name, path_owner_id, owner_id, organization_id,
  walkthrough_id, recording_id, workspace_kind, workspace_id, attribution,
  size_bytes, present, first_seen_at, last_seen_at, removed_at, updated_at
)
select o.bucket_id, o.name, identity.resolved_path_owner_id,
  identity.resolved_owner_id, identity.resolved_organization_id,
  identity.resolved_walkthrough_id, identity.resolved_recording_id,
  identity.resolved_workspace_kind, identity.resolved_workspace_id,
  identity.resolved_attribution,
  case when o.metadata ? 'size'
      and (o.metadata->>'size') ~ '^[0-9]+$'
      and length(o.metadata->>'size') <= 18
    then (o.metadata->>'size')::bigint else 0 end,
  true, coalesce(o.created_at, now()), now(), null, now()
from storage.objects o
cross join lateral private.resolve_walkthrough_storage_identity(
  o.bucket_id, o.name, o.created_at
) identity
where o.bucket_id = 'walkthrough-assets'
on conflict (bucket_id, object_name) do update
set path_owner_id = excluded.path_owner_id,
    owner_id = excluded.owner_id,
    organization_id = excluded.organization_id,
    walkthrough_id = excluded.walkthrough_id,
    recording_id = case
      when public.walkthrough_storage_ledger.present then coalesce(
        public.walkthrough_storage_ledger.recording_id,
        excluded.recording_id
      )
      else excluded.recording_id
    end,
    workspace_kind = excluded.workspace_kind,
    workspace_id = excluded.workspace_id,
    attribution = excluded.attribution,
    size_bytes = excluded.size_bytes,
    present = true,
    first_seen_at = case
      when public.walkthrough_storage_ledger.present
        then public.walkthrough_storage_ledger.first_seen_at
      else excluded.first_seen_at
    end,
    last_seen_at = now(),
    removed_at = null,
    updated_at = now();

delete from public.walkthrough_storage_workspace_usage;
insert into public.walkthrough_storage_workspace_usage(
  workspace_kind, workspace_id, used_bytes, object_count, updated_at
)
select l.workspace_kind, l.workspace_id, sum(l.size_bytes), count(*), now()
from public.walkthrough_storage_ledger l
where l.present and l.workspace_id is not null
group by l.workspace_kind, l.workspace_id;

drop trigger if exists sync_walkthrough_storage_ledger on storage.objects;
create trigger sync_walkthrough_storage_ledger
  after insert or update or delete on storage.objects
  for each row execute function private.sync_walkthrough_storage_ledger();

-- Supabase Storage checks INSERT permission by inserting a placeholder inside
-- a transaction it always rolls back. Its metadata has no final byte size, so
-- validation must be deferred until commit rather than run in the ledger's
-- ordinary AFTER trigger. Real completed uploads commit with final metadata.
create or replace function private.validate_walkthrough_storage_object_bytes()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_enforce boolean := false;
begin
  if new.bucket_id <> 'walkthrough-assets'
     or (
       new.metadata is not null
       and new.metadata ? 'size'
       and (new.metadata->>'size') ~ '^[0-9]+$'
       and length(new.metadata->>'size') <= 18
     ) then
    return null;
  end if;
  select c.enforce_reservations into v_enforce
  from private.audio_upload_rollout_config c
  where c.singleton;
  if coalesce(v_enforce, false) then
    raise exception 'walkthrough Storage object has invalid byte metadata'
      using errcode = '23514';
  end if;
  return null;
end;
$$;

revoke all on function private.validate_walkthrough_storage_object_bytes()
  from public, anon, authenticated;

drop trigger if exists validate_walkthrough_storage_object_bytes
  on storage.objects;
create constraint trigger validate_walkthrough_storage_object_bytes
  after insert or update on storage.objects
  deferrable initially deferred
  for each row execute function private.validate_walkthrough_storage_object_bytes();

create or replace function private.refresh_walkthrough_storage_ledger_object(
  p_object_name text
)
returns void
language sql
security definer
set search_path = pg_catalog, storage, private, pg_temp
as $$
  update storage.objects o
  set updated_at = o.updated_at
  where o.bucket_id = 'walkthrough-assets'
    and o.name = p_object_name;
$$;

revoke all on function private.refresh_walkthrough_storage_ledger_object(text)
  from public, anon, authenticated;

create or replace function private.reconcile_walkthrough_storage_reference()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, private, pg_temp
as $$
declare
  v_old_path text;
  v_new_path text;
begin
  if tg_nargs <> 1 then
    raise exception 'storage reference trigger requires one path column';
  end if;
  if tg_op <> 'INSERT' then
    v_old_path := nullif(to_jsonb(old)->>tg_argv[0], '');
  end if;
  if tg_op <> 'DELETE' then
    v_new_path := nullif(to_jsonb(new)->>tg_argv[0], '');
  end if;

  if v_old_path is not null and v_old_path is distinct from v_new_path then
    perform private.refresh_walkthrough_storage_ledger_object(v_old_path);
  end if;
  if v_new_path is not null then
    perform private.refresh_walkthrough_storage_ledger_object(v_new_path);
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function private.reconcile_walkthrough_storage_reference()
  from public, anon, authenticated;

drop trigger if exists reconcile_audio_upload_reservation_storage_reference
  on public.audio_upload_reservations;
create trigger reconcile_audio_upload_reservation_storage_reference
  after insert or update of owner_id, organization_id, walkthrough_id, storage_path
    or delete on public.audio_upload_reservations
  for each row execute function private.reconcile_walkthrough_storage_reference(
    'storage_path'
  );

drop trigger if exists reconcile_audio_recording_storage_reference
  on public.audio_recordings;
create trigger reconcile_audio_recording_storage_reference
  after insert or update of owner_id, organization_id, walkthrough_id, storage_path
    or delete on public.audio_recordings
  for each row execute function private.reconcile_walkthrough_storage_reference(
    'storage_path'
  );

drop trigger if exists reconcile_floor_asset_storage_reference
  on public.floor_assets;
create trigger reconcile_floor_asset_storage_reference
  after insert or update of owner_id, organization_id, walkthrough_id, storage_path
    or delete on public.floor_assets
  for each row execute function private.reconcile_walkthrough_storage_reference(
    'storage_path'
  );

drop trigger if exists reconcile_media_asset_storage_reference
  on public.media_assets;
create trigger reconcile_media_asset_storage_reference
  after insert or update of owner_id, organization_id, walkthrough_id, storage_path
    or delete on public.media_assets
  for each row execute function private.reconcile_walkthrough_storage_reference(
    'storage_path'
  );

drop trigger if exists reconcile_transcript_storage_reference
  on public.transcripts;
create trigger reconcile_transcript_storage_reference
  after insert or update of owner_id, organization_id, walkthrough_id,
    recording_id, storage_path or delete on public.transcripts
  for each row execute function private.reconcile_walkthrough_storage_reference(
    'storage_path'
  );

drop trigger if exists reconcile_tts_asset_storage_reference
  on public.tts_assets;
create trigger reconcile_tts_asset_storage_reference
  after insert or update of owner_id, organization_id, walkthrough_id, storage_path
    or delete on public.tts_assets
  for each row execute function private.reconcile_walkthrough_storage_reference(
    'storage_path'
  );

drop trigger if exists reconcile_movement_path_storage_reference
  on public.movement_paths;
create trigger reconcile_movement_path_storage_reference
  after insert or update of owner_id, organization_id, walkthrough_id,
    path_storage_path or delete on public.movement_paths
  for each row execute function private.reconcile_walkthrough_storage_reference(
    'path_storage_path'
  );

drop trigger if exists reconcile_node_type_storage_reference
  on public.node_types;
create trigger reconcile_node_type_storage_reference
  after insert or update of owner_id, organization_id, walkthrough_id,
    icon_storage_path or delete on public.node_types
  for each row execute function private.reconcile_walkthrough_storage_reference(
    'icon_storage_path'
  );

update private.audio_upload_rollout_config
set ledger_backfilled_at = now()
where singleton;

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
    and r.status <> 'expired';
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
  where r.status <> 'expired'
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
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_reservation public.audio_upload_reservations%rowtype;
  v_claim_id uuid := gen_random_uuid();
  v_enforce boolean;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(
    hashtextextended('audio-recording:' || p_recording_id::text, 0)
  );
  if exists (
    select 1 from public.audio_recording_deletion_tombstones t
    where t.recording_id = p_recording_id
  ) then
    return query select 'missing'::text,
      null::uuid, null::uuid, null::uuid, null::uuid, null::text,
      null::text, null::bigint, null::text, null::timestamptz, null::uuid;
    return;
  end if;
  select * into v_reservation
  from public.audio_upload_reservations r
  where r.recording_id = p_recording_id
  for update;
  if not found then
    select c.enforce_reservations into v_enforce
    from private.audio_upload_rollout_config c where c.singleton;
    if not coalesce(v_enforce, false) then
      perform private.record_audio_rollout_metric('legacy_finalization');
    end if;
    return query select
      case when coalesce(v_enforce, false)
        then 'missing'::text else 'legacy_allowed'::text end,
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
  set status = 'finalizing', finalization_claim_id = v_claim_id,
      finalization_lease_expires_at = now() + interval '5 minutes',
      updated_at = now()
  where r.recording_id = p_recording_id
  returning * into v_reservation;
  return query select 'claimed'::text, v_reservation.recording_id,
    v_reservation.owner_id, v_reservation.organization_id,
    v_reservation.walkthrough_id, v_reservation.storage_path,
    v_reservation.content_type, v_reservation.expected_size_bytes,
    v_reservation.plan, v_reservation.expires_at, v_claim_id;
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
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_rows integer;
begin
  if not private.is_trusted_audio_server_request() then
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
  if v_rows = 1 then return true; end if;
  return exists (
    select 1 from public.audio_upload_reservations r
    where r.recording_id = p_recording_id
      and r.owner_id = p_owner_id
      and r.status in ('rejected', 'expired')
  );
end;
$$;

revoke all on function public.release_audio_upload_reservation_claim(
  uuid, uuid, uuid, text
) from public, anon, authenticated;
grant execute on function public.release_audio_upload_reservation_claim(
  uuid, uuid, uuid, text
) to service_role;

create or replace function public.expire_audio_upload_reservations(
  p_limit integer default 100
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
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if not private.is_trusted_audio_server_request() then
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
    limit greatest(1, least(coalesce(p_limit, 100), 250))
  ), updated as (
    update public.audio_upload_reservations r
    set status = case
          when r.status = 'finalizing' and r.expires_at > now()
            then 'reserved' else 'expired' end,
        reserved_bytes = case
          when r.status = 'finalizing' and r.expires_at > now()
            then r.reserved_bytes else 0 end,
        finalization_claim_id = null,
        finalization_lease_expires_at = null,
        updated_at = now()
    from candidates c
    where r.recording_id = c.recording_id
    returning r.*
  )
  select u.recording_id, u.owner_id, u.walkthrough_id,
    u.storage_path, u.content_type
  from updated u where u.status = 'expired';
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
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_reservation public.audio_upload_reservations%rowtype;
begin
  if not private.is_trusted_audio_server_request() then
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
    set status = 'reserved', finalization_claim_id = null,
        finalization_lease_expires_at = null, updated_at = now()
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
    set status = 'expired', reserved_bytes = 0,
        finalization_claim_id = null, finalization_lease_expires_at = null,
        updated_at = now()
    where r.recording_id = p_recording_id
    returning * into v_reservation;
    return query select v_reservation.recording_id, v_reservation.owner_id,
      v_reservation.walkthrough_id, v_reservation.storage_path,
      v_reservation.content_type;
  end if;
end;
$$;

revoke all on function public.expire_audio_upload_reservation(uuid)
  from public, anon, authenticated;
grant execute on function public.expire_audio_upload_reservation(uuid)
  to service_role;

create or replace function private.bind_audio_recording_ledger_identity()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if new.storage_path is not null
     and private.is_valid_audio_recording_storage_path(
       new.storage_path, new.id, new.owner_id, new.walkthrough_id
     ) then
    update public.walkthrough_storage_ledger l
    set recording_id = new.id, updated_at = now()
    where l.bucket_id = 'walkthrough-assets'
      and l.object_name = new.storage_path
      and l.walkthrough_id = new.walkthrough_id;
  end if;
  return new;
end;
$$;

revoke all on function private.bind_audio_recording_ledger_identity()
  from public, anon, authenticated;
drop trigger if exists bind_audio_recording_ledger_identity
  on public.audio_recordings;
create trigger bind_audio_recording_ledger_identity
  after insert or update of storage_path on public.audio_recordings
  for each row execute function private.bind_audio_recording_ledger_identity();

create or replace function private.audio_recording_cleanup_names(
  p_recording_id uuid,
  p_owner_id uuid,
  p_walkthrough_id uuid,
  p_storage_path text
)
returns text[]
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select coalesce(array_agg(distinct candidate.object_name order by candidate.object_name), array[]::text[])
  from (
    select p_storage_path as object_name
    where private.is_valid_audio_recording_storage_path(
      p_storage_path, p_recording_id, p_owner_id, p_walkthrough_id
    )
    union all
    select r.storage_path from public.audio_upload_reservations r
    where r.recording_id = p_recording_id
    union all
    select l.object_name from public.walkthrough_storage_ledger l
    where l.recording_id = p_recording_id
    union all
    select p_owner_id::text || '/walkthroughs/' || p_walkthrough_id::text
      || '/recordings/' || p_recording_id::text || '.' || extension
    from unnest(array['m4a', 'aac', 'mp3', 'wav', 'webm']) extension
    union all
    select p_owner_id::text || '/walkthroughs/' || p_walkthrough_id::text
      || '/recording-uploads/' || p_recording_id::text || '.' || extension
    from unnest(array['m4a', 'aac', 'mp3', 'wav', 'webm']) extension
  ) candidate
  where candidate.object_name is not null and candidate.object_name <> '';
$$;

revoke all on function private.audio_recording_cleanup_names(uuid, uuid, uuid, text)
  from public, anon, authenticated;

create or replace function public.schedule_audio_recording_deletion(
  p_recording_id uuid,
  p_actor_id uuid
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
    v_now + interval '28 hours',
    coalesce(max(r.expires_at), v_now + interval '28 hours')
  ) into v_purge_after
  from public.audio_upload_reservations r
  where r.recording_id = v_recording.id;

  insert into public.audio_recording_deletion_tombstones(
    recording_id, owner_id, organization_id, walkthrough_id, object_names,
    purge_after, status, created_at, updated_at
  ) values (
    v_recording.id, v_recording.owner_id, v_recording.organization_id,
    v_recording.walkthrough_id, v_names, v_purge_after, 'pending', v_now, v_now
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
      purge_claim_id = null,
      purge_lease_expires_at = null,
      updated_at = v_now;

  update public.audio_upload_reservations r
  set status = 'rejected', reserved_bytes = 0, finalization_claim_id = null,
      finalization_lease_expires_at = null, updated_at = v_now
  where r.recording_id = v_recording.id and r.status <> 'expired';

  update public.audio_ranges
  set deleted_at = coalesce(deleted_at, v_now), updated_at = v_now
  where recording_id = v_recording.id;
  update public.transcript_cues
  set deleted_at = coalesce(deleted_at, v_now), updated_at = v_now
  where recording_id = v_recording.id;
  update public.transcript_insights
  set deleted_at = coalesce(deleted_at, v_now), updated_at = v_now
  where recording_id = v_recording.id
    or transcript_id in (
      select t.id from public.transcripts t
      where t.recording_id = v_recording.id
    );
  update public.action_items
  set deleted_at = coalesce(deleted_at, v_now), updated_at = v_now
  where transcript_id in (
    select t.id from public.transcripts t
    where t.recording_id = v_recording.id
  );
  update public.transcripts
  set deleted_at = coalesce(deleted_at, v_now), updated_at = v_now
  where recording_id = v_recording.id;
  update public.audio_recordings
  set deleted_at = coalesce(deleted_at, v_now), updated_at = v_now
  where id = v_recording.id;
  return true;
end;
$$;

revoke all on function public.schedule_audio_recording_deletion(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.schedule_audio_recording_deletion(uuid, uuid)
  to service_role;

create or replace function public.schedule_audio_recording_deletion_for_walkthrough(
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
    p_recording_id, p_actor_id
  );
end;
$$;

revoke all on function public.schedule_audio_recording_deletion_for_walkthrough(
  uuid, uuid, uuid
) from public, anon, authenticated;
grant execute on function public.schedule_audio_recording_deletion_for_walkthrough(
  uuid, uuid, uuid
) to service_role;

-- Backfill legacy soft-deleted recordings into the same durable cleanup path.
insert into public.audio_recording_deletion_tombstones(
  recording_id, owner_id, organization_id, walkthrough_id, object_names,
  purge_after, status, created_at, updated_at
)
select a.id, a.owner_id, a.organization_id, a.walkthrough_id,
  private.audio_recording_cleanup_names(
    a.id, a.owner_id, a.walkthrough_id, a.storage_path
  ),
  now() + interval '28 hours', 'pending', now(), now()
from public.audio_recordings a
where a.deleted_at is not null
on conflict (recording_id) do update
set object_names = excluded.object_names,
    purge_after = greatest(
      public.audio_recording_deletion_tombstones.purge_after,
      excluded.purge_after
    ),
    updated_at = now();

create or replace function public.claim_audio_recording_deletion_purges(
  p_limit integer default 50
)
returns table(
  recording_id uuid,
  object_names text[],
  purge_claim_id uuid
)
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  return query
  with due as (
    select t.recording_id,
      coalesce((
        select array_agg(distinct candidate.name order by candidate.name)
        from (
          select unnest(t.object_names) name
          union all
          select l.object_name
          from public.walkthrough_storage_ledger l
          where l.recording_id = t.recording_id and l.present
        ) candidate
      ), array[]::text[]) as refreshed_object_names
    from public.audio_recording_deletion_tombstones t
    cross join private.audio_upload_rollout_config c
    where c.singleton and c.enforce_reservations
      and c.contract_enforced_at <= now() - interval '28 hours'
      and t.purge_after <= now()
      and t.status <> 'completed'
      and (t.status = 'pending'
        or (t.status = 'purging' and t.purge_lease_expires_at <= now()))
      and not exists (
        select 1 from public.audio_upload_reservations r
        where r.recording_id = t.recording_id
          and (r.expires_at > now()
            or (r.status = 'finalizing'
              and r.finalization_lease_expires_at > now()))
      )
    order by t.purge_after, t.recording_id
    for update of t skip locked
    limit greatest(1, least(coalesce(p_limit, 50), 100))
  )
  update public.audio_recording_deletion_tombstones t
  set object_names = d.refreshed_object_names,
      status = 'purging',
      purge_claim_id = gen_random_uuid(),
      purge_lease_expires_at = now() + interval '15 minutes',
      updated_at = now()
  from due d
  where t.recording_id = d.recording_id
  returning t.recording_id, t.object_names, t.purge_claim_id;
end;
$$;

revoke all on function public.claim_audio_recording_deletion_purges(integer)
  from public, anon, authenticated;
grant execute on function public.claim_audio_recording_deletion_purges(integer)
  to service_role;

create or replace function public.release_audio_recording_deletion_purge(
  p_recording_id uuid,
  p_purge_claim_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare v_rows integer;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  update public.audio_recording_deletion_tombstones t
  set status = 'pending', purge_claim_id = null,
      purge_lease_expires_at = null, updated_at = now()
  where t.recording_id = p_recording_id
    and t.status = 'purging' and t.purge_claim_id = p_purge_claim_id;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

revoke all on function public.release_audio_recording_deletion_purge(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.release_audio_recording_deletion_purge(uuid, uuid)
  to service_role;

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
  delete from public.audio_recordings a
  where a.id = p_recording_id and a.deleted_at is not null;
  if exists (
    select 1 from public.audio_recordings a where a.id = p_recording_id
  ) then
    return false;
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

-- Refresh the soft-deleted walkthrough backfill now that the exact ledger is
-- populated. No prefix enumeration is needed during purge.
update public.walkthrough_deletion_tombstones t
set object_names = coalesce((
      select array_agg(l.object_name order by l.object_name)
      from public.walkthrough_storage_ledger l
      where l.walkthrough_id = t.walkthrough_id and l.present
    ), array[]::text[]),
    updated_at = now()
where t.status <> 'completed';

create or replace function public.schedule_walkthrough_deletions(
  p_walkthrough_ids uuid[],
  p_actor_id uuid
)
returns table(scheduled_walkthrough_id uuid)
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_walkthrough public.walkthroughs%rowtype;
  v_requested_id uuid;
  v_requested_ids uuid[];
  v_authorized_ids uuid[];
  v_names text[];
  v_purge_after timestamptz;
  v_now timestamptz := now();
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  select coalesce(
    array_agg(distinct requested_id order by requested_id), array[]::uuid[]
  ) into v_requested_ids
  from unnest(coalesce(p_walkthrough_ids, array[]::uuid[])) requested(requested_id);
  if cardinality(v_requested_ids) = 0 then return; end if;

  -- Match reservation/finalization lock order: walkthrough advisory locks
  -- precede row locks, and multiple walkthroughs are always sorted.
  foreach v_requested_id in array v_requested_ids loop
    perform pg_advisory_xact_lock(
      hashtextextended('audio-walkthrough:' || v_requested_id::text, 0)
    );
  end loop;

  select coalesce(array_agg(authorized.id order by authorized.id), array[]::uuid[])
  into v_authorized_ids
  from (
    select w.id
    from public.walkthroughs w
    where w.id = any(v_requested_ids)
      and w.deleted_at is null
      and private.audio_actor_can_manage_walkthrough(p_actor_id, w.id)
    order by w.id
    for update
  ) authorized;
  if cardinality(v_authorized_ids) <> cardinality(v_requested_ids) then
    raise exception 'walkthrough deletion authorization failed'
      using errcode = '42501';
  end if;

  for v_walkthrough in
    select w.* from public.walkthroughs w
    where w.id = any(v_authorized_ids)
      and w.deleted_at is null
      and private.audio_actor_can_manage_walkthrough(p_actor_id, w.id)
    order by w.id
    for update
  loop
    select coalesce(array_agg(distinct candidate.name order by candidate.name), array[]::text[])
    into v_names
    from (
      select l.object_name name
      from public.walkthrough_storage_ledger l
      where l.walkthrough_id = v_walkthrough.id and l.present
      union all
      select r.storage_path
      from public.audio_upload_reservations r
      where r.walkthrough_id = v_walkthrough.id
    ) candidate;
    select greatest(
      v_now + interval '28 hours',
      coalesce(max(r.expires_at), v_now + interval '28 hours')
    ) into v_purge_after
    from public.audio_upload_reservations r
    where r.walkthrough_id = v_walkthrough.id;

    insert into public.walkthrough_deletion_tombstones(
      walkthrough_id, owner_id, organization_id, object_names, purge_after,
      status, created_at, updated_at
    ) values (
      v_walkthrough.id, v_walkthrough.owner_id, v_walkthrough.organization_id,
      v_names, v_purge_after, 'pending', v_now, v_now
    )
    on conflict (walkthrough_id) do update
    set object_names = (
          select array_agg(distinct name order by name)
          from unnest(
            public.walkthrough_deletion_tombstones.object_names
            || excluded.object_names
          ) name
        ),
        purge_after = greatest(
          public.walkthrough_deletion_tombstones.purge_after,
          excluded.purge_after
        ),
        status = case
          when public.walkthrough_deletion_tombstones.status = 'completed'
            then 'completed' else 'pending' end,
        purge_claim_id = null,
        purge_lease_expires_at = null,
        updated_at = v_now;

    update public.audio_upload_reservations r
    set status = 'rejected', reserved_bytes = 0, finalization_claim_id = null,
        finalization_lease_expires_at = null, updated_at = v_now
    where r.walkthrough_id = v_walkthrough.id and r.status <> 'expired';
    update public.walkthroughs w
    set deleted_at = coalesce(w.deleted_at, v_now), updated_at = v_now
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
  p_limit integer default 25
)
returns table(
  walkthrough_id uuid,
  object_names text[],
  purge_claim_id uuid
)
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  return query
  with due as (
    select t.walkthrough_id,
      coalesce((
        select array_agg(distinct candidate.name order by candidate.name)
        from (
          select unnest(t.object_names) name
          union all
          select l.object_name
          from public.walkthrough_storage_ledger l
          where l.walkthrough_id = t.walkthrough_id and l.present
          union all
          select r.storage_path
          from public.audio_upload_reservations r
          where r.walkthrough_id = t.walkthrough_id
        ) candidate
      ), array[]::text[]) as refreshed_object_names
    from public.walkthrough_deletion_tombstones t
    cross join private.audio_upload_rollout_config c
    where c.singleton and c.enforce_reservations
      and c.contract_enforced_at <= now() - interval '28 hours'
      and t.purge_after <= now()
      and t.status <> 'completed'
      and (t.status = 'pending'
        or (t.status = 'purging' and t.purge_lease_expires_at <= now()))
      and not exists (
        select 1 from public.audio_upload_reservations r
        where r.walkthrough_id = t.walkthrough_id
          and (r.expires_at > now()
            or (r.status = 'finalizing'
              and r.finalization_lease_expires_at > now()))
      )
    order by t.purge_after, t.walkthrough_id
    for update of t skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 50))
  )
  update public.walkthrough_deletion_tombstones t
  set object_names = d.refreshed_object_names,
      status = 'purging', purge_claim_id = gen_random_uuid(),
      purge_lease_expires_at = now() + interval '15 minutes', updated_at = now()
  from due d
  where t.walkthrough_id = d.walkthrough_id
  returning t.walkthrough_id, t.object_names, t.purge_claim_id;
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
set search_path = pg_catalog, public, private, pg_temp
as $$
declare v_rows integer;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  update public.walkthrough_deletion_tombstones t
  set status = 'pending', purge_claim_id = null,
      purge_lease_expires_at = null, updated_at = now()
  where t.walkthrough_id = p_walkthrough_id
    and t.status = 'purging' and t.purge_claim_id = p_purge_claim_id;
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
set search_path = pg_catalog, public, storage, private, pg_temp
as $$
declare
  v_tombstone public.walkthrough_deletion_tombstones%rowtype;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  select * into v_tombstone
  from public.walkthrough_deletion_tombstones t
  where t.walkthrough_id = p_walkthrough_id
    and t.status = 'purging'
    and t.purge_claim_id = p_purge_claim_id
    and t.purge_lease_expires_at > now()
  for update;
  if not found then return false; end if;
  if exists (
    select 1 from public.walkthrough_storage_ledger l
    where l.present and (
      l.walkthrough_id = p_walkthrough_id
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
  where r.walkthrough_id = p_walkthrough_id and r.expires_at <= now();
  delete from public.walkthroughs w
  where w.id = p_walkthrough_id and w.deleted_at is not null;
  if found or not exists (
    select 1 from public.walkthroughs w where w.id = p_walkthrough_id
  ) then
    update public.walkthrough_deletion_tombstones t
    set status = 'completed', purge_claim_id = null,
        purge_lease_expires_at = null, completed_at = now(), updated_at = now()
    where t.walkthrough_id = p_walkthrough_id;
    return true;
  end if;
  return false;
end;
$$;

revoke all on function public.complete_walkthrough_deletion_purge(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.complete_walkthrough_deletion_purge(uuid, uuid)
  to service_role;

create or replace function public.audio_cleanup_backlog()
returns table(
  expired_reservations bigint,
  due_recording_purges bigint,
  due_walkthrough_purges bigint,
  oldest_reservation_due_at timestamptz,
  oldest_recording_due_at timestamptz,
  oldest_walkthrough_due_at timestamptz,
  unclassified_live_objects bigint
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  return query select
    (select count(*) from public.audio_upload_reservations r
      where r.status = 'expired'
        or (r.status in ('reserved', 'finalized', 'rejected')
          and r.expires_at <= now())
        or (r.status = 'finalizing'
          and r.finalization_lease_expires_at <= now())),
    (select count(*) from public.audio_recording_deletion_tombstones t
      where t.status <> 'completed' and t.purge_after <= now()),
    (select count(*) from public.walkthrough_deletion_tombstones t
      where t.status <> 'completed' and t.purge_after <= now()),
    (select min(least(r.expires_at,
        coalesce(r.finalization_lease_expires_at, r.expires_at)))
      from public.audio_upload_reservations r
      where r.status = 'expired'
        or (r.status in ('reserved', 'finalized', 'rejected')
          and r.expires_at <= now())
        or (r.status = 'finalizing'
          and r.finalization_lease_expires_at <= now())),
    (select min(t.purge_after)
      from public.audio_recording_deletion_tombstones t
      where t.status <> 'completed' and t.purge_after <= now()),
    (select min(t.purge_after)
      from public.walkthrough_deletion_tombstones t
      where t.status <> 'completed' and t.purge_after <= now()),
    (select count(*) from public.walkthrough_storage_ledger l
      where l.present and l.workspace_kind = 'unclassified');
end;
$$;

revoke all on function public.audio_cleanup_backlog()
  from public, anon, authenticated;
grant execute on function public.audio_cleanup_backlog()
  to service_role;

commit;
