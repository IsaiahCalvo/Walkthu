-- KAL-187: make node, note, and annotation authorization a database
-- invariant. Storage objects cannot be deleted transactionally with Postgres,
-- so node deletion records exact object paths in a durable private queue in
-- the same transaction as every row tombstone.

-- This short-lived marker is writable only from the security-definer delete
-- RPC. It prevents an authenticated direct UPDATE from setting deleted_at and
-- bypassing dependent tombstones or Storage cleanup.
create table private.node_deletion_context (
  transaction_id bigint not null,
  node_id uuid not null,
  actor_id uuid not null,
  primary key (transaction_id, node_id, actor_id)
);

revoke all on table private.node_deletion_context
  from public, anon, authenticated, service_role;

create or replace function private.user_can_write_walkthrough(
  p_user_id uuid,
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = ''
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
          (
            w.organization_id is null
            and w.owner_id = p_user_id
          )
          or (
            w.organization_id is not null
            and exists (
              select 1
              from public.organization_members m
              where m.organization_id = w.organization_id
                and m.user_id = p_user_id
                and m.status = 'active'
            )
          )
        )
    );
$$;

revoke all on function private.user_can_write_walkthrough(uuid, uuid)
  from public, anon, authenticated;

create or replace function private.enforce_node_tenant_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_parent_owner_id uuid;
  v_organization_id uuid;
begin
  select w.owner_id, w.organization_id
    into v_parent_owner_id, v_organization_id
  from public.walkthroughs w
  where w.id = new.walkthrough_id
    and w.deleted_at is null;

  if not found then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' and v_actor_id is not null
    and new.owner_id is distinct from v_actor_id then
    raise exception 'node owner must be the current actor' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' then
    if new.owner_id is distinct from old.owner_id
      or new.walkthrough_id is distinct from old.walkthrough_id
      or new.organization_id is distinct from old.organization_id then
      raise exception 'node identity is immutable' using errcode = '42501';
    end if;

    if old.deleted_at is not null
      and new.deleted_at is distinct from old.deleted_at then
      raise exception 'node tombstones are immutable' using errcode = '42501';
    end if;

    if old.deleted_at is null
      and new.deleted_at is not null
      and v_actor_id is not null
      and not exists (
        select 1
        from private.node_deletion_context c
        where c.transaction_id = txid_current()
          and c.node_id = new.id
          and c.actor_id = v_actor_id
      ) then
      raise exception 'node deletion must use the cleanup boundary' using errcode = '42501';
    end if;
  end if;

  if new.organization_id is distinct from v_organization_id then
    raise exception 'node tenant does not match walkthrough' using errcode = '42501';
  end if;

  if v_actor_id is not null
    and not private.user_can_write_walkthrough(v_actor_id, new.walkthrough_id) then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;

  -- Tombstoning must remain possible after a referenced floor or node type is
  -- retired. Identity, tenant, actor, and cleanup-boundary checks above still
  -- apply; active-parent checks below apply only to active rows.
  if new.deleted_at is not null then
    return new;
  end if;

  if not exists (
    select 1
    from public.floors f
    where f.id = new.floor_id
      and f.walkthrough_id = new.walkthrough_id
      and f.organization_id is not distinct from v_organization_id
      and f.deleted_at is null
  ) then
    raise exception 'floor unavailable' using errcode = '23503';
  end if;

  if new.node_type_id is not null and not exists (
    select 1
    from public.node_types nt
    where nt.id = new.node_type_id
      and nt.deleted_at is null
      and (nt.walkthrough_id is null or nt.walkthrough_id = new.walkthrough_id)
      and (
        (
          v_organization_id is null
          and nt.organization_id is null
          and nt.owner_id = v_parent_owner_id
        )
        or (
          v_organization_id is not null
          and nt.organization_id = v_organization_id
        )
      )
  ) then
    raise exception 'node type unavailable' using errcode = '23503';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_note_tenant_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_organization_id uuid;
