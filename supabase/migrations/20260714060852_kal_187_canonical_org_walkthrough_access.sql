-- KAL-187: make the walkthrough workspace, not its historical creator, the
-- authorization boundary. This intentionally depends on KAL-321's contract:
-- deploying it before the audio capability grace closes must fail atomically.

begin;

do $$
declare
  v_enforced boolean;
  v_contract_enforced_at timestamptz;
begin
  select c.enforce_reservations, c.contract_enforced_at
    into v_enforced, v_contract_enforced_at
  from private.audio_upload_rollout_config c
  where c.singleton;

  if not coalesce(v_enforced, false) or v_contract_enforced_at is null then
    raise exception 'KAL-187 requires the KAL-321 restrictive contract';
  end if;
end;
$$;

-- The enterprise rollout omitted this attribution column even though later
-- authorization migrations treat insights like every other walkthrough child.
-- Repair existing databases before any KAL-187 function references it.
alter table public.transcript_insights
  add column if not exists organization_id uuid
  references public.organizations(id) on delete set null;
create index if not exists transcript_insights_organization_id_idx
  on public.transcript_insights(organization_id);

-- Defined before policies so fresh databases need no historical manage
-- helper. The canonical read/share helpers below are replaced in-place later
-- in this transaction.
create or replace function private.user_can_manage_walkthrough(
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
      select 1 from public.walkthroughs w
      where w.id = p_walkthrough_id and w.deleted_at is null
        and (
          (w.organization_id is null and w.owner_id = p_user_id)
          or (w.organization_id is not null and exists (
            select 1 from public.organization_members m
            where m.organization_id = w.organization_id
              and m.user_id = p_user_id
              and m.status = 'active'
              and m.role in ('owner', 'admin')
          ))
        )
    );
$$;