begin
  select w.organization_id
    into v_organization_id
  from public.walkthroughs w
  where w.id = new.walkthrough_id
    and w.deleted_at is null;

  if not found then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' and v_actor_id is not null
    and new.owner_id is distinct from v_actor_id then
    raise exception 'note owner must be the current actor' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' then
    if new.owner_id is distinct from old.owner_id
      or new.walkthrough_id is distinct from old.walkthrough_id
      or new.organization_id is distinct from old.organization_id then
      raise exception 'note identity is immutable' using errcode = '42501';
    end if;
  end if;

  if new.organization_id is distinct from v_organization_id then
    raise exception 'note tenant does not match walkthrough' using errcode = '42501';
  end if;

  if v_actor_id is not null
    and not private.user_can_write_walkthrough(v_actor_id, new.walkthrough_id) then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;

  if new.deleted_at is not null then
    return new;
  end if;

  if new.floor_id is not null and not exists (
    select 1
    from public.floors f
    where f.id = new.floor_id
      and f.walkthrough_id = new.walkthrough_id
      and f.organization_id is not distinct from v_organization_id
      and f.deleted_at is null
  ) then
    raise exception 'floor unavailable' using errcode = '23503';
  end if;

  if new.node_id is not null and not exists (
    select 1
    from public.nodes n
    where n.id = new.node_id
      and n.walkthrough_id = new.walkthrough_id
      and n.deleted_at is null
  ) then
    raise exception 'node unavailable' using errcode = '23503';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_annotation_tenant_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_organization_id uuid;
begin
  select w.organization_id
    into v_organization_id
  from public.walkthroughs w
  where w.id = new.walkthrough_id
    and w.deleted_at is null;

  if not found then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' and v_actor_id is not null
    and new.owner_id is distinct from v_actor_id then
    raise exception 'annotation owner must be the current actor' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' then
    if new.owner_id is distinct from old.owner_id
      or new.walkthrough_id is distinct from old.walkthrough_id
      or new.organization_id is distinct from old.organization_id then
      raise exception 'annotation identity is immutable' using errcode = '42501';
    end if;
  end if;

  if new.organization_id is distinct from v_organization_id then
    raise exception 'annotation tenant does not match walkthrough' using errcode = '42501';
  end if;

  if v_actor_id is not null
    and not private.user_can_write_walkthrough(v_actor_id, new.walkthrough_id) then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;

  if new.deleted_at is not null then
    return new;
  end if;

  if new.floor_id is not null and not exists (
    select 1
    from public.floors f
    where f.id = new.floor_id
      and f.walkthrough_id = new.walkthrough_id
      and f.organization_id is not distinct from v_organization_id
      and f.deleted_at is null
  ) then
    raise exception 'floor unavailable' using errcode = '23503';
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_node_tenant_integrity()
  from public, anon, authenticated;
revoke all on function private.enforce_note_tenant_integrity()
  from public, anon, authenticated;
revoke all on function private.enforce_annotation_tenant_integrity()
  from public, anon, authenticated;

drop trigger if exists enforce_node_tenant_integrity on public.nodes;
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.nodes;
create trigger enforce_node_tenant_integrity
  before insert or update on public.nodes
  for each row execute function private.enforce_node_tenant_integrity();

drop trigger if exists enforce_note_tenant_integrity on public.notes;
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.notes;
create trigger enforce_note_tenant_integrity
  before insert or update on public.notes
  for each row execute function private.enforce_note_tenant_integrity();

drop trigger if exists enforce_annotation_tenant_integrity on public.annotations;
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.annotations;
create trigger enforce_annotation_tenant_integrity
  before insert or update on public.annotations
  for each row execute function private.enforce_annotation_tenant_integrity();

-- Reinstall the mutable-child policies explicitly so this migration does not
-- depend on a legacy policy body. The helper derives the actor from auth.uid()
-- and requires active membership for organization walkthroughs.
drop policy if exists nodes_owner_all on public.nodes;
drop policy if exists nodes_owner_or_org_all on public.nodes;
create policy nodes_owner_or_org_all on public.nodes
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists notes_owner_all on public.notes;
drop policy if exists notes_owner_or_org_all on public.notes;
create policy notes_owner_or_org_all on public.notes
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists annotations_owner_select on public.annotations;
drop policy if exists annotations_owner_insert on public.annotations;
drop policy if exists annotations_owner_update on public.annotations;
drop policy if exists annotations_owner_or_org_all on public.annotations;
create policy annotations_owner_or_org_all on public.annotations
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

-- Direct hard deletion would bypass tombstones and Storage cleanup. Interactive
-- node deletion is exposed only through delete_node_with_cleanup below.
revoke delete on public.nodes from public, anon, authenticated;

create or replace function public.create_node_with_auto_name(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_client_id text,
  p_page_index integer,
  p_x_pct numeric,
  p_y_pct numeric,
  p_node_type_id uuid default null
)
returns table (
  id uuid,
  title text,
  page_index integer,
  x_pct numeric,
  y_pct numeric,
  floor_id uuid,
  walkthrough_id uuid,
  node_type_id uuid,
  updated_at timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_count integer;
  v_title text;
  v_inserted public.nodes%rowtype;
  v_organization_id uuid;
begin
  v_actor_id := (select auth.uid());

  if v_actor_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select w.organization_id
    into v_organization_id
  from public.walkthroughs w
  where w.id = p_walkthrough_id
    and w.deleted_at is null;

  if not found
    or not private.current_user_can_write_walkthrough(p_walkthrough_id) then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.floors f
    where f.id = p_floor_id
      and f.walkthrough_id = p_walkthrough_id
      and f.organization_id is not distinct from v_organization_id
      and f.deleted_at is null
  ) then
    raise exception 'floor unavailable' using errcode = '23503';
  end if;

  if p_node_type_id is not null and not exists (
    select 1
    from public.node_types nt
    where nt.id = p_node_type_id
      and nt.deleted_at is null
      and (nt.walkthrough_id is null or nt.walkthrough_id = p_walkthrough_id)
      and (
        (
          v_organization_id is null
          and nt.organization_id is null
          and nt.owner_id = v_actor_id
        )
        or (
          v_organization_id is not null
          and nt.organization_id = v_organization_id
        )
      )
  ) then
    raise exception 'node type unavailable' using errcode = '23503';
  end if;

  select count(*) + 1
    into v_count
  from public.nodes n
  where n.walkthrough_id = p_walkthrough_id
    and n.deleted_at is null;

  v_title := 'Node ' || v_count::text;

  insert into public.nodes as n (
    owner_id,
    organization_id,
    walkthrough_id,
    floor_id,
    node_type_id,
    client_id,
    title,
    page_index,
    x_pct,
    y_pct
  )
  values (
    v_actor_id,
    v_organization_id,
    p_walkthrough_id,
    p_floor_id,
    p_node_type_id,
    p_client_id,
    v_title,
    p_page_index,
    p_x_pct,
    p_y_pct
  )
  returning n.* into v_inserted;

  return query
  select
    v_inserted.id,
    v_inserted.title,
    v_inserted.page_index,
    v_inserted.x_pct,
    v_inserted.y_pct,
    v_inserted.floor_id,
    v_inserted.walkthrough_id,
    v_inserted.node_type_id,
    v_inserted.updated_at;
end;
$$;

-- Preserve old clients during rollout, but treat their owner argument only as
-- an assertion about the authenticated actor.
create or replace function public.create_node_with_auto_name(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_owner_id uuid,
  p_client_id text,
  p_page_index integer,
  p_x_pct numeric,
  p_y_pct numeric,
  p_node_type_id uuid default null
)
returns table (
  id uuid,
  title text,
  page_index integer,
  x_pct numeric,
  y_pct numeric,
  floor_id uuid,
  walkthrough_id uuid,
  node_type_id uuid,
  updated_at timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_owner_id is distinct from (select auth.uid()) then
    raise exception 'owner does not match authenticated actor' using errcode = '42501';
  end if;

  return query
  select * from public.create_node_with_auto_name(
    p_walkthrough_id,
    p_floor_id,
    p_client_id,
    p_page_index,
    p_x_pct,
    p_y_pct,
    p_node_type_id
  );
end;
$$;

revoke all on function public.create_node_with_auto_name(
  uuid, uuid, text, integer, numeric, numeric, uuid
) from public, anon;
grant execute on function public.create_node_with_auto_name(
  uuid, uuid, text, integer, numeric, numeric, uuid
) to authenticated;

revoke all on function public.create_node_with_auto_name(
  uuid, uuid, uuid, text, integer, numeric, numeric, uuid
) from public, anon;
grant execute on function public.create_node_with_auto_name(
  uuid, uuid, uuid, text, integer, numeric, numeric, uuid
) to authenticated;

create table private.node_storage_cleanup_jobs (
  id uuid primary key default gen_random_uuid(),
  node_id uuid not null,
  walkthrough_id uuid not null,
  -- Keep cleanup durable even if the requesting account is later removed.
  requested_by uuid not null,
  source_table text not null check (source_table in ('notes', 'media_assets')),
  source_id uuid not null,
  bucket_id text not null,
  storage_path text not null check (length(trim(storage_path)) > 0),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'completed')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  lease_expires_at timestamptz,
  worker_id text,
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint node_storage_cleanup_jobs_source_path_key
    unique (source_table, source_id, bucket_id, storage_path)
);

create index node_storage_cleanup_jobs_runnable_idx
  on private.node_storage_cleanup_jobs (available_at, created_at)
  where status = 'pending';