create or replace function private.current_user_can_manage_walkthrough(
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select private.user_can_manage_walkthrough(
    (select auth.uid()), p_walkthrough_id
  );
$$;

-- Hold both canonical authorization rows through a trusted mutation. FOR
-- SHARE conflicts with membership removal and parent deletion, closing the
-- check/use gap that a plain helper predicate cannot close.
create or replace function private.lock_actor_walkthrough_write_access(
  p_actor_id uuid,
  p_walkthrough_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_owner_id uuid;
  v_organization_id uuid;
begin
  select w.owner_id, w.organization_id
    into v_owner_id, v_organization_id
  from public.walkthroughs w
  where w.id = p_walkthrough_id and w.deleted_at is null
  for share;
  if not found then
    raise exception 'walkthrough write authorization failed'
      using errcode = '42501';
  end if;

  if v_organization_id is null then
    if v_owner_id is distinct from p_actor_id then
      raise exception 'walkthrough write authorization failed'
        using errcode = '42501';
    end if;
  else
    perform 1
    from public.organization_members m
    where m.organization_id = v_organization_id
      and m.user_id = p_actor_id
      and m.status = 'active'
    for share;
    if not found then
      raise exception 'walkthrough write authorization failed'
        using errcode = '42501';
    end if;
  end if;

  return v_organization_id;
end;
$$;

revoke all on function private.lock_actor_walkthrough_write_access(uuid, uuid)
  from public, anon, authenticated;

create table if not exists private.walkthrough_upload_scaffolds (
  walkthrough_id uuid primary key
    references public.walkthroughs(id) on delete cascade,
  floor_id uuid not null unique references public.floors(id) on delete cascade,
  asset_id uuid not null unique
    references public.floor_assets(id) on delete cascade,
  actor_id uuid not null,
  storage_path text not null,
  status text not null default 'pending'
    check (status in ('pending', 'finalized', 'canceled')),
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (status = 'pending' and consumed_at is null)
    or (status in ('finalized', 'canceled') and consumed_at is not null)
  )
);

alter table private.walkthrough_upload_scaffolds enable row level security;
revoke all on private.walkthrough_upload_scaffolds
  from public, anon, authenticated;
grant select, insert, update, delete on private.walkthrough_upload_scaffolds
  to service_role;

-- A pending upload is not yet workspace content. Only the actor holding the
-- server-minted scaffold may observe it or exercise browser write policies;
-- ordinary organization collaboration begins after finalization.
create or replace function private.user_can_access_pending_walkthrough(
  p_user_id uuid,
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, private
stable
as $$
  select p_user_id is not null
    and p_walkthrough_id is not null
    and not exists (
      select 1
      from private.walkthrough_upload_scaffolds scaffold
      where scaffold.walkthrough_id = p_walkthrough_id
        and scaffold.status = 'pending'
        and scaffold.actor_id is distinct from p_user_id
    );
$$;

revoke all on function private.user_can_access_pending_walkthrough(uuid, uuid)
  from public, anon, authenticated;

create or replace function private.current_user_can_manage_walkthrough(
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public, private
stable
as $$
  select private.user_can_manage_walkthrough(
      (select auth.uid()), p_walkthrough_id
    )
    and private.user_can_access_pending_walkthrough(
      (select auth.uid()), p_walkthrough_id
    );
$$;

-- Generic deletion is never valid for an unfinished upload. The dedicated
-- rollback RPC verifies the exact scaffold before scheduling its cleanup.
create or replace function private.audio_actor_can_manage_walkthrough(
  p_user_id uuid,
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public, private
stable
as $$
  select private.user_can_manage_walkthrough(p_user_id, p_walkthrough_id)
    and not exists (
      select 1
      from private.walkthrough_upload_scaffolds scaffold
      where scaffold.walkthrough_id = p_walkthrough_id
        and scaffold.status = 'pending'
    );
$$;

revoke all on function private.audio_actor_can_manage_walkthrough(uuid, uuid)
  from public, anon, authenticated;

create or replace function private.current_user_can_write_walkthrough(
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public, private
stable
as $$
  select private.user_can_write_walkthrough(
      (select auth.uid()), p_walkthrough_id
    )
    and private.user_can_access_pending_walkthrough(
      (select auth.uid()), p_walkthrough_id
    );
$$;

revoke all on function private.current_user_can_write_walkthrough(uuid)
  from public, anon;
grant execute on function private.current_user_can_write_walkthrough(uuid)
  to authenticated;

create or replace function private.protect_pending_upload_scaffold_delete()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if old.status = 'pending'
     and not private.is_trusted_audio_server_request() then
    raise exception 'pending upload scaffold is server-managed'
      using errcode = '42501';
  end if;
  return old;
end;
$$;

revoke all on function private.protect_pending_upload_scaffold_delete()
  from public, anon, authenticated;
drop trigger if exists protect_pending_upload_scaffold_delete
  on private.walkthrough_upload_scaffolds;
create trigger protect_pending_upload_scaffold_delete
  before delete on private.walkthrough_upload_scaffolds
  for each row execute function private.protect_pending_upload_scaffold_delete();

-- The metadata rows and private proof are born in one transaction. No
-- collaborator can observe a half-created workspace or manufacture a pending
-- proof by mutating an existing walkthrough.
create or replace function public.create_walkthrough_upload_scaffold(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_actor_id uuid,
  p_organization_id uuid,
  p_walkthrough_client_id text,
  p_floor_client_id text,
  p_asset_client_id text,
  p_name text,
  p_format text,
  p_storage_path text,
  p_original_filename text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_walkthrough_id is null or p_floor_id is null or p_asset_id is null
     or p_actor_id is null
     or nullif(trim(coalesce(p_walkthrough_client_id, '')), '') is null
     or nullif(trim(coalesce(p_floor_client_id, '')), '') is null
     or nullif(trim(coalesce(p_asset_client_id, '')), '') is null
     or nullif(trim(coalesce(p_name, '')), '') is null
     or nullif(trim(coalesce(p_format, '')), '') is null
     or nullif(trim(coalesce(p_storage_path, '')), '') is null
     or nullif(trim(coalesce(p_original_filename, '')), '') is null
     or position(
       '/' || p_walkthrough_id::text || '/' in p_storage_path
     ) = 0 then
    raise exception 'upload scaffold input is invalid' using errcode = '22023';
  end if;

  if p_organization_id is not null then
    perform 1
    from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = p_actor_id
      and m.status = 'active'
    for share;
    if not found then
      raise exception 'upload scaffold authorization failed'
        using errcode = '42501';
    end if;
  end if;

  insert into public.walkthroughs(
    id, owner_id, organization_id, client_id, name, address, status
  ) values (
    p_walkthrough_id, p_actor_id, p_organization_id,
    p_walkthrough_client_id, p_name, null, 'field-ready'
  );
  insert into public.floors(
    id, owner_id, organization_id, walkthrough_id, client_id, name,
    level_index, active_asset_id
  ) values (
    p_floor_id, p_actor_id, p_organization_id, p_walkthrough_id,
    p_floor_client_id, p_name, 0, null
  );
  insert into public.floor_assets(
    id, owner_id, organization_id, walkthrough_id, floor_id, client_id,
    kind, format, storage_path, original_filename
  ) values (
    p_asset_id, p_actor_id, p_organization_id, p_walkthrough_id, p_floor_id,
    p_asset_client_id, 'source', p_format, p_storage_path,
    p_original_filename
  );
  insert into private.walkthrough_upload_scaffolds(
    walkthrough_id, floor_id, asset_id, actor_id, storage_path, status
  ) values (
    p_walkthrough_id, p_floor_id, p_asset_id, p_actor_id, p_storage_path,
    'pending'
  );

  return true;
end;
$$;

revoke all on function public.create_walkthrough_upload_scaffold(
  uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.create_walkthrough_upload_scaffold(
  uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, text, text
) to service_role;

create or replace function public.rebind_walkthrough_upload_scaffold_path(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_actor_id uuid,
  p_storage_path text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_scaffold private.walkthrough_upload_scaffolds%rowtype;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if nullif(trim(coalesce(p_storage_path, '')), '') is null
     or position(
       '/' || p_walkthrough_id::text || '/' in p_storage_path
     ) = 0 then
    raise exception 'upload scaffold path is invalid' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(
    hashtextextended('walkthrough-upload:' || p_walkthrough_id::text, 0)
  );
  perform private.lock_actor_walkthrough_write_access(
    p_actor_id, p_walkthrough_id
  );
  select s.* into v_scaffold
  from private.walkthrough_upload_scaffolds s
  where s.walkthrough_id = p_walkthrough_id
    and s.floor_id = p_floor_id
    and s.asset_id = p_asset_id
    and s.actor_id = p_actor_id
    and s.status = 'pending'
  for update;
  if not found then
    raise exception 'upload scaffold is not pending' using errcode = '55000';
  end if;

  update public.floor_assets a
  set storage_path = p_storage_path, updated_at = now()
  where a.id = p_asset_id
    and a.walkthrough_id = p_walkthrough_id
    and a.floor_id = p_floor_id
    and a.owner_id = p_actor_id
    and a.kind = 'source'
    and a.storage_path = v_scaffold.storage_path
    and a.deleted_at is null;
  if not found then
    raise exception 'upload scaffold asset changed' using errcode = '55000';
  end if;
  update private.walkthrough_upload_scaffolds
  set storage_path = p_storage_path, updated_at = now()
  where walkthrough_id = p_walkthrough_id;

  return true;
end;
$$;

revoke all on function public.rebind_walkthrough_upload_scaffold_path(
  uuid, uuid, uuid, uuid, text
) from public, anon, authenticated;
grant execute on function public.rebind_walkthrough_upload_scaffold_path(
  uuid, uuid, uuid, uuid, text
) to service_role;

create or replace function public.finalize_walkthrough_upload_scaffold(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_actor_id uuid,
  p_storage_path text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_scaffold private.walkthrough_upload_scaffolds%rowtype;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(
    hashtextextended('walkthrough-upload:' || p_walkthrough_id::text, 0)
  );
  perform private.lock_actor_walkthrough_write_access(
    p_actor_id, p_walkthrough_id
  );
  select s.* into v_scaffold
  from private.walkthrough_upload_scaffolds s
  where s.walkthrough_id = p_walkthrough_id
    and s.floor_id = p_floor_id
    and s.asset_id = p_asset_id
    and s.actor_id = p_actor_id
  for update;
  if not found then
    raise exception 'upload scaffold proof is missing' using errcode = '42501';
  end if;
  if v_scaffold.status = 'finalized' then
    if exists (
      select 1 from public.floors f
      where f.id = p_floor_id
        and f.walkthrough_id = p_walkthrough_id
        and f.active_asset_id = p_asset_id
        and f.deleted_at is null
    ) then
      return true;
    end if;
    raise exception 'finalized upload scaffold changed' using errcode = '55000';
  end if;
  if v_scaffold.status <> 'pending'
     or v_scaffold.storage_path is distinct from p_storage_path then
    raise exception 'upload scaffold is not pending' using errcode = '55000';
  end if;

  perform 1 from public.floor_assets a
  where a.id = p_asset_id
    and a.walkthrough_id = p_walkthrough_id
    and a.floor_id = p_floor_id
    and a.owner_id = p_actor_id
    and a.kind = 'source'
    and a.storage_path = p_storage_path
    and a.deleted_at is null
  for update;
  if not found then
    raise exception 'upload scaffold asset changed' using errcode = '55000';
  end if;
  update public.floors f
  set active_asset_id = p_asset_id, updated_at = now()
  where f.id = p_floor_id
    and f.walkthrough_id = p_walkthrough_id
    and f.owner_id = p_actor_id
    and f.active_asset_id is null
    and f.deleted_at is null;
  if not found then
    raise exception 'upload scaffold floor changed' using errcode = '55000';
  end if;
  update private.walkthrough_upload_scaffolds
  set status = 'finalized', consumed_at = now(), updated_at = now()
  where walkthrough_id = p_walkthrough_id;

  return true;
end;
$$;

revoke all on function public.finalize_walkthrough_upload_scaffold(
  uuid, uuid, uuid, uuid, text
) from public, anon, authenticated;
grant execute on function public.finalize_walkthrough_upload_scaffold(
  uuid, uuid, uuid, uuid, text
) to service_role;

-- Upload creation is an ordinary workspace write, so a member must also be
-- able to abandon the exact unfinished scaffold they created. A pending
-- server-minted proof, not client-mutable floor state, distinguishes this
-- capability from whole-walkthrough deletion, which remains manager-only.
create or replace function public.rollback_unfinished_walkthrough_upload(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_actor_id uuid
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_storage_path text;
  v_organization_id uuid;
  v_object_names text[];
  v_now timestamptz := now();
  v_scaffold private.walkthrough_upload_scaffolds%rowtype;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_actor_id is null then
    raise exception 'unfinished upload rollback authorization failed'
      using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('walkthrough-upload:' || p_walkthrough_id::text, 0)
  );
  begin
    v_organization_id := private.lock_actor_walkthrough_write_access(
      p_actor_id, p_walkthrough_id
    );
  exception when insufficient_privilege then
    raise exception 'unfinished upload rollback authorization failed'
      using errcode = '42501';
  end;

  select s.* into v_scaffold
  from private.walkthrough_upload_scaffolds s
  where s.walkthrough_id = p_walkthrough_id
    and s.floor_id = p_floor_id
    and s.asset_id = p_asset_id
    and s.actor_id = p_actor_id
    and s.status = 'pending'
  for update;
  if not found then
    return null;
  end if;

  select a.storage_path
    into v_storage_path
  from public.walkthroughs w
  join public.floors f on f.walkthrough_id = w.id
  join public.floor_assets a
    on a.walkthrough_id = w.id and a.floor_id = f.id
  where w.id = p_walkthrough_id
    and w.owner_id = p_actor_id
    and w.deleted_at is null
    and f.id = p_floor_id
    and f.owner_id = p_actor_id
    and f.active_asset_id is null
    and f.deleted_at is null
    and a.id = p_asset_id
    and a.owner_id = p_actor_id
    and a.kind = 'source'
    and a.storage_path = v_scaffold.storage_path
    and a.deleted_at is null
  for update of w, f, a;

  if not found
     or exists (
       select 1 from public.floors other_floor
       where other_floor.walkthrough_id = p_walkthrough_id
         and other_floor.id <> p_floor_id
     )
     or exists (
       select 1 from public.floor_assets other_asset
       where other_asset.walkthrough_id = p_walkthrough_id
         and other_asset.id <> p_asset_id
     )
     or exists (
       select 1 from public.node_types r
       where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.nodes r where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.notes r where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.note_links r where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.media_assets r where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.audio_recordings r
       where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.audio_ranges r where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.transcripts r where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.action_items r where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.movement_paths r where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.annotations r where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.transcript_cues r
       where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.transcript_insights r
       where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.tts_assets r where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.ai_jobs r where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.ai_job_attempts r
       where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.walkthrough_shares r
       where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.share_links r where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.audio_upload_reservations r
       where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.sync_operations r
       where r.walkthrough_id = p_walkthrough_id
     )
     or exists (
       select 1 from public.sync_conflicts r
       where r.walkthrough_id = p_walkthrough_id
     ) then
    return null;
  end if;

  select array_agg(distinct candidate.name order by candidate.name)
    into v_object_names
  from (
    select v_storage_path name
    union all
    select l.object_name
    from public.walkthrough_storage_ledger l
    where l.walkthrough_id = p_walkthrough_id and l.present
  ) candidate;

  -- Preserve the exact path through the signed-URL grace period. Immediate
  -- Storage cleanup is best-effort; the durable purge also catches a client
  -- that uses an already-issued upload capability after cancellation.
  insert into public.walkthrough_deletion_tombstones(
    walkthrough_id, owner_id, organization_id, object_names, purge_after,
    status, created_at, updated_at
  ) values (
    p_walkthrough_id, p_actor_id, v_organization_id, v_object_names,
    v_now + interval '28 hours', 'pending', v_now, v_now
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

  update public.walkthroughs w
  set deleted_at = coalesce(w.deleted_at, v_now), updated_at = v_now
  where w.id = p_walkthrough_id and w.owner_id = p_actor_id;
  if not found then
    raise exception 'unfinished upload rollback lost parent lock';
  end if;
  update private.walkthrough_upload_scaffolds
  set status = 'canceled', consumed_at = v_now, updated_at = v_now
  where walkthrough_id = p_walkthrough_id;

  return v_storage_path;
end;
$$;

revoke all on function private.user_can_manage_walkthrough(uuid, uuid)
  from public, anon, authenticated;
revoke all on function private.current_user_can_manage_walkthrough(uuid)
  from public, anon, authenticated;
revoke all on function private.lock_actor_walkthrough_write_access(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.rollback_unfinished_walkthrough_upload(uuid, uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.rollback_unfinished_walkthrough_upload(uuid, uuid, uuid, uuid)
  to service_role;

-- The production parent still has the enterprise-era permissive FOR ALL
-- policy. Split it by operation so the pending-aware canonical helpers cannot
-- be OR-ed with that older direct membership predicate.
drop policy if exists walkthroughs_owner_or_org_all on public.walkthroughs;
drop policy if exists walkthroughs_shared_select on public.walkthroughs;
drop policy if exists walkthroughs_owner_or_org_select on public.walkthroughs;
drop policy if exists walkthroughs_canonical_read on public.walkthroughs;
drop policy if exists walkthroughs_canonical_insert on public.walkthroughs;
drop policy if exists walkthroughs_canonical_update on public.walkthroughs;
drop policy if exists walkthroughs_canonical_delete on public.walkthroughs;
create policy walkthroughs_canonical_read on public.walkthroughs
  for select to authenticated
  using (private.current_user_can_read_walkthrough(id));
create policy walkthroughs_canonical_insert on public.walkthroughs
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (
      organization_id is null
      or exists (
        select 1 from public.organization_members member
        where member.organization_id = walkthroughs.organization_id
          and member.user_id = (select auth.uid())
          and member.status = 'active'
      )
    )
  );
create policy walkthroughs_canonical_update on public.walkthroughs
  for update to authenticated
  using (private.current_user_can_write_walkthrough(id))
  with check (private.current_user_can_write_walkthrough(id));
create policy walkthroughs_canonical_delete on public.walkthroughs
  for delete to authenticated
  using (private.current_user_can_manage_walkthrough(id));

drop policy if exists annotations_shared_select on public.annotations;
create policy annotations_shared_select on public.annotations
  for select to authenticated
  using (private.current_user_can_read_walkthrough(walkthrough_id));

drop policy if exists transcript_cues_shared_select on public.transcript_cues;
create policy transcript_cues_shared_select on public.transcript_cues
  for select to authenticated
  using (private.current_user_can_read_walkthrough(walkthrough_id));

drop policy if exists tts_assets_shared_select on public.tts_assets;
create policy tts_assets_shared_select on public.tts_assets
  for select to authenticated
  using (private.current_user_can_read_walkthrough(walkthrough_id));

-- Managers own sharing policy, but owner_id remains the actor who created the
-- row. Trusted public-link accounting may update view counters without an
-- interactive session.
create or replace function private.enforce_share_owner_owns_walkthrough()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_actor_id uuid := (select auth.uid());
begin
  if private.is_trusted_audio_server_request() then
    return new;
  end if;
  if exists (
    select 1 from private.walkthrough_upload_scaffolds pending
    where pending.walkthrough_id = new.walkthrough_id
      and pending.status = 'pending'
  ) then
    raise exception 'pending upload scaffold is server-managed'
      using errcode = '42501';
  end if;
  if v_actor_id is null
     or not private.user_can_manage_walkthrough(v_actor_id, new.walkthrough_id) then
    raise exception 'actor cannot manage walkthrough sharing' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if new.owner_id is distinct from v_actor_id then
      raise exception 'share owner must match actor' using errcode = '42501';
    end if;
  elsif new.id is distinct from old.id
     or new.walkthrough_id is distinct from old.walkthrough_id
     or new.owner_id is distinct from old.owner_id then
    raise exception 'share identity is immutable' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_share_owner_owns_walkthrough()
  from public, anon, authenticated;

create or replace function private.enforce_pending_walkthrough_scaffold()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_walkthrough_id uuid := case when tg_op = 'DELETE' then old.id else new.id end;
begin
  if private.is_trusted_audio_server_request() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE' and (
    new.id is distinct from old.id
    or new.owner_id is distinct from old.owner_id
    or new.organization_id is distinct from old.organization_id
  ) then
    raise exception 'walkthrough identity is immutable'
      using errcode = '42501';
  end if;
  if exists (
    select 1 from private.walkthrough_upload_scaffolds pending
    where pending.walkthrough_id = v_walkthrough_id
      and pending.status = 'pending'
  ) then
    raise exception 'pending upload scaffold is server-managed'
      using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function private.enforce_pending_walkthrough_scaffold()
  from public, anon, authenticated;

drop trigger if exists enforce_pending_walkthrough_scaffold
  on public.walkthroughs;
create trigger enforce_pending_walkthrough_scaffold
  before update or delete on public.walkthroughs
  for each row execute function private.enforce_pending_walkthrough_scaffold();

create or replace function private.enforce_pending_sync_scaffold()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_walkthrough_id uuid := case
    when tg_op = 'DELETE' then old.walkthrough_id else new.walkthrough_id
  end;
begin
  if private.is_trusted_audio_server_request() or v_walkthrough_id is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if exists (
    select 1 from private.walkthrough_upload_scaffolds pending
    where pending.walkthrough_id = v_walkthrough_id
      and pending.status = 'pending'
  ) then
    raise exception 'pending upload scaffold is server-managed'
      using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function private.enforce_pending_sync_scaffold()
  from public, anon, authenticated;
drop trigger if exists enforce_pending_sync_scaffold on public.sync_operations;
create trigger enforce_pending_sync_scaffold
  before insert or update or delete on public.sync_operations
  for each row execute function private.enforce_pending_sync_scaffold();
drop trigger if exists enforce_pending_sync_scaffold on public.sync_conflicts;
create trigger enforce_pending_sync_scaffold
  before insert or update or delete on public.sync_conflicts
  for each row execute function private.enforce_pending_sync_scaffold();

drop policy if exists walkthrough_shares_owner_all on public.walkthrough_shares;
create policy walkthrough_shares_manager_all on public.walkthrough_shares
  for all to authenticated
  using (private.current_user_can_manage_walkthrough(walkthrough_id))
  with check (private.current_user_can_manage_walkthrough(walkthrough_id));

drop policy if exists share_links_owner_all on public.share_links;
create policy share_links_manager_all on public.share_links
  for all to authenticated
  using (private.current_user_can_manage_walkthrough(walkthrough_id))
  with check (private.current_user_can_manage_walkthrough(walkthrough_id));

revoke insert, update, delete on public.walkthrough_shares from anon;
revoke insert, update, delete on public.share_links from anon;
revoke delete on public.walkthrough_shares from authenticated;
revoke delete on public.share_links from authenticated;
grant select, insert, update on public.walkthrough_shares to authenticated;
grant select, insert, update on public.share_links to authenticated;

create or replace function private.walkthrough_id_for_storage_path(
  p_storage_path text
)
returns uuid
language plpgsql
immutable
set search_path = pg_catalog, storage
as $$
declare
  v_folders text[] := storage.foldername(p_storage_path);
  v_candidate text;
begin
  v_candidate := case
    when v_folders[2] = 'walkthroughs' then v_folders[3]
    else v_folders[2]
  end;
  if v_candidate is null or v_candidate !~*
    '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    return null;
  end if;
  return v_candidate::uuid;
end;
$$;

create or replace function private.current_user_can_read_walkthrough_storage_object(
  p_storage_path text
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select p_storage_path is not null and (
    exists (
      select 1 from public.floor_assets r
      where r.storage_path = p_storage_path and r.deleted_at is null
        and private.current_user_can_read_walkthrough(r.walkthrough_id)
    )
    or exists (
      select 1 from public.media_assets r
      where r.storage_path = p_storage_path and r.deleted_at is null
        and private.current_user_can_read_walkthrough(r.walkthrough_id)
    )
    or exists (
      select 1 from public.audio_recordings r
      where r.storage_path = p_storage_path and r.deleted_at is null
        and private.current_user_can_read_walkthrough(r.walkthrough_id)
    )
    or exists (
      select 1 from public.transcripts r
      where r.storage_path = p_storage_path and r.deleted_at is null
        and private.current_user_can_read_walkthrough(r.walkthrough_id)
    )
    or exists (
      select 1 from public.tts_assets r
      where r.storage_path = p_storage_path and r.deleted_at is null
        and private.current_user_can_read_walkthrough(r.walkthrough_id)
    )
    or exists (
      select 1 from public.movement_paths r
      where r.path_storage_path = p_storage_path and r.deleted_at is null
        and private.current_user_can_read_walkthrough(r.walkthrough_id)
    )
    or exists (
      select 1 from public.node_types r
      where r.icon_storage_path = p_storage_path
        and r.walkthrough_id is not null and r.deleted_at is null
        and private.current_user_can_read_walkthrough(r.walkthrough_id)
    )
  );
$$;

-- Deletion follows the exact referenced row even after that row is soft
-- deleted. This lets one collaborator clean up another collaborator's object
-- without granting access to unrelated paths.
create or replace function private.current_user_can_write_walkthrough_storage_object(
  p_storage_path text
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select p_storage_path is not null and (
    exists (
      select 1 from public.floor_assets r
      where r.storage_path = p_storage_path
        and private.current_user_can_write_walkthrough(r.walkthrough_id)
    )
    or exists (
      select 1 from public.media_assets r
      where r.storage_path = p_storage_path
        and private.current_user_can_write_walkthrough(r.walkthrough_id)
    )
    or exists (
      select 1 from public.transcripts r
      where r.storage_path = p_storage_path
        and private.current_user_can_write_walkthrough(r.walkthrough_id)
    )
    or exists (
      select 1 from public.tts_assets r
      where r.storage_path = p_storage_path
        and private.current_user_can_write_walkthrough(r.walkthrough_id)
    )
    or exists (
      select 1 from public.movement_paths r
      where r.path_storage_path = p_storage_path
        and private.current_user_can_write_walkthrough(r.walkthrough_id)
    )
    or exists (
      select 1 from public.node_types r
      where r.icon_storage_path = p_storage_path and r.walkthrough_id is not null
        and private.current_user_can_write_walkthrough(r.walkthrough_id)
    )
  );
$$;

-- Owner-prefix policies must not become a fallback authorization path for a
-- legacy object attributed to a walkthrough the path owner can no longer
-- access. KAL-321's ledger preserves that identity after a reference moves.
create or replace function private.walkthrough_storage_object_is_referenced(
  p_storage_path text
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select p_storage_path is not null and (
    exists (
      select 1 from public.walkthrough_storage_ledger l
      where l.bucket_id = 'walkthrough-assets'
        and l.object_name = p_storage_path
        and l.present
        and l.walkthrough_id is not null
    )
    or exists (
      select 1 from public.floor_assets r
      where r.storage_path = p_storage_path
    )
    or exists (
      select 1 from public.media_assets r
      where r.storage_path = p_storage_path
    )
    or exists (
      select 1 from public.audio_recordings r
      where r.storage_path = p_storage_path
    )
    or exists (
      select 1 from public.transcripts r
      where r.storage_path = p_storage_path
    )
    or exists (
      select 1 from public.tts_assets r
      where r.storage_path = p_storage_path
    )
    or exists (
      select 1 from public.movement_paths r
      where r.path_storage_path = p_storage_path
    )
    or exists (
      select 1 from public.node_types r
      where r.icon_storage_path = p_storage_path
        and r.walkthrough_id is not null
    )
  );
$$;

create or replace function private.current_user_can_read_unreferenced_storage_object(
  p_storage_path text
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select p_storage_path is not null
    and not private.walkthrough_storage_object_is_referenced(p_storage_path)
    and (
      private.walkthrough_id_for_storage_path(p_storage_path) is null
      or private.current_user_can_read_walkthrough(
        private.walkthrough_id_for_storage_path(p_storage_path)
      )
    );
$$;

create or replace function private.current_user_can_write_unreferenced_storage_object(
  p_storage_path text
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select p_storage_path is not null
    and not private.walkthrough_storage_object_is_referenced(p_storage_path)
    and (
      private.walkthrough_id_for_storage_path(p_storage_path) is null
      or private.current_user_can_write_walkthrough(
        private.walkthrough_id_for_storage_path(p_storage_path)
      )
    );
$$;

revoke all on function private.walkthrough_id_for_storage_path(text)
  from public, anon, authenticated;
revoke all on function private.current_user_can_read_walkthrough_storage_object(text)
  from public, anon, authenticated;
revoke all on function private.current_user_can_write_walkthrough_storage_object(text)
  from public, anon, authenticated;
revoke all on function private.walkthrough_storage_object_is_referenced(text)
  from public, anon, authenticated;
revoke all on function private.current_user_can_read_unreferenced_storage_object(text)
  from public, anon, authenticated;
revoke all on function private.current_user_can_write_unreferenced_storage_object(text)
  from public, anon, authenticated;
grant execute on function private.walkthrough_id_for_storage_path(text)
  to authenticated;
grant execute on function private.current_user_can_read_walkthrough_storage_object(text)
  to authenticated;
grant execute on function private.current_user_can_write_walkthrough_storage_object(text)
  to authenticated;
grant execute on function private.current_user_can_read_unreferenced_storage_object(text)
  to authenticated;
grant execute on function private.current_user_can_write_unreferenced_storage_object(text)
  to authenticated;

create or replace function private.current_user_has_active_walkthrough_share(
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.walkthrough_shares s
      join public.walkthroughs w on w.id = s.walkthrough_id
      where s.walkthrough_id = p_walkthrough_id
        and w.deleted_at is null
        and s.revoked_at is null
        and (
          s.invitee_user_id = (select auth.uid())
          or lower(s.invitee_email::text) =
            lower((select auth.jwt() ->> 'email'))
        )
    );
$$;

create or replace function private.user_can_read_walkthrough(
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
          or (
            p_user_id = (select auth.uid())
            and private.current_user_has_active_walkthrough_share(w.id)
          )
        )
        and private.user_can_access_pending_walkthrough(p_user_id, w.id)
    );
$$;

create or replace function private.current_user_can_read_walkthrough(
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select private.user_can_read_walkthrough(
    (select auth.uid()), p_walkthrough_id
  );
$$;

revoke all on function private.user_can_read_walkthrough(uuid, uuid)
  from public, anon, authenticated;
revoke all on function private.user_can_manage_walkthrough(uuid, uuid)
  from public, anon, authenticated;
revoke all on function private.current_user_has_active_walkthrough_share(uuid)
  from public, anon, authenticated;
revoke all on function private.current_user_can_read_walkthrough(uuid)
  from public, anon, authenticated;
revoke all on function private.current_user_can_manage_walkthrough(uuid)
  from public, anon, authenticated;
grant execute on function private.current_user_has_active_walkthrough_share(uuid)
  to authenticated;
grant execute on function private.current_user_can_read_walkthrough(uuid)
  to authenticated;
grant execute on function private.current_user_can_manage_walkthrough(uuid)
  to authenticated;

-- Provider calls run outside a database transaction. Publication re-checks
-- the initiating actor and source under one source-scoped lock so a removed
-- member, edited source, or competing collaborator cannot leave parallel
-- current AI outputs.
create or replace function private.assert_ai_job_output_publication(
  p_job_id uuid,
  p_attempt_id uuid,
  p_actor_id uuid,
  p_walkthrough_id uuid,
  p_surface text,
  p_source_table text,
  p_source_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_job public.ai_jobs%rowtype;
  v_attempt public.ai_job_attempts%rowtype;
  v_organization_id uuid;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_job_id is null or p_attempt_id is null or p_actor_id is null
     or p_walkthrough_id is null or p_surface is null
     or p_source_table is null or p_source_id is null then
    raise exception 'AI output publication identity is incomplete'
      using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(
    'ai-output:' || p_surface || ':' || p_source_table || ':' || p_source_id::text,
    0
  ));

  begin
    v_organization_id := private.lock_actor_walkthrough_write_access(
      p_actor_id, p_walkthrough_id
    );
  exception when insufficient_privilege then
    raise exception 'AI output publication authorization failed'
      using errcode = '42501';
  end;

  select j.* into v_job
  from public.ai_jobs j
  where j.id = p_job_id
  for update;
  if not found
     or v_job.status <> 'running'
     or v_job.owner_id <> p_actor_id
     or v_job.walkthrough_id <> p_walkthrough_id
     or v_job.surface <> p_surface
     or v_job.source_table <> p_source_table
     or v_job.source_id <> p_source_id then
    raise exception 'AI output publication job is not current'
      using errcode = '55000';
  end if;

  select a.* into v_attempt
  from public.ai_job_attempts a
  where a.id = p_attempt_id
  for update;
  if not found
     or v_attempt.job_id <> p_job_id
     or v_attempt.status <> 'running'
     or v_attempt.owner_id <> p_actor_id
     or v_attempt.walkthrough_id <> p_walkthrough_id
     or v_attempt.surface <> p_surface then
    raise exception 'AI output publication attempt is not current'
      using errcode = '55000';
  end if;

  return jsonb_build_object(
    'organizationId', v_organization_id,
    'sourceHash', v_job.source_hash,
    'sourceRevision', v_job.source_revision,
    'sourceUpdatedAt', v_job.source_updated_at
  );
end;
$$;

revoke all on function private.assert_ai_job_output_publication(
  uuid, uuid, uuid, uuid, text, text, uuid
) from public, anon, authenticated;

create or replace function public.publish_transcription_job_outputs(
  p_job_id uuid,
  p_attempt_id uuid,
  p_actor_id uuid,
  p_walkthrough_id uuid,
  p_recording_id uuid,
  p_raw_transcript_id uuid,
  p_cleaned_transcript_id uuid,
  p_raw_storage_path text,
  p_cleaned_storage_path text,
  p_provider text,
  p_model text,
  p_provider_profile text,
  p_cues jsonb
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_context jsonb;
  v_organization_id uuid;
  v_source_updated_at timestamptz;
  v_now timestamptz := now();
  v_recording public.audio_recordings%rowtype;
begin
  v_context := private.assert_ai_job_output_publication(
    p_job_id, p_attempt_id, p_actor_id, p_walkthrough_id,
    'transcription', 'audio_recordings', p_recording_id
  );
  v_organization_id := nullif(v_context ->> 'organizationId', '')::uuid;
  v_source_updated_at := nullif(v_context ->> 'sourceUpdatedAt', '')::timestamptz;
  if v_source_updated_at is null then
    raise exception 'transcription source version is unavailable'
      using errcode = '55000';
  end if;

  select r.* into v_recording
  from public.audio_recordings r
  where r.id = p_recording_id
    and r.walkthrough_id = p_walkthrough_id
    and r.deleted_at is null
  for update;
  if not found or v_recording.ended_at is null
     or v_recording.storage_path is null
     or v_recording.updated_at is distinct from v_source_updated_at then
    raise exception 'transcription source changed during generation'
      using errcode = '55000';
  end if;
  if p_raw_transcript_id is null or p_cleaned_transcript_id is null
     or p_raw_transcript_id = p_cleaned_transcript_id
     or nullif(trim(coalesce(p_raw_storage_path, '')), '') is null
     or nullif(trim(coalesce(p_cleaned_storage_path, '')), '') is null
     or nullif(trim(coalesce(p_provider, '')), '') is null
     or nullif(trim(coalesce(p_model, '')), '') is null
     or nullif(trim(coalesce(p_provider_profile, '')), '') is null
     or jsonb_typeof(coalesce(p_cues, '[]'::jsonb)) <> 'array' then
    raise exception 'transcription output is invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.transcripts t
    where t.id in (p_raw_transcript_id, p_cleaned_transcript_id)
      and (
        t.generation_job_id is distinct from p_job_id
        or t.walkthrough_id <> p_walkthrough_id
        or t.recording_id is distinct from p_recording_id
      )
  ) then
    raise exception 'transcription output identity collision'
      using errcode = '23505';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(coalesce(p_cues, '[]'::jsonb)) as cue(
      "transcriptId" uuid,
      "cueIndex" integer,
      "startMs" integer,
      "endMs" integer,
      text text
    )
    where cue."transcriptId" not in (
        p_raw_transcript_id, p_cleaned_transcript_id
      )
      or cue."cueIndex" < 0
      or cue."startMs" < 0
      or cue."endMs" <= cue."startMs"
      or cue.text is null
  ) or exists (
    select 1
    from jsonb_to_recordset(coalesce(p_cues, '[]'::jsonb)) as cue(
      "transcriptId" uuid,
      "cueIndex" integer
    )
    group by cue."transcriptId", cue."cueIndex"
    having count(*) > 1
  ) then
    raise exception 'transcription cues are invalid' using errcode = '22023';
  end if;

  -- Every AI publication locks transcript sources before their dependents.
  -- Meeting-notes publication follows the same order, preventing a cycle when
  -- re-transcription races publication against an existing cleaned transcript.
  perform 1
  from public.transcripts transcript
  where transcript.walkthrough_id = p_walkthrough_id
    and transcript.recording_id = p_recording_id
    and transcript.deleted_at is null
  order by transcript.id
  for update;
  update public.transcripts transcript
  set deleted_at = coalesce(transcript.deleted_at, v_now),
      is_current = false,
      superseded_at = coalesce(transcript.superseded_at, v_now),
      updated_at = v_now
  where transcript.walkthrough_id = p_walkthrough_id
    and transcript.recording_id = p_recording_id
    and transcript.deleted_at is null;
  update public.transcript_insights insight
  set is_current = false,
      stale_at = coalesce(insight.stale_at, v_now),
      updated_at = v_now
  where insight.walkthrough_id = p_walkthrough_id
    and insight.recording_id = p_recording_id
    and insight.deleted_at is null;
  update public.action_items item
  set deleted_at = coalesce(item.deleted_at, v_now), updated_at = v_now
  where item.walkthrough_id = p_walkthrough_id
    and exists (
      select 1 from public.transcripts t
      where t.id = item.transcript_id
        and t.walkthrough_id = p_walkthrough_id
        and t.recording_id = p_recording_id
    );
  update public.transcript_cues cue
  set deleted_at = coalesce(cue.deleted_at, v_now), updated_at = v_now
  where cue.walkthrough_id = p_walkthrough_id
    and cue.recording_id = p_recording_id;

  insert into public.transcripts(
    id, owner_id, organization_id, walkthrough_id, recording_id, kind,
    storage_path, generation_job_id, provider, model, provider_profile,
    source_table, source_id, source_hash, source_revision, source_updated_at,
    revision, is_current, stale_at, superseded_at, edited_at, edit_source,
    deleted_at, updated_at
  ) values
    (
      p_raw_transcript_id, p_actor_id, v_organization_id, p_walkthrough_id,
      p_recording_id, 'raw', p_raw_storage_path, p_job_id, p_provider, p_model,
      p_provider_profile, 'audio_recordings', p_recording_id,
      v_context ->> 'sourceHash', v_context ->> 'sourceRevision',
      v_source_updated_at, 1, true, null, null, null, null, null, v_now
    ),
    (
      p_cleaned_transcript_id, p_actor_id, v_organization_id,
      p_walkthrough_id, p_recording_id, 'cleaned', p_cleaned_storage_path,
      p_job_id, p_provider, p_model, p_provider_profile, 'audio_recordings',
      p_recording_id, v_context ->> 'sourceHash',
      v_context ->> 'sourceRevision', v_source_updated_at, 1, true, null,
      null, null, null, null, v_now
    )
  on conflict (id) do update set
    owner_id = excluded.owner_id,
    organization_id = excluded.organization_id,
    storage_path = excluded.storage_path,
    provider = excluded.provider,
    model = excluded.model,
    provider_profile = excluded.provider_profile,
    source_hash = excluded.source_hash,
    source_revision = excluded.source_revision,
    source_updated_at = excluded.source_updated_at,
    revision = 1,
    is_current = true,
    stale_at = null,
    superseded_at = null,
    edited_at = null,
    edit_source = null,
    deleted_at = null,
    updated_at = excluded.updated_at;

  delete from public.transcript_cues cue
  where cue.transcript_id in (p_raw_transcript_id, p_cleaned_transcript_id);
  insert into public.transcript_cues(
    owner_id, organization_id, walkthrough_id, recording_id, transcript_id,
    cue_index, start_ms, end_ms, text, deleted_at, updated_at
  )
  select p_actor_id, v_organization_id, p_walkthrough_id, p_recording_id,
    cue."transcriptId", cue."cueIndex", cue."startMs", cue."endMs",
    cue.text, null, v_now
  from jsonb_to_recordset(coalesce(p_cues, '[]'::jsonb)) as cue(
    "transcriptId" uuid,
    "cueIndex" integer,
    "startMs" integer,
    "endMs" integer,
    text text
  );

  return true;
end;
$$;

revoke all on function public.publish_transcription_job_outputs(
  uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, jsonb
) from public, anon, authenticated;
grant execute on function public.publish_transcription_job_outputs(
  uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, jsonb
) to service_role;

create or replace function public.publish_meeting_notes_job_outputs(
  p_job_id uuid,
  p_attempt_id uuid,
  p_actor_id uuid,
  p_walkthrough_id uuid,
  p_recording_id uuid,
  p_transcript_id uuid,
  p_insight_id uuid,
  p_provider text,
  p_model text,
  p_summary text,
  p_talking_points jsonb,
  p_sections jsonb,
  p_next_steps jsonb,
  p_document_json jsonb,
  p_raw_output jsonb,
  p_source_hash text,
  p_source_revision integer,
  p_provider_profile text,
  p_action_items jsonb
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_context jsonb;
  v_organization_id uuid;
  v_now timestamptz := now();
  v_transcript public.transcripts%rowtype;
begin
  v_context := private.assert_ai_job_output_publication(
    p_job_id, p_attempt_id, p_actor_id, p_walkthrough_id,
    'meeting_notes', 'transcripts', p_transcript_id
  );
  v_organization_id := nullif(v_context ->> 'organizationId', '')::uuid;
  if nullif(v_context ->> 'sourceHash', '') is distinct from p_source_hash
     or nullif(v_context ->> 'sourceRevision', '')
       is distinct from p_source_revision::text then
    raise exception 'meeting notes job source changed during generation'
      using errcode = '55000';
  end if;

  select t.* into v_transcript
  from public.transcripts t
  where t.id = p_transcript_id
    and t.walkthrough_id = p_walkthrough_id
    and t.deleted_at is null
    and t.is_current
    and t.stale_at is null
    and t.superseded_at is null
  for update;
  if not found
     or v_transcript.recording_id is distinct from p_recording_id
     or v_transcript.kind <> 'cleaned'
     or v_transcript.storage_path is null
     or v_transcript.revision <> p_source_revision then
    raise exception 'meeting notes source changed during generation'
      using errcode = '55000';
  end if;
  if p_insight_id is null or p_source_revision < 1
     or nullif(trim(coalesce(p_provider, '')), '') is null
     or nullif(trim(coalesce(p_provider_profile, '')), '') is null
     or p_summary is null
     or jsonb_typeof(coalesce(p_talking_points, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_sections, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_next_steps, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_document_json, '{}'::jsonb)) <> 'object'
     or jsonb_typeof(coalesce(p_action_items, '[]'::jsonb)) <> 'array' then
    raise exception 'meeting notes output is invalid' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.transcript_insights insight
    where insight.id = p_insight_id
      and (
        insight.generation_job_id is distinct from p_job_id
        or insight.walkthrough_id <> p_walkthrough_id
        or insight.source_transcript_id is distinct from p_transcript_id
      )
  ) then
    raise exception 'meeting notes output identity collision'
      using errcode = '23505';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(coalesce(p_action_items, '[]'::jsonb)) as item(
      id uuid, title text, status text
    )
    where item.id is null
      or nullif(trim(coalesce(item.title, '')), '') is null
      or item.status <> 'open'
  ) or exists (
    select 1
    from jsonb_to_recordset(coalesce(p_action_items, '[]'::jsonb)) as item(
      id uuid
    )
    group by item.id
    having count(*) > 1
  ) then
    raise exception 'meeting notes action items are invalid'
      using errcode = '22023';
  end if;
  if exists (
    select 1 from public.action_items existing
    join jsonb_to_recordset(coalesce(p_action_items, '[]'::jsonb)) as item(
      id uuid
    ) on item.id = existing.id
    where existing.transcript_id is distinct from p_transcript_id
  ) then
    raise exception 'meeting notes action item identity collision'
      using errcode = '23505';
  end if;

  update public.transcript_insights insight
  set is_current = false,
      superseded_at = coalesce(insight.superseded_at, v_now),
      updated_at = v_now
  where insight.walkthrough_id = p_walkthrough_id
    and insight.source_transcript_id = p_transcript_id
    and insight.deleted_at is null;
  update public.action_items item
  set deleted_at = coalesce(item.deleted_at, v_now), updated_at = v_now
  where item.walkthrough_id = p_walkthrough_id
    and item.transcript_id = p_transcript_id
    and item.deleted_at is null;

  insert into public.transcript_insights(
    id, owner_id, organization_id, walkthrough_id, recording_id,
    transcript_id, provider, model, summary, talking_points, sections,
    next_steps, document_json, raw_output, generation_job_id,
    source_transcript_id, source_transcript_revision, source_hash,
    provider_profile, is_current, stale_at, superseded_at, deleted_at,
    updated_at
  ) values (
    p_insight_id, p_actor_id, v_organization_id, p_walkthrough_id,
    p_recording_id, p_transcript_id, p_provider, p_model, p_summary,
    coalesce(p_talking_points, '[]'::jsonb),
    coalesce(p_sections, '[]'::jsonb),
    coalesce(p_next_steps, '[]'::jsonb),
    coalesce(p_document_json, '{}'::jsonb),
    coalesce(p_raw_output, '{}'::jsonb), p_job_id, p_transcript_id,
    p_source_revision, p_source_hash, p_provider_profile, true, null, null,
    null, v_now
  )
  on conflict (id) do update set
    owner_id = excluded.owner_id,
    organization_id = excluded.organization_id,
    recording_id = excluded.recording_id,
    provider = excluded.provider,
    model = excluded.model,
    summary = excluded.summary,
    talking_points = excluded.talking_points,
    sections = excluded.sections,
    next_steps = excluded.next_steps,
    document_json = excluded.document_json,
    raw_output = excluded.raw_output,
    source_transcript_revision = excluded.source_transcript_revision,
    source_hash = excluded.source_hash,
    provider_profile = excluded.provider_profile,
    is_current = true,
    stale_at = null,
    superseded_at = null,
    deleted_at = null,
    updated_at = excluded.updated_at;

  insert into public.action_items(
    id, owner_id, organization_id, walkthrough_id, transcript_id, title,
    status, deleted_at, updated_at
  )
  select item.id, p_actor_id, v_organization_id, p_walkthrough_id,
    p_transcript_id, item.title, item.status, null, v_now
  from jsonb_to_recordset(coalesce(p_action_items, '[]'::jsonb)) as item(
    id uuid, title text, status text
  )
  on conflict (id) do update set
    owner_id = excluded.owner_id,
    organization_id = excluded.organization_id,
    title = excluded.title,
    status = excluded.status,
    deleted_at = null,
    updated_at = excluded.updated_at;

  return true;
end;
$$;

revoke all on function public.publish_meeting_notes_job_outputs(
  uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text, jsonb, jsonb,
  jsonb, jsonb, jsonb, text, integer, text, jsonb
) from public, anon, authenticated;
grant execute on function public.publish_meeting_notes_job_outputs(
  uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text, jsonb, jsonb,
  jsonb, jsonb, jsonb, text, integer, text, jsonb
) to service_role;

-- Transcript text bytes are uploaded to a unique revision path before this
-- short transaction. The expected revision is then compared under a row lock;
-- a losing collaborator cannot publish stale cues or repoint the transcript.
create or replace function public.commit_transcript_cue_edit(
  p_actor_id uuid,
  p_walkthrough_id uuid,
  p_transcript_id uuid,
  p_expected_revision integer,
  p_storage_path text,
  p_cues jsonb
)
returns table(revision integer, updated_at timestamptz, storage_path text)
language plpgsql
security definer
set search_path = pg_catalog, public, storage, private, pg_temp
as $$
declare
  v_transcript public.transcripts%rowtype;
  v_organization_id uuid;
  v_now timestamptz := now();
  v_revision integer;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_actor_id is null or p_walkthrough_id is null or p_transcript_id is null
     or p_expected_revision is null or p_expected_revision < 1
     or nullif(trim(coalesce(p_storage_path, '')), '') is null
     or position(
       p_actor_id::text || '/walkthroughs/' || p_walkthrough_id::text
         || '/transcripts/' in p_storage_path
     ) <> 1
     or position(
       '/' || p_transcript_id::text || '/r'
         || (p_expected_revision + 1)::text || '-' in p_storage_path
     ) = 0
     or jsonb_typeof(coalesce(p_cues, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_cues, '[]'::jsonb)) = 0 then
    raise exception 'transcript edit input is invalid' using errcode = '22023';
  end if;

  v_organization_id := private.lock_actor_walkthrough_write_access(
    p_actor_id, p_walkthrough_id
  );
  if not private.user_can_access_pending_walkthrough(
    p_actor_id, p_walkthrough_id
  ) then
    raise exception 'transcript edit authorization failed'
      using errcode = '42501';
  end if;

  select transcript.* into v_transcript
  from public.transcripts transcript
  where transcript.id = p_transcript_id
    and transcript.walkthrough_id = p_walkthrough_id
    and transcript.deleted_at is null
    and transcript.is_current
    and transcript.stale_at is null
    and transcript.superseded_at is null
  for update;
  if not found then
    raise exception 'transcript edit target is unavailable'
      using errcode = '42501';
  end if;
  if v_transcript.revision is distinct from p_expected_revision then
    raise exception 'transcript revision conflict' using errcode = '40001';
  end if;
  if v_transcript.storage_path = p_storage_path
     or exists (
       select 1 from public.transcripts other
       where other.id <> p_transcript_id
         and other.storage_path = p_storage_path
     )
     or not exists (
       select 1 from storage.objects object
       where object.bucket_id = 'walkthrough-assets'
         and object.name = p_storage_path
     ) then
    raise exception 'transcript revision object is invalid'
      using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_cues) as cue(
      "cueIndex" integer,
      "startMs" integer,
      "endMs" integer,
      text text
    )
    where cue."cueIndex" is null
      or cue."startMs" is null
      or cue."endMs" is null
      or cue."cueIndex" < 0
      or cue."startMs" < 0
      or cue."endMs" <= cue."startMs"
      or nullif(trim(coalesce(cue.text, '')), '') is null
  ) or exists (
    select 1
    from jsonb_to_recordset(p_cues) as cue("cueIndex" integer)
    group by cue."cueIndex"
    having count(*) > 1
  ) or (
    select count(distinct cue."cueIndex")
    from jsonb_to_recordset(p_cues) as cue("cueIndex" integer)
  ) <> jsonb_array_length(p_cues) then
    raise exception 'transcript edit cues are invalid' using errcode = '22023';
  end if;

  update public.transcripts transcript
  set storage_path = p_storage_path,
      revision = p_expected_revision + 1,
      edited_at = v_now,
      edit_source = 'user',
      updated_at = v_now
  where transcript.id = p_transcript_id
    and transcript.revision = p_expected_revision
  returning transcript.revision into v_revision;
  if not found then
    raise exception 'transcript revision conflict' using errcode = '40001';
  end if;

  update public.transcript_insights insight
  set is_current = false,
      stale_at = coalesce(insight.stale_at, v_now),
      updated_at = v_now
  where insight.walkthrough_id = p_walkthrough_id
    and (
      insight.source_transcript_id = p_transcript_id
      or insight.transcript_id = p_transcript_id
    )
    and insight.deleted_at is null;
  update public.transcript_cues cue
  set deleted_at = coalesce(cue.deleted_at, v_now), updated_at = v_now
  where cue.walkthrough_id = p_walkthrough_id
    and cue.transcript_id = p_transcript_id
    and cue.deleted_at is null;
  insert into public.transcript_cues(
    owner_id, organization_id, walkthrough_id, recording_id, transcript_id,
    cue_index, start_ms, end_ms, text, deleted_at, updated_at
  )
  select p_actor_id, v_organization_id, p_walkthrough_id,
    v_transcript.recording_id, p_transcript_id, cue."cueIndex",
    cue."startMs", cue."endMs", cue.text, null, v_now
  from jsonb_to_recordset(p_cues) as cue(
    "cueIndex" integer,
    "startMs" integer,
    "endMs" integer,
    text text
  )
  order by cue."cueIndex";

  return query select v_revision, v_now, p_storage_path;
end;
$$;

revoke all on function public.commit_transcript_cue_edit(
  uuid, uuid, uuid, integer, text, jsonb
) from public, anon, authenticated;
grant execute on function public.commit_transcript_cue_edit(
  uuid, uuid, uuid, integer, text, jsonb
) to service_role;

-- Preserve the newest legacy row before making the one-active-note contract
-- enforceable. Soft deletion keeps offline identity and note history intact.
with ranked as (
  select note.id,
    row_number() over (
      partition by note.walkthrough_id, note.node_id
      order by note.updated_at desc, note.created_at desc, note.id desc
    ) as position
  from public.notes note
  where note.deleted_at is null
    and note.node_id is not null
)
update public.notes note
set deleted_at = now(), updated_at = now()
from ranked
where note.id = ranked.id and ranked.position > 1;

with ranked as (
  select note.id,
    row_number() over (
      partition by note.walkthrough_id
      order by note.updated_at desc, note.created_at desc, note.id desc
    ) as position
  from public.notes note
  where note.deleted_at is null
    and note.node_id is null
    and note.floor_id is null
)
update public.notes note
set deleted_at = now(), updated_at = now()
from ranked
where note.id = ranked.id and ranked.position > 1;

create unique index if not exists notes_one_active_node_idx
  on public.notes(walkthrough_id, node_id)
  where deleted_at is null and node_id is not null;
create unique index if not exists notes_one_active_walkthrough_idx
  on public.notes(walkthrough_id)
  where deleted_at is null and node_id is null and floor_id is null;

-- Both node notes and walkthrough notes enter through one short transaction.
-- Actor attribution is set only on insert; collaborator updates do not rewrite
-- the original author, and a soft-deleted note creates a fresh live identity.
create or replace function public.upsert_walkthrough_note_content(
  p_actor_id uuid,
  p_walkthrough_id uuid,
  p_node_id uuid,
  p_text text,
  p_input_kind text,
  p_created_during_recording_id uuid,
  p_client_id text
)
returns table(note_id uuid, updated_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_organization_id uuid;
  v_note_id uuid;
  v_now timestamptz := now();
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_actor_id is null or p_walkthrough_id is null
     or p_text is null or length(p_text) > 1000000
     or p_input_kind not in ('typed', 'freehand')
     or nullif(trim(coalesce(p_client_id, '')), '') is null then
    raise exception 'note input is invalid' using errcode = '22023';
  end if;

  v_organization_id := private.lock_actor_walkthrough_write_access(
    p_actor_id, p_walkthrough_id
  );
  if not private.user_can_access_pending_walkthrough(
    p_actor_id, p_walkthrough_id
  ) then
    raise exception 'note authorization failed' using errcode = '42501';
  end if;
  if p_node_id is not null then
    perform 1 from public.nodes node
    where node.id = p_node_id
      and node.walkthrough_id = p_walkthrough_id
      and node.deleted_at is null
    for share;
    if not found then
      raise exception 'note target is unavailable' using errcode = '42501';
    end if;
  end if;
  if p_created_during_recording_id is not null and not exists (
    select 1 from public.audio_recordings recording
    where recording.id = p_created_during_recording_id
      and recording.walkthrough_id = p_walkthrough_id
      and recording.deleted_at is null
  ) then
    raise exception 'note recording is unavailable' using errcode = '22023';
  end if;

  if p_node_id is not null then
    insert into public.notes as note(
      owner_id, organization_id, walkthrough_id, floor_id, node_id,
      client_id, version, input_kind, text, created_during_recording_id,
      updated_at
    ) values (
      p_actor_id, v_organization_id, p_walkthrough_id, null, p_node_id,
      p_client_id, 1, p_input_kind, p_text,
      p_created_during_recording_id, v_now
    )
    on conflict (walkthrough_id, node_id)
      where deleted_at is null and node_id is not null
    do update set
      text = excluded.text,
      input_kind = excluded.input_kind,
      created_during_recording_id = coalesce(
        excluded.created_during_recording_id,
        note.created_during_recording_id
      ),
      version = note.version + 1,
      updated_at = v_now
    returning note.id into v_note_id;
  else
    insert into public.notes as note(
      owner_id, organization_id, walkthrough_id, floor_id, node_id,
      client_id, version, input_kind, text, created_during_recording_id,
      updated_at
    ) values (
      p_actor_id, v_organization_id, p_walkthrough_id, null, null,
      p_client_id, 1, p_input_kind, p_text,
      p_created_during_recording_id, v_now
    )
    on conflict (walkthrough_id)
      where deleted_at is null and node_id is null and floor_id is null
    do update set
      text = excluded.text,
      input_kind = excluded.input_kind,
      created_during_recording_id = coalesce(
        excluded.created_during_recording_id,
        note.created_during_recording_id
      ),
      version = note.version + 1,
      updated_at = v_now
    returning note.id into v_note_id;
  end if;

  return query select v_note_id, v_now;
end;
$$;

revoke all on function public.upsert_walkthrough_note_content(
  uuid, uuid, uuid, text, text, uuid, text
) from public, anon, authenticated;
grant execute on function public.upsert_walkthrough_note_content(
  uuid, uuid, uuid, text, text, uuid, text
) to service_role;

-- A child row's owner_id is actor attribution. It is not an authorization
-- grant. Interactive inserts remain actor-attributed; updates may be made by
-- any current workspace writer without rewriting attribution.
create or replace function private.enforce_row_owner_can_write_walkthrough()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_organization_id uuid;
  v_trusted boolean := private.is_trusted_audio_server_request();
begin
  if tg_op = 'UPDATE'
     and not v_trusted
     and (
       new.owner_id is distinct from old.owner_id
       or new.walkthrough_id is distinct from old.walkthrough_id
     ) then
    raise exception 'child row identity is immutable' using errcode = '42501';
  end if;

  if new.walkthrough_id is null then
    return new;
  end if;

  select w.organization_id into v_organization_id
  from public.walkthroughs w
  where w.id = new.walkthrough_id;
  if not found then
    raise exception 'parent walkthrough does not exist' using errcode = '23503';
  end if;
  new.organization_id := v_organization_id;

  if v_trusted then
    return new;
  end if;
  if exists (
    select 1 from private.walkthrough_upload_scaffolds pending
    where pending.walkthrough_id = new.walkthrough_id
      and pending.status = 'pending'
  ) then
    raise exception 'pending upload scaffold is server-managed'
      using errcode = '42501';
  end if;
  if v_actor_id is null
     or not private.user_can_write_walkthrough(v_actor_id, new.walkthrough_id) then
    raise exception 'actor cannot write parent walkthrough' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if new.owner_id is distinct from v_actor_id then
      raise exception 'child row owner must match actor' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_row_owner_can_write_walkthrough()
  from public, anon, authenticated;

-- AI state is walkthrough-scoped too; historical job ownership cannot keep a
-- removed organization creator inside the workspace.
drop policy if exists ai_jobs_owner_or_org_all on public.ai_jobs;
create policy ai_jobs_walkthrough_writer_all on public.ai_jobs
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists ai_job_attempts_owner_or_org_all on public.ai_job_attempts;
create policy ai_job_attempts_walkthrough_writer_all on public.ai_job_attempts
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop trigger if exists enforce_row_owner_can_write_walkthrough on public.ai_jobs;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.ai_jobs
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.ai_job_attempts;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.ai_job_attempts
  for each row execute function private.enforce_row_owner_can_write_walkthrough();

-- Canonicalize organization metadata. Migration execution is trusted, so the
-- same trigger can repair legacy attribution without granting clients a scope
-- change primitive.
do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'floors', 'floor_assets', 'node_types', 'nodes', 'notes', 'note_links',
    'media_assets', 'audio_recordings', 'audio_ranges', 'transcripts',
    'action_items', 'movement_paths', 'annotations', 'transcript_cues',
    'transcript_insights', 'tts_assets', 'ai_jobs', 'ai_job_attempts'
  ] loop
    execute format(
      'update public.%I r set organization_id = w.organization_id from public.walkthroughs w where w.id = r.walkthrough_id and r.organization_id is distinct from w.organization_id',
      v_table
    );
  end loop;
end;
$$;

-- Supabase Storage upserts evaluate INSERT, SELECT, and UPDATE policies. An
-- active collaborator may replace an exact referenced object even when the
-- immutable path prefix belongs to the actor who originally uploaded it.
-- KAL-321's two audio capability namespaces remain server-only.
drop policy if exists walkthrough_assets_owner_insert on storage.objects;
create policy walkthrough_assets_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'walkthrough-assets'
    and not (
      'recording-uploads' = any(storage.foldername(name))
      or 'recordings' = any(storage.foldername(name))
    )
    and (
      private.current_user_can_write_walkthrough_storage_object(name)
      or (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and private.current_user_can_write_unreferenced_storage_object(name)
      )
    )
  );

drop policy if exists walkthrough_assets_owner_select on storage.objects;
create policy walkthrough_assets_owner_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (
      private.current_user_can_read_walkthrough_storage_object(name)
      or private.current_user_can_read_unreferenced_storage_object(name)
    )
  );

drop policy if exists walkthrough_assets_shared_select on storage.objects;
create policy walkthrough_assets_shared_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and private.current_user_can_read_walkthrough_storage_object(name)
  );

drop policy if exists walkthrough_assets_owner_delete on storage.objects;
create policy walkthrough_assets_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and not (
      'recording-uploads' = any(storage.foldername(name))
      or 'recordings' = any(storage.foldername(name))
    )
    and (
      private.current_user_can_write_walkthrough_storage_object(name)
      or (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and private.current_user_can_write_unreferenced_storage_object(name)
      )
    )
  );

drop policy if exists walkthrough_assets_collaborator_update on storage.objects;
create policy walkthrough_assets_collaborator_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and not (
      'recording-uploads' = any(storage.foldername(name))
      or 'recordings' = any(storage.foldername(name))
    )
    and (
      private.current_user_can_write_walkthrough_storage_object(name)
      or (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and private.current_user_can_write_unreferenced_storage_object(name)
      )
    )
  )
  with check (
    bucket_id = 'walkthrough-assets'
    and not (
      'recording-uploads' = any(storage.foldername(name))
      or 'recordings' = any(storage.foldername(name))
    )
    and (
      private.current_user_can_write_walkthrough_storage_object(name)
      or (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and private.current_user_can_write_unreferenced_storage_object(name)
      )
    )
  );

grant select, insert, update, delete on storage.objects to authenticated;

commit;