create index node_storage_cleanup_jobs_processing_lease_idx
  on private.node_storage_cleanup_jobs (lease_expires_at, created_at)
  where status = 'processing';

revoke all on table private.node_storage_cleanup_jobs
  from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, update on table private.node_storage_cleanup_jobs to service_role;

create or replace function public.delete_node_with_cleanup(p_node_id uuid)
returns table (
  job_id uuid,
  bucket_id text,
  storage_path text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_node public.nodes%rowtype;
  v_deleted_at timestamptz := now();
begin
  if v_actor_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select n.*
    into v_node
  from public.nodes n
  where n.id = p_node_id
    and n.deleted_at is null
  for update;

  if not found
    or v_node.owner_id is distinct from v_actor_id
    or not private.user_can_write_walkthrough(v_actor_id, v_node.walkthrough_id) then
    raise exception 'node deletion unavailable' using errcode = '42501';
  end if;

  if exists (
    select 1
    from (
      select n.drawing_path as storage_path, n.owner_id
      from public.notes n
      where n.node_id = v_node.id
        and n.walkthrough_id = v_node.walkthrough_id
        and nullif(trim(n.drawing_path), '') is not null
      union all
      select m.storage_path, m.owner_id
      from public.media_assets m
      where m.node_id = v_node.id
        and m.walkthrough_id = v_node.walkthrough_id
        and nullif(trim(m.storage_path), '') is not null
    ) stored_paths
    where not (
      stored_paths.storage_path like
        stored_paths.owner_id::text || '/walkthroughs/' ||
          v_node.walkthrough_id::text || '/%'
      or stored_paths.storage_path like
        stored_paths.owner_id::text || '/' ||
          v_node.walkthrough_id::text || '/%'
    )
  ) then
    raise exception 'invalid node Storage path' using errcode = '22023';
  end if;

  insert into private.node_deletion_context (
    transaction_id,
    node_id,
    actor_id
  ) values (
    txid_current(),
    v_node.id,
    v_actor_id
  );

  insert into private.node_storage_cleanup_jobs (
    node_id,
    walkthrough_id,
    requested_by,
    source_table,
    source_id,
    bucket_id,
    storage_path
  )
  select
    v_node.id,
    v_node.walkthrough_id,
    v_actor_id,
    paths.source_table,
    paths.source_id,
    'walkthrough-assets',
    paths.storage_path
  from (
    select
      'notes'::text as source_table,
      n.id as source_id,
      n.drawing_path as storage_path
    from public.notes n
    where n.node_id = v_node.id
      and n.walkthrough_id = v_node.walkthrough_id
      and nullif(trim(n.drawing_path), '') is not null
      and (
        n.drawing_path like
          n.owner_id::text || '/walkthroughs/' || v_node.walkthrough_id::text || '/%'
        or n.drawing_path like
          n.owner_id::text || '/' || v_node.walkthrough_id::text || '/%'
      )
    union all
    select 'media_assets'::text, m.id, m.storage_path
    from public.media_assets m
    where m.node_id = v_node.id
      and m.walkthrough_id = v_node.walkthrough_id
      and nullif(trim(m.storage_path), '') is not null
      and (
        m.storage_path like
          m.owner_id::text || '/walkthroughs/' || v_node.walkthrough_id::text || '/%'
        or m.storage_path like
          m.owner_id::text || '/' || v_node.walkthrough_id::text || '/%'
      )
  ) paths
  on conflict on constraint node_storage_cleanup_jobs_source_path_key
  do update set
    status = 'pending',
    available_at = least(
      private.node_storage_cleanup_jobs.available_at,
      excluded.available_at
    ),
    lease_expires_at = null,
    worker_id = null,
    last_error_code = null,
    updated_at = now(),
    completed_at = null;

  update public.note_links l
  set deleted_at = coalesce(l.deleted_at, v_deleted_at)
  where l.walkthrough_id = v_node.walkthrough_id
    and l.deleted_at is null
    and (
      l.node_id = v_node.id
      or l.note_id in (
        select n.id
        from public.notes n
        where n.node_id = v_node.id
          and n.walkthrough_id = v_node.walkthrough_id
      )
    );

  update public.audio_ranges r
  set deleted_at = coalesce(r.deleted_at, v_deleted_at)
  where r.walkthrough_id = v_node.walkthrough_id
    and r.deleted_at is null
    and (
      r.node_id = v_node.id
      or r.media_asset_id in (
        select m.id
        from public.media_assets m
        where m.node_id = v_node.id
          and m.walkthrough_id = v_node.walkthrough_id
      )
    );

  update public.notes n
  set deleted_at = coalesce(n.deleted_at, v_deleted_at)
  where n.node_id = v_node.id
    and n.walkthrough_id = v_node.walkthrough_id
    and n.deleted_at is null;

  update public.media_assets m
  set deleted_at = coalesce(m.deleted_at, v_deleted_at)
  where m.node_id = v_node.id
    and m.walkthrough_id = v_node.walkthrough_id
    and m.deleted_at is null;

  update public.nodes n
  set deleted_at = coalesce(n.deleted_at, v_deleted_at)
  where n.id = v_node.id
    and n.deleted_at is null;

  delete from private.node_deletion_context c
  where c.transaction_id = txid_current()
    and c.node_id = v_node.id
    and c.actor_id = v_actor_id;

  return query
  select q.id, q.bucket_id, q.storage_path
  from private.node_storage_cleanup_jobs q
  where q.node_id = v_node.id
    and q.status = 'pending'
  order by q.created_at, q.id;
end;
$$;

revoke all on function public.delete_node_with_cleanup(uuid)
  from public, anon;
grant execute on function public.delete_node_with_cleanup(uuid) to authenticated;

create or replace function public.claim_node_storage_cleanup_jobs(
  p_worker_id text,
  p_job_ids uuid[] default null,
  p_limit integer default 50,
  p_lease_seconds integer default 300
)
returns table (
  id uuid,
  bucket_id text,
  storage_path text
)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if nullif(trim(coalesce(p_worker_id, '')), '') is null then
    raise exception 'worker id is required' using errcode = '22023';
  end if;

  return query
  with candidates as (
    select q.id
    from private.node_storage_cleanup_jobs q
    where (p_job_ids is null or q.id = any(p_job_ids))
      and q.available_at <= now()
      and (
        q.status = 'pending'
        or (
          q.status = 'processing'
          and q.lease_expires_at <= now()
        )
      )
    order by q.available_at, q.created_at, q.id
    for update skip locked
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  ),
  claimed as (
    update private.node_storage_cleanup_jobs q
    set
      status = 'processing',
      attempts = q.attempts + 1,
      lease_expires_at = now() + make_interval(
        secs => least(greatest(coalesce(p_lease_seconds, 300), 30), 3600)
      ),
      worker_id = p_worker_id,
      last_error_code = null,
      updated_at = now()
    from candidates c
    where q.id = c.id
    returning q.id, q.bucket_id, q.storage_path
  )
  select c.id, c.bucket_id, c.storage_path
  from claimed c;
end;
$$;

create or replace function public.complete_node_storage_cleanup_jobs(
  p_job_ids uuid[],
  p_worker_id text
)
returns table (job_id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  return query
  update private.node_storage_cleanup_jobs q
  set
    status = 'completed',
    lease_expires_at = null,
    worker_id = null,
    last_error_code = null,
    updated_at = now(),
    completed_at = now()
  where q.id = any(coalesce(p_job_ids, '{}'::uuid[]))
    and q.status = 'processing'
    and q.worker_id = p_worker_id
  returning q.id;
end;
$$;

create or replace function public.retry_node_storage_cleanup_jobs(
  p_job_ids uuid[],
  p_worker_id text,
  p_error_code text
)
returns table (job_id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  return query
  update private.node_storage_cleanup_jobs q
  set
    status = 'pending',
    available_at = now() + make_interval(
      secs => least(
        power(2, least(greatest(q.attempts, 1), 12))::integer,
        3600
      )
    ),
    lease_expires_at = null,
    worker_id = null,
    last_error_code = left(coalesce(p_error_code, 'cleanup_failed'), 80),
    updated_at = now(),
    completed_at = null
  where q.id = any(coalesce(p_job_ids, '{}'::uuid[]))
    and q.status = 'processing'
    and q.worker_id = p_worker_id
  returning q.id;
end;
$$;

revoke all on function public.claim_node_storage_cleanup_jobs(
  text, uuid[], integer, integer
) from public, anon, authenticated;
revoke all on function public.complete_node_storage_cleanup_jobs(uuid[], text)
  from public, anon, authenticated;
revoke all on function public.retry_node_storage_cleanup_jobs(uuid[], text, text)
  from public, anon, authenticated;

grant execute on function public.claim_node_storage_cleanup_jobs(
  text, uuid[], integer, integer
) to service_role;
grant execute on function public.complete_node_storage_cleanup_jobs(uuid[], text)
  to service_role;
grant execute on function public.retry_node_storage_cleanup_jobs(uuid[], text, text)
  to service_role;
