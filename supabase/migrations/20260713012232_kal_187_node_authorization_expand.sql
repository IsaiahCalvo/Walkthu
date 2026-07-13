-- KAL-187 expand phase.
--
-- This migration is deliberately backward compatible with the server version
-- that predates delete_node_with_cleanup. A legacy-compatible direct tombstone
-- still invokes the same transactional cascade and durable cleanup queue. Ship
-- the new server code after this migration. The later enforcement phase lives
-- in supabase/contract and is never applied by a normal `supabase db push`.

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

-- Public path columns are application read models, not cleanup authority. The
-- private registry captures a path only after exact source/tenant validation,
-- makes it globally unique within the bucket, and never retargets it.
create table private.node_storage_objects (
  id uuid primary key default gen_random_uuid(),
  source_table text not null check (source_table in ('notes', 'media_assets')),
  source_id uuid not null,
  owner_id uuid not null,
  walkthrough_id uuid not null,
  node_id uuid,
  bucket_id text not null default 'walkthrough-assets'
    check (bucket_id = 'walkthrough-assets'),
  storage_path text not null check (length(trim(storage_path)) > 0),
  state text not null default 'active'
    check (state in ('active', 'queued', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint node_storage_objects_source_key unique (source_table, source_id),
  constraint node_storage_objects_bucket_path_key unique (bucket_id, storage_path)
);

create index node_storage_objects_node_idx
  on private.node_storage_objects (node_id, source_table, source_id)
  where node_id is not null;

revoke all on table private.node_storage_objects
  from public, anon, authenticated, service_role;

create table private.node_storage_cleanup_jobs (
  id uuid primary key default gen_random_uuid(),
  storage_object_id uuid not null
    references private.node_storage_objects(id) on delete restrict,
  node_id uuid,
  walkthrough_id uuid not null,
  requested_by uuid not null,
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
  constraint node_storage_cleanup_jobs_object_key unique (storage_object_id)
);

create index node_storage_cleanup_jobs_runnable_idx
  on private.node_storage_cleanup_jobs (available_at, created_at)
  where status = 'pending';

create index node_storage_cleanup_jobs_processing_lease_idx
  on private.node_storage_cleanup_jobs (lease_expires_at, created_at)
  where status = 'processing';

revoke all on table private.node_storage_cleanup_jobs
  from public, anon, authenticated, service_role;
grant usage on schema private to service_role;

create or replace function private.is_canonical_node_storage_path(
  p_source_table text,
  p_source_id uuid,
  p_owner_id uuid,
  p_walkthrough_id uuid,
  p_node_id uuid,
  p_storage_path text
)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_owner_prefix text := p_owner_id::text || '/walkthroughs/' ||
    p_walkthrough_id::text || '/';
  v_source_file text := p_source_id::text || '\.[a-z0-9]{1,10}';
begin
  if p_source_table not in ('notes', 'media_assets')
    or p_source_id is null
    or p_owner_id is null
    or p_walkthrough_id is null
    or nullif(trim(coalesce(p_storage_path, '')), '') is null
    or p_storage_path <> lower(p_storage_path)
    or p_storage_path like '%..%'
    or p_storage_path like '%//%'
  then
    return false;
  end if;

  if p_source_table = 'notes' then
    if p_node_id is not null then
      return p_storage_path ~ (
        '^' || v_owner_prefix || 'nodes/' || p_node_id::text ||
        '/drawings/' || v_source_file || '$'
      );
    end if;

    return p_storage_path ~ (
      '^' || v_owner_prefix || 'notes/' || v_source_file || '$'
    );
  end if;

  if p_node_id is not null and p_storage_path ~ (
    '^' || v_owner_prefix || 'nodes/' || p_node_id::text ||
    '/(media|audio)/' || v_source_file || '$'
  ) then
    return true;
  end if;

  -- Mobile capture uses a walkthrough-level media directory even when the
  -- resulting row is attached to a node. The source UUID still makes the path
  -- exact and non-shareable.
  if p_storage_path ~ (
    '^' || v_owner_prefix || 'media/' || v_source_file || '$'
  ) then
    return true;
  end if;

  return p_node_id is null and p_storage_path ~ (
    '^' || v_owner_prefix || 'global-media/' || v_source_file || '$'
  );
end;
$$;

revoke all on function private.is_canonical_node_storage_path(
  text, uuid, uuid, uuid, uuid, text
) from public, anon, authenticated;

create or replace function private.storage_path_has_active_reference(
  p_bucket_id text,
  p_storage_path text,
  p_ignored_source_table text default null,
  p_ignored_source_id uuid default null
)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select p_bucket_id = 'walkthrough-assets' and (
    exists (
      select 1 from public.notes n
      where n.deleted_at is null
        and n.drawing_path = p_storage_path
        and not (
          p_ignored_source_table = 'notes'
          and n.id = p_ignored_source_id
        )
    )
    or exists (
      select 1 from public.media_assets m
      where m.deleted_at is null
        and m.storage_path = p_storage_path
        and not (
          p_ignored_source_table = 'media_assets'
          and m.id = p_ignored_source_id
        )
    )
    or exists (
      select 1 from public.floor_assets f
      where f.deleted_at is null and f.storage_path = p_storage_path
    )
    or exists (
      select 1 from public.audio_recordings r
      where r.deleted_at is null and r.storage_path = p_storage_path
    )
    or exists (
      select 1 from public.transcripts t
      where t.deleted_at is null and t.storage_path = p_storage_path
    )
    or exists (
      select 1 from public.movement_paths p
      where p.deleted_at is null and p.path_storage_path = p_storage_path
    )
    or exists (
      select 1 from public.tts_assets t
      where t.deleted_at is null and t.storage_path = p_storage_path
    )
    or exists (
      select 1 from public.node_types nt
      where nt.deleted_at is null and nt.icon_storage_path = p_storage_path
    )
  );
$$;

revoke all on function private.storage_path_has_active_reference(
  text, text, text, uuid
) from public, anon, authenticated;

create or replace function private.enqueue_node_storage_cleanup(
  p_source_table text,
  p_source_id uuid,
  p_requested_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_object private.node_storage_objects%rowtype;
  v_job_id uuid;
begin
  select o.*
    into v_object
  from private.node_storage_objects o
  where o.source_table = p_source_table
    and o.source_id = p_source_id
  for update;

  if not found then
    raise exception 'Storage source is not registered' using errcode = '23503';
  end if;

  if private.storage_path_has_active_reference(
    v_object.bucket_id,
    v_object.storage_path,
    v_object.source_table,
    v_object.source_id
  ) then
    raise exception 'Storage path is still active' using errcode = '55000';
  end if;

  insert into private.node_storage_cleanup_jobs as q (
    storage_object_id,
    node_id,
    walkthrough_id,
    requested_by
  ) values (
    v_object.id,
    v_object.node_id,
    v_object.walkthrough_id,
    p_requested_by
  )
  on conflict on constraint node_storage_cleanup_jobs_object_key
  do update set
    status = 'pending',
    available_at = least(q.available_at, excluded.available_at),
    lease_expires_at = null,
    worker_id = null,
    last_error_code = null,
    updated_at = now(),
    completed_at = null
  returning q.id into v_job_id;

  update private.node_storage_objects o
  set state = 'queued', updated_at = now()
  where o.id = v_object.id;

  return v_job_id;
end;
$$;

revoke all on function private.enqueue_node_storage_cleanup(text, uuid, uuid)
  from public, anon, authenticated, service_role;

-- Snapshot every existing source only when its path can be independently
-- reconstructed from immutable row identity. The migration aborts rather than
-- blessing an arbitrary legacy path with service-role deletion authority.
insert into private.node_storage_objects (
  source_table,
  source_id,
  owner_id,
  walkthrough_id,
  node_id,
  storage_path
)
select
  'notes', n.id, n.owner_id, n.walkthrough_id, n.node_id, n.drawing_path
from public.notes n
where nullif(trim(n.drawing_path), '') is not null
  and private.is_canonical_node_storage_path(
    'notes', n.id, n.owner_id, n.walkthrough_id, n.node_id, n.drawing_path
  )
union all
select
  'media_assets', m.id, m.owner_id, m.walkthrough_id, m.node_id, m.storage_path
from public.media_assets m
where private.is_canonical_node_storage_path(
  'media_assets', m.id, m.owner_id, m.walkthrough_id, m.node_id, m.storage_path
);

do $$
begin
  if exists (
    select 1
    from public.notes n
    where nullif(trim(n.drawing_path), '') is not null
      and not exists (
        select 1 from private.node_storage_objects o
        where o.source_table = 'notes' and o.source_id = n.id
      )
  ) or exists (
    select 1
    from public.media_assets m
    where not exists (
      select 1 from private.node_storage_objects o
      where o.source_table = 'media_assets' and o.source_id = m.id
    )
  ) then
    raise exception 'KAL-187 found a non-canonical Storage source; repair before retrying'
      using errcode = '22023';
  end if;
end;
$$;

create or replace function private.guard_node_storage_source()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_path text;
  v_new_path text;
  v_source_table text := tg_table_name;
  v_actor_id uuid := (select auth.uid());
  v_registered private.node_storage_objects%rowtype;
begin
  if v_source_table = 'notes' then
    if tg_op <> 'INSERT' then v_old_path := old.drawing_path; end if;
    if tg_op <> 'DELETE' then v_new_path := new.drawing_path; end if;
  else
    if tg_op <> 'INSERT' then v_old_path := old.storage_path; end if;
    if tg_op <> 'DELETE' then v_new_path := new.storage_path; end if;
  end if;

  if tg_op = 'DELETE' then
    if v_actor_id is not null and (
      old.owner_id is distinct from v_actor_id
      or not private.user_can_write_walkthrough(v_actor_id, old.walkthrough_id)
    ) then
      raise exception 'Storage source deletion unavailable' using errcode = '42501';
    end if;

    if v_source_table = 'notes' and exists (
      select 1 from public.note_links l
      where l.note_id = old.id and l.deleted_at is null
    ) then
      raise exception 'note removal must preserve dependent tombstones'
        using errcode = '55000';
    end if;
    if v_source_table = 'media_assets' and exists (
      select 1 from public.audio_ranges r
      where r.media_asset_id = old.id and r.deleted_at is null
    ) then
      raise exception 'media removal must preserve dependent tombstones'
        using errcode = '55000';
    end if;
  end if;

  if tg_op = 'UPDATE' and nullif(trim(coalesce(v_old_path, '')), '') is not null then
    if v_new_path is distinct from v_old_path then
      raise exception 'Storage path is immutable' using errcode = '42501';
    end if;
    if new.owner_id is distinct from old.owner_id
      or new.walkthrough_id is distinct from old.walkthrough_id
      or new.node_id is distinct from old.node_id then
      raise exception 'Storage source identity is immutable' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'UPDATE'
    and old.deleted_at is not null
    and nullif(trim(coalesce(v_old_path, '')), '') is null
    and nullif(trim(coalesce(v_new_path, '')), '') is not null
  then
    raise exception 'Cannot attach Storage to a deleted source' using errcode = '42501';
  end if;

  if tg_op <> 'DELETE'
    and nullif(trim(coalesce(v_new_path, '')), '') is not null
    and (
      tg_op = 'INSERT'
      or nullif(trim(coalesce(v_old_path, '')), '') is null
    )
  then
    if not private.is_canonical_node_storage_path(
      v_source_table,
      new.id,
      new.owner_id,
      new.walkthrough_id,
      new.node_id,
      v_new_path
    ) then
      raise exception 'Storage path is not canonical' using errcode = '22023';
    end if;

    insert into private.node_storage_objects (
      source_table,
      source_id,
      owner_id,
      walkthrough_id,
      node_id,
      storage_path
    ) values (
      v_source_table,
      new.id,
      new.owner_id,
      new.walkthrough_id,
      new.node_id,
      v_new_path
    );
  end if;

  if tg_op <> 'INSERT'
    and nullif(trim(coalesce(v_old_path, '')), '') is not null
  then
    select o.*
      into v_registered
    from private.node_storage_objects o
    where o.source_table = v_source_table
      and o.source_id = old.id
    for update;

    if not found
      or v_registered.owner_id is distinct from old.owner_id
      or v_registered.walkthrough_id is distinct from old.walkthrough_id
      or v_registered.node_id is distinct from old.node_id
      or v_registered.storage_path is distinct from v_old_path
    then
      raise exception 'Storage source registry mismatch' using errcode = '55000';
    end if;
  end if;

  if tg_op = 'DELETE'
    and nullif(trim(coalesce(v_old_path, '')), '') is not null
  then
    perform private.enqueue_node_storage_cleanup(
      v_source_table,
      old.id,
      coalesce(v_actor_id, old.owner_id)
    );
    return old;
  end if;

  if tg_op = 'UPDATE'
    and old.deleted_at is null
    and new.deleted_at is not null
    and nullif(trim(coalesce(v_new_path, '')), '') is not null
  then
    perform private.enqueue_node_storage_cleanup(
      v_source_table,
      old.id,
      coalesce(v_actor_id, old.owner_id)
    );
  elsif tg_op = 'INSERT'
    and new.deleted_at is not null
    and nullif(trim(coalesce(v_new_path, '')), '') is not null
  then
    perform private.enqueue_node_storage_cleanup(
      v_source_table,
      new.id,
      coalesce(v_actor_id, new.owner_id)
    );
  end if;

  return new;
end;
$$;

revoke all on function private.guard_node_storage_source()
  from public, anon, authenticated, service_role;

drop trigger if exists guard_note_storage_source on public.notes;
create trigger guard_note_storage_source
  before insert or update or delete on public.notes
  for each row execute function private.guard_node_storage_source();

drop trigger if exists guard_media_storage_source on public.media_assets;
create trigger guard_media_storage_source
  before insert or update or delete on public.media_assets
  for each row execute function private.guard_node_storage_source();

-- Recover previously tombstoned objects into the durable queue.
do $$
declare
  v_source record;
begin
  for v_source in
    select 'notes'::text as source_table, n.id, n.owner_id
    from public.notes n
    where n.deleted_at is not null
      and nullif(trim(n.drawing_path), '') is not null
    union all
    select 'media_assets'::text, m.id, m.owner_id
    from public.media_assets m
    where m.deleted_at is not null
  loop
    perform private.enqueue_node_storage_cleanup(
      v_source.source_table,
      v_source.id,
      v_source.owner_id
    );
  end loop;
end;
$$;

create or replace function private.current_user_can_insert_walkthrough_object(
  p_storage_path text
)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select not exists (
    select 1
    from private.node_storage_objects o
    where o.bucket_id = 'walkthrough-assets'
      and o.storage_path = p_storage_path
      and (
        o.state <> 'active'
        or o.owner_id is distinct from (select auth.uid())
      )
  );
$$;

revoke all on function private.current_user_can_insert_walkthrough_object(text)
  from public, anon;
grant execute on function private.current_user_can_insert_walkthrough_object(text)
  to authenticated;

drop policy if exists walkthrough_assets_owner_insert on storage.objects;
create policy walkthrough_assets_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and private.current_user_can_insert_walkthrough_object(name)
  );

-- Once a note/media path is registered, no other active data model may begin
-- referencing it. This closes the check/delete race: a worker can recheck the
-- legacy rows when claiming and future references cannot appear after claim.
create or replace function private.guard_reserved_node_storage_path()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_storage_path text := to_jsonb(new) ->> tg_argv[0];
begin
  if (to_jsonb(new) ->> 'deleted_at') is null
    and nullif(trim(coalesce(v_storage_path, '')), '') is not null
    and exists (
      select 1
      from private.node_storage_objects o
      where o.bucket_id = 'walkthrough-assets'
        and o.storage_path = v_storage_path
    )
  then
    raise exception 'Storage path is reserved for a note or media source'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

revoke all on function private.guard_reserved_node_storage_path()
  from public, anon, authenticated, service_role;

drop trigger if exists guard_reserved_node_storage_path on public.floor_assets;
create trigger guard_reserved_node_storage_path
  before insert or update of storage_path, deleted_at on public.floor_assets
  for each row execute function private.guard_reserved_node_storage_path('storage_path');

drop trigger if exists guard_reserved_node_storage_path on public.audio_recordings;
create trigger guard_reserved_node_storage_path
  before insert or update of storage_path, deleted_at on public.audio_recordings
  for each row execute function private.guard_reserved_node_storage_path('storage_path');

drop trigger if exists guard_reserved_node_storage_path on public.transcripts;
create trigger guard_reserved_node_storage_path
  before insert or update of storage_path, deleted_at on public.transcripts
  for each row execute function private.guard_reserved_node_storage_path('storage_path');

drop trigger if exists guard_reserved_node_storage_path on public.movement_paths;
create trigger guard_reserved_node_storage_path
  before insert or update of path_storage_path, deleted_at on public.movement_paths
  for each row execute function private.guard_reserved_node_storage_path('path_storage_path');

drop trigger if exists guard_reserved_node_storage_path on public.tts_assets;
create trigger guard_reserved_node_storage_path
  before insert or update of storage_path, deleted_at on public.tts_assets
  for each row execute function private.guard_reserved_node_storage_path('storage_path');

drop trigger if exists guard_reserved_node_storage_path on public.node_types;
create trigger guard_reserved_node_storage_path
  before insert or update of icon_storage_path, deleted_at on public.node_types
  for each row execute function private.guard_reserved_node_storage_path('icon_storage_path');

create or replace function private.in_node_deletion_context(
  p_node_id uuid,
  p_actor_id uuid
)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from private.node_deletion_context c
    where c.transaction_id = txid_current()
      and c.node_id = p_node_id
      and c.actor_id = p_actor_id
  );
$$;

revoke all on function private.in_node_deletion_context(uuid, uuid)
  from public, anon, authenticated, service_role;

create or replace function private.enforce_node_tenant_integrity()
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
    if old.deleted_at is null and new.deleted_at is not null
      and v_actor_id is not null and old.owner_id is distinct from v_actor_id then
      raise exception 'node deletion unavailable' using errcode = '42501';
    end if;
  end if;

  if new.organization_id is distinct from v_organization_id then
    raise exception 'node tenant does not match walkthrough' using errcode = '42501';
  end if;
  if v_actor_id is not null
    and not private.user_can_write_walkthrough(v_actor_id, new.walkthrough_id) then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;
  if new.deleted_at is not null then return new; end if;

  if not exists (
    select 1 from public.floors f
    where f.id = new.floor_id
      and f.walkthrough_id = new.walkthrough_id
      and f.organization_id is not distinct from v_organization_id
      and f.deleted_at is null
  ) then
    raise exception 'floor unavailable' using errcode = '23503';
  end if;

  if new.node_type_id is not null and not exists (
    select 1 from public.node_types nt
    where nt.id = new.node_type_id
      and nt.deleted_at is null
      and (nt.walkthrough_id is null or nt.walkthrough_id = new.walkthrough_id)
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
  select w.organization_id into v_organization_id
  from public.walkthroughs w
  where w.id = new.walkthrough_id and w.deleted_at is null;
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
    if old.deleted_at is not null
      and new.deleted_at is distinct from old.deleted_at then
      raise exception 'note tombstones are immutable' using errcode = '42501';
    end if;
    if old.deleted_at is null and new.deleted_at is not null
      and v_actor_id is not null
      and old.owner_id is distinct from v_actor_id
      and not private.in_node_deletion_context(old.node_id, v_actor_id) then
      raise exception 'note deletion unavailable' using errcode = '42501';
    end if;
  end if;

  if new.organization_id is distinct from v_organization_id then
    raise exception 'note tenant does not match walkthrough' using errcode = '42501';
  end if;
  if v_actor_id is not null
    and not private.user_can_write_walkthrough(v_actor_id, new.walkthrough_id) then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;
  if new.deleted_at is not null then return new; end if;

  if new.floor_id is not null and not exists (
    select 1 from public.floors f
    where f.id = new.floor_id
      and f.walkthrough_id = new.walkthrough_id
      and f.organization_id is not distinct from v_organization_id
      and f.deleted_at is null
  ) then
    raise exception 'floor unavailable' using errcode = '23503';
  end if;
  if new.node_id is not null and not exists (
    select 1 from public.nodes n
    where n.id = new.node_id
      and n.walkthrough_id = new.walkthrough_id
      and n.deleted_at is null
  ) then
    raise exception 'node unavailable' using errcode = '23503';
  end if;
  return new;
end;
$$;

create or replace function private.enforce_media_asset_tenant_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_organization_id uuid;
begin
  select w.organization_id into v_organization_id
  from public.walkthroughs w
  where w.id = new.walkthrough_id and w.deleted_at is null;
  if not found then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' and v_actor_id is not null
    and new.owner_id is distinct from v_actor_id then
    raise exception 'media owner must be the current actor' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    if new.owner_id is distinct from old.owner_id
      or new.walkthrough_id is distinct from old.walkthrough_id
      or new.organization_id is distinct from old.organization_id then
      raise exception 'media identity is immutable' using errcode = '42501';
    end if;
    if old.deleted_at is not null
      and new.deleted_at is distinct from old.deleted_at then
      raise exception 'media tombstones are immutable' using errcode = '42501';
    end if;
    if old.deleted_at is null and new.deleted_at is not null
      and v_actor_id is not null
      and old.owner_id is distinct from v_actor_id
      and not private.in_node_deletion_context(old.node_id, v_actor_id) then
      raise exception 'media deletion unavailable' using errcode = '42501';
    end if;
  end if;

  if new.organization_id is distinct from v_organization_id then
    raise exception 'media tenant does not match walkthrough' using errcode = '42501';
  end if;
  if v_actor_id is not null
    and not private.user_can_write_walkthrough(v_actor_id, new.walkthrough_id) then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;
  if new.deleted_at is not null then return new; end if;

  if new.floor_id is not null and not exists (
    select 1 from public.floors f
    where f.id = new.floor_id
      and f.walkthrough_id = new.walkthrough_id
      and f.organization_id is not distinct from v_organization_id
      and f.deleted_at is null
  ) then
    raise exception 'floor unavailable' using errcode = '23503';
  end if;
  if new.node_id is not null and not exists (
    select 1 from public.nodes n
    where n.id = new.node_id
      and n.walkthrough_id = new.walkthrough_id
      and n.deleted_at is null
  ) then
    raise exception 'node unavailable' using errcode = '23503';
  end if;
  return new;
end;
$$;

create or replace function private.enforce_note_link_tenant_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_organization_id uuid;
  v_note_node_id uuid;
begin
  select w.organization_id into v_organization_id
  from public.walkthroughs w
  where w.id = new.walkthrough_id and w.deleted_at is null;
  if not found then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and v_actor_id is not null
    and new.owner_id is distinct from v_actor_id then
    raise exception 'note link owner must be the current actor' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    if new.owner_id is distinct from old.owner_id
      or new.walkthrough_id is distinct from old.walkthrough_id
      or new.organization_id is distinct from old.organization_id
      or new.note_id is distinct from old.note_id
      or new.node_id is distinct from old.node_id then
      raise exception 'note link identity is immutable' using errcode = '42501';
    end if;
    if old.deleted_at is not null
      and new.deleted_at is distinct from old.deleted_at then
      raise exception 'note link tombstones are immutable' using errcode = '42501';
    end if;
    if old.deleted_at is null and new.deleted_at is not null
      and v_actor_id is not null
      and old.owner_id is distinct from v_actor_id
    then
      select n.node_id into v_note_node_id
      from public.notes n
      where n.id = old.note_id;
      if not private.in_node_deletion_context(old.node_id, v_actor_id)
        and not private.in_node_deletion_context(v_note_node_id, v_actor_id)
      then
        raise exception 'note link deletion unavailable' using errcode = '42501';
      end if;
    end if;
  end if;
  if new.organization_id is distinct from v_organization_id then
    raise exception 'note link tenant does not match walkthrough' using errcode = '42501';
  end if;
  if v_actor_id is not null
    and not private.user_can_write_walkthrough(v_actor_id, new.walkthrough_id) then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;
  if new.deleted_at is not null then return new; end if;
  if not exists (
    select 1 from public.notes n
    where n.id = new.note_id
      and n.walkthrough_id = new.walkthrough_id
      and n.deleted_at is null
  ) or not exists (
    select 1 from public.nodes n
    where n.id = new.node_id
      and n.walkthrough_id = new.walkthrough_id
      and n.deleted_at is null
  ) then
    raise exception 'note link parent unavailable' using errcode = '23503';
  end if;
  return new;
end;
$$;

create or replace function private.enforce_audio_range_tenant_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_organization_id uuid;
  v_media_node_id uuid;
begin
  select w.organization_id into v_organization_id
  from public.walkthroughs w
  where w.id = new.walkthrough_id and w.deleted_at is null;
  if not found then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and v_actor_id is not null
    and new.owner_id is distinct from v_actor_id then
    raise exception 'audio range owner must be the current actor' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    if new.owner_id is distinct from old.owner_id
      or new.walkthrough_id is distinct from old.walkthrough_id
      or new.organization_id is distinct from old.organization_id
      or new.recording_id is distinct from old.recording_id then
      raise exception 'audio range identity is immutable' using errcode = '42501';
    end if;
    if old.deleted_at is not null
      and new.deleted_at is distinct from old.deleted_at then
      raise exception 'audio range tombstones are immutable' using errcode = '42501';
    end if;
    if old.media_asset_id is not null then
      select m.node_id into v_media_node_id
      from public.media_assets m where m.id = old.media_asset_id;
    end if;
    if old.deleted_at is null and new.deleted_at is not null
      and v_actor_id is not null
      and old.owner_id is distinct from v_actor_id
      and not private.in_node_deletion_context(old.node_id, v_actor_id)
      and not private.in_node_deletion_context(v_media_node_id, v_actor_id)
    then
      raise exception 'audio range deletion unavailable' using errcode = '42501';
    end if;
  end if;
  if new.organization_id is distinct from v_organization_id then
    raise exception 'audio range tenant does not match walkthrough' using errcode = '42501';
  end if;
  if v_actor_id is not null
    and not private.user_can_write_walkthrough(v_actor_id, new.walkthrough_id) then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;
  if new.deleted_at is not null then return new; end if;
  if not exists (
    select 1 from public.audio_recordings r
    where r.id = new.recording_id
      and r.walkthrough_id = new.walkthrough_id
      and r.deleted_at is null
  ) then
    raise exception 'audio recording unavailable' using errcode = '23503';
  end if;
  if new.node_id is not null and not exists (
    select 1 from public.nodes n
    where n.id = new.node_id
      and n.walkthrough_id = new.walkthrough_id
      and n.deleted_at is null
  ) then
    raise exception 'node unavailable' using errcode = '23503';
  end if;
  if new.media_asset_id is not null and not exists (
    select 1 from public.media_assets m
    where m.id = new.media_asset_id
      and m.walkthrough_id = new.walkthrough_id
      and m.deleted_at is null
  ) then
    raise exception 'media unavailable' using errcode = '23503';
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
  select w.organization_id into v_organization_id
  from public.walkthroughs w
  where w.id = new.walkthrough_id and w.deleted_at is null;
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
    if old.deleted_at is not null
      and new.deleted_at is distinct from old.deleted_at then
      raise exception 'annotation tombstones are immutable' using errcode = '42501';
    end if;
  end if;
  if new.organization_id is distinct from v_organization_id then
    raise exception 'annotation tenant does not match walkthrough' using errcode = '42501';
  end if;
  if v_actor_id is not null
    and not private.user_can_write_walkthrough(v_actor_id, new.walkthrough_id) then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;
  if new.deleted_at is not null then return new; end if;
  if new.floor_id is not null and not exists (
    select 1 from public.floors f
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
revoke all on function private.enforce_media_asset_tenant_integrity()
  from public, anon, authenticated;
revoke all on function private.enforce_note_link_tenant_integrity()
  from public, anon, authenticated;
revoke all on function private.enforce_audio_range_tenant_integrity()
  from public, anon, authenticated;
revoke all on function private.enforce_annotation_tenant_integrity()
  from public, anon, authenticated;

drop trigger if exists enforce_row_owner_can_write_walkthrough on public.nodes;
drop trigger if exists enforce_node_tenant_integrity on public.nodes;
create trigger enforce_node_tenant_integrity
  before insert or update on public.nodes
  for each row execute function private.enforce_node_tenant_integrity();

drop trigger if exists enforce_row_owner_can_write_walkthrough on public.notes;
drop trigger if exists enforce_note_tenant_integrity on public.notes;
create trigger enforce_note_tenant_integrity
  before insert or update on public.notes
  for each row execute function private.enforce_note_tenant_integrity();

drop trigger if exists enforce_row_owner_can_write_walkthrough on public.media_assets;
drop trigger if exists enforce_media_asset_tenant_integrity on public.media_assets;
create trigger enforce_media_asset_tenant_integrity
  before insert or update on public.media_assets
  for each row execute function private.enforce_media_asset_tenant_integrity();

drop trigger if exists enforce_row_owner_can_write_walkthrough on public.note_links;
drop trigger if exists enforce_note_link_tenant_integrity on public.note_links;
create trigger enforce_note_link_tenant_integrity
  before insert or update on public.note_links
  for each row execute function private.enforce_note_link_tenant_integrity();

drop trigger if exists enforce_row_owner_can_write_walkthrough on public.audio_ranges;
drop trigger if exists enforce_audio_range_tenant_integrity on public.audio_ranges;
create trigger enforce_audio_range_tenant_integrity
  before insert or update on public.audio_ranges
  for each row execute function private.enforce_audio_range_tenant_integrity();

drop trigger if exists enforce_row_owner_can_write_walkthrough on public.annotations;
drop trigger if exists enforce_annotation_tenant_integrity on public.annotations;
create trigger enforce_annotation_tenant_integrity
  before insert or update on public.annotations
  for each row execute function private.enforce_annotation_tenant_integrity();

-- Keep RLS aligned with the corrected active-membership helper. Trigger
-- invariants independently derive actor, tenant, and parent identity.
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

drop policy if exists media_assets_owner_all on public.media_assets;
drop policy if exists media_assets_owner_or_org_all on public.media_assets;
create policy media_assets_owner_or_org_all on public.media_assets
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists note_links_owner_all on public.note_links;
drop policy if exists note_links_owner_or_org_all on public.note_links;
create policy note_links_owner_or_org_all on public.note_links
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists audio_ranges_owner_all on public.audio_ranges;
drop policy if exists audio_ranges_owner_or_org_all on public.audio_ranges;
create policy audio_ranges_owner_or_org_all on public.audio_ranges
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

  select w.organization_id into v_organization_id
  from public.walkthroughs w
  where w.id = p_walkthrough_id and w.deleted_at is null;
  if not found or not private.current_user_can_write_walkthrough(p_walkthrough_id) then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.floors f
    where f.id = p_floor_id
      and f.walkthrough_id = p_walkthrough_id
      and f.organization_id is not distinct from v_organization_id
      and f.deleted_at is null
  ) then
    raise exception 'floor unavailable' using errcode = '23503';
  end if;
  if p_node_type_id is not null and not exists (
    select 1 from public.node_types nt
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

  select count(*) + 1 into v_count
  from public.nodes n
  where n.walkthrough_id = p_walkthrough_id and n.deleted_at is null;
  v_title := 'Node ' || v_count::text;

  insert into public.nodes as n (
    owner_id, organization_id, walkthrough_id, floor_id, node_type_id,
    client_id, title, page_index, x_pct, y_pct
  ) values (
    v_actor_id, v_organization_id, p_walkthrough_id, p_floor_id,
    p_node_type_id, p_client_id, v_title, p_page_index, p_x_pct, p_y_pct
  ) returning n.* into v_inserted;

  return query select
    v_inserted.id, v_inserted.title, v_inserted.page_index,
    v_inserted.x_pct, v_inserted.y_pct, v_inserted.floor_id,
    v_inserted.walkthrough_id, v_inserted.node_type_id, v_inserted.updated_at;
end;
$$;

-- Compatibility wrapper for already-open browser/mobile builds. The caller's
-- owner parameter is an assertion only; canonical ownership remains auth.uid().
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
  return query select * from public.create_node_with_auto_name(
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

create or replace function private.tombstone_node_dependents(
  p_node_id uuid,
  p_walkthrough_id uuid,
  p_deleted_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Lock in the same parent-before-dependent order used by standalone removal
  -- triggers so concurrent note/media deletion cannot deadlock this cascade.
  perform 1 from public.notes n
  where n.node_id = p_node_id
    and n.walkthrough_id = p_walkthrough_id
    and n.deleted_at is null
  order by n.id for update;

  perform 1 from public.note_links l
  where l.walkthrough_id = p_walkthrough_id
    and l.deleted_at is null
    and (
      l.node_id = p_node_id
      or l.note_id in (
        select n.id from public.notes n
        where n.node_id = p_node_id
          and n.walkthrough_id = p_walkthrough_id
      )
    )
  order by l.id for update;

  perform 1 from public.media_assets m
  where m.node_id = p_node_id
    and m.walkthrough_id = p_walkthrough_id
    and m.deleted_at is null
  order by m.id for update;

  perform 1 from public.audio_ranges r
  where r.walkthrough_id = p_walkthrough_id
    and r.deleted_at is null
    and (
      r.node_id = p_node_id
      or r.media_asset_id in (
        select m.id from public.media_assets m
        where m.node_id = p_node_id
          and m.walkthrough_id = p_walkthrough_id
      )
    )
  order by r.id for update;

  update public.note_links l
  set deleted_at = coalesce(l.deleted_at, p_deleted_at)
  where l.walkthrough_id = p_walkthrough_id
    and l.deleted_at is null
    and (
      l.node_id = p_node_id
      or l.note_id in (
        select n.id from public.notes n
        where n.node_id = p_node_id
          and n.walkthrough_id = p_walkthrough_id
      )
    );

  update public.audio_ranges r
  set deleted_at = coalesce(r.deleted_at, p_deleted_at)
  where r.walkthrough_id = p_walkthrough_id
    and r.deleted_at is null
    and (
      r.node_id = p_node_id
      or r.media_asset_id in (
        select m.id from public.media_assets m
        where m.node_id = p_node_id
          and m.walkthrough_id = p_walkthrough_id
      )
    );

  update public.notes n
  set deleted_at = coalesce(n.deleted_at, p_deleted_at)
  where n.node_id = p_node_id
    and n.walkthrough_id = p_walkthrough_id
    and n.deleted_at is null;

  update public.media_assets m
  set deleted_at = coalesce(m.deleted_at, p_deleted_at)
  where m.node_id = p_node_id
    and m.walkthrough_id = p_walkthrough_id
    and m.deleted_at is null;
end;
$$;

revoke all on function private.tombstone_node_dependents(uuid, uuid, timestamptz)
  from public, anon, authenticated, service_role;

create or replace function private.cascade_node_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := coalesce((select auth.uid()), old.owner_id);
  v_inserted_context boolean := false;
begin
  if old.deleted_at is not null or new.deleted_at is null then return new; end if;

  if not private.in_node_deletion_context(new.id, v_actor_id) then
    insert into private.node_deletion_context (transaction_id, node_id, actor_id)
    values (txid_current(), new.id, v_actor_id);
    v_inserted_context := true;
  end if;

  perform private.tombstone_node_dependents(
    new.id,
    new.walkthrough_id,
    new.deleted_at
  );

  if v_inserted_context then
    delete from private.node_deletion_context c
    where c.transaction_id = txid_current()
      and c.node_id = new.id
      and c.actor_id = v_actor_id;
  end if;
  return new;
end;
$$;

revoke all on function private.cascade_node_tombstone()
  from public, anon, authenticated, service_role;

drop trigger if exists cascade_node_tombstone on public.nodes;
create trigger cascade_node_tombstone
  after update of deleted_at on public.nodes
  for each row execute function private.cascade_node_tombstone();

create or replace function private.cascade_note_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.deleted_at is null and new.deleted_at is not null then
    update public.note_links l
    set deleted_at = coalesce(l.deleted_at, new.deleted_at)
    where l.note_id = new.id
      and l.walkthrough_id = new.walkthrough_id
      and l.deleted_at is null;
  end if;
  return new;
end;
$$;

create or replace function private.cascade_media_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.deleted_at is null and new.deleted_at is not null then
    update public.audio_ranges r
    set deleted_at = coalesce(r.deleted_at, new.deleted_at)
    where r.media_asset_id = new.id
      and r.walkthrough_id = new.walkthrough_id
      and r.deleted_at is null;
  end if;
  return new;
end;
$$;

revoke all on function private.cascade_note_tombstone()
  from public, anon, authenticated, service_role;
revoke all on function private.cascade_media_tombstone()
  from public, anon, authenticated, service_role;

drop trigger if exists cascade_note_tombstone on public.notes;
create trigger cascade_note_tombstone
  after update of deleted_at on public.notes
  for each row execute function private.cascade_note_tombstone();
drop trigger if exists cascade_media_tombstone on public.media_assets;
create trigger cascade_media_tombstone
  after update of deleted_at on public.media_assets
  for each row execute function private.cascade_media_tombstone();

create or replace function public.delete_node_with_cleanup(p_node_id uuid)
returns table (job_id uuid, bucket_id text, storage_path text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_node public.nodes%rowtype;
begin
  if v_actor_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select n.* into v_node
  from public.nodes n
  where n.id = p_node_id and n.deleted_at is null
  for update;

  if not found
    or v_node.owner_id is distinct from v_actor_id
    or not private.user_can_write_walkthrough(v_actor_id, v_node.walkthrough_id)
  then
    raise exception 'node deletion unavailable' using errcode = '42501';
  end if;

  insert into private.node_deletion_context (transaction_id, node_id, actor_id)
  values (txid_current(), v_node.id, v_actor_id)
  on conflict do nothing;

  update public.nodes n
  set deleted_at = now()
  where n.id = v_node.id and n.deleted_at is null;

  delete from private.node_deletion_context c
  where c.transaction_id = txid_current()
    and c.node_id = v_node.id
    and c.actor_id = v_actor_id;

  return query
  select q.id, o.bucket_id, o.storage_path
  from private.node_storage_cleanup_jobs q
  join private.node_storage_objects o on o.id = q.storage_object_id
  where q.node_id = v_node.id and q.status = 'pending'
  order by q.created_at, q.id;
end;
$$;

revoke all on function public.delete_node_with_cleanup(uuid)
  from public, anon;
grant execute on function public.delete_node_with_cleanup(uuid) to authenticated;

-- Deterministically collapse pre-existing races before installing the partial
-- uniqueness constraints used by the atomic note RPCs.
with ranked as (
  select
    n.id,
    row_number() over (
      partition by n.walkthrough_id, n.node_id, n.owner_id
      order by n.updated_at desc, n.id desc
    ) as rank
  from public.notes n
  where n.deleted_at is null
    and n.node_id is not null
    and n.floor_id is null
)
update public.notes n
set deleted_at = now()
from ranked r
where n.id = r.id and r.rank > 1;

with ranked as (
  select
    n.id,
    row_number() over (
      partition by n.walkthrough_id, n.owner_id
      order by n.updated_at desc, n.id desc
    ) as rank
  from public.notes n
  where n.deleted_at is null
    and n.node_id is null
    and n.floor_id is null
)
update public.notes n
set deleted_at = now()
from ranked r
where n.id = r.id and r.rank > 1;

create unique index notes_one_active_node_note_per_author_idx
  on public.notes (walkthrough_id, node_id, owner_id)
  where deleted_at is null and node_id is not null and floor_id is null;

create unique index notes_one_active_walkthrough_note_per_author_idx
  on public.notes (walkthrough_id, owner_id)
  where deleted_at is null and node_id is null and floor_id is null;

create or replace function public.upsert_node_note(
  p_node_id uuid,
  p_text text,
  p_input_kind text,
  p_client_id text
)
returns table (updated_at timestamptz)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_node public.nodes%rowtype;
  v_organization_id uuid;
  v_recording_id uuid;
begin
  v_actor_id := (select auth.uid());
  if v_actor_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_input_kind not in ('typed', 'stylus', 'freehand') then
    raise exception 'invalid note input kind' using errcode = '22023';
  end if;

  select n.* into v_node
  from public.nodes n
  where n.id = p_node_id and n.deleted_at is null
  for update;
  if not found
    or not private.current_user_can_write_walkthrough(v_node.walkthrough_id)
  then
    raise exception 'node unavailable' using errcode = '42501';
  end if;

  select w.organization_id into v_organization_id
  from public.walkthroughs w
  where w.id = v_node.walkthrough_id and w.deleted_at is null;

  select r.id into v_recording_id
  from public.audio_recordings r
  where r.walkthrough_id = v_node.walkthrough_id
    and r.owner_id = v_actor_id
    and r.ended_at is null
    and r.deleted_at is null
  order by r.started_at desc, r.id desc
  limit 1;

  return query
  insert into public.notes as n (
    owner_id, organization_id, walkthrough_id, floor_id, node_id,
    client_id, input_kind, text, created_during_recording_id
  ) values (
    v_actor_id, v_organization_id, v_node.walkthrough_id, null, v_node.id,
    p_client_id,
    case when p_input_kind = 'stylus' then 'freehand' else p_input_kind end,
    p_text,
    v_recording_id
  )
  on conflict (walkthrough_id, node_id, owner_id)
    where deleted_at is null and node_id is not null and floor_id is null
  do update set
    text = excluded.text,
    input_kind = excluded.input_kind,
    created_during_recording_id = coalesce(
      excluded.created_during_recording_id,
      n.created_during_recording_id
    )
  returning n.updated_at;
end;
$$;

create or replace function public.upsert_walkthrough_note(
  p_walkthrough_id uuid,
  p_text text,
  p_client_id text
)
returns table (updated_at timestamptz)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_actor_id uuid;
  v_organization_id uuid;
  v_recording_id uuid;
begin
  v_actor_id := (select auth.uid());
  if v_actor_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  select w.organization_id into v_organization_id
  from public.walkthroughs w
  where w.id = p_walkthrough_id and w.deleted_at is null;
  if not found
    or not private.current_user_can_write_walkthrough(p_walkthrough_id)
  then
    raise exception 'walkthrough unavailable' using errcode = '42501';
  end if;

  select r.id into v_recording_id
  from public.audio_recordings r
  where r.walkthrough_id = p_walkthrough_id
    and r.owner_id = v_actor_id
    and r.ended_at is null
    and r.deleted_at is null
  order by r.started_at desc, r.id desc
  limit 1;

  return query
  insert into public.notes as n (
    owner_id, organization_id, walkthrough_id, floor_id, node_id,
    client_id, input_kind, text, created_during_recording_id
  ) values (
    v_actor_id, v_organization_id, p_walkthrough_id, null, null,
    p_client_id, 'typed', p_text, v_recording_id
  )
  on conflict (walkthrough_id, owner_id)
    where deleted_at is null and node_id is null and floor_id is null
  do update set
    text = excluded.text,
    input_kind = excluded.input_kind,
    created_during_recording_id = coalesce(
      excluded.created_during_recording_id,
      n.created_during_recording_id
    )
  returning n.updated_at;
end;
$$;

revoke all on function public.upsert_node_note(uuid, text, text, text)
  from public, anon;
grant execute on function public.upsert_node_note(uuid, text, text, text)
  to authenticated;
revoke all on function public.upsert_walkthrough_note(uuid, text, text)
  from public, anon;
grant execute on function public.upsert_walkthrough_note(uuid, text, text)
  to authenticated;

create or replace function public.claim_node_storage_cleanup_jobs(
  p_worker_id text,
  p_job_ids uuid[] default null,
  p_limit integer default 50,
  p_lease_seconds integer default 300
)
returns table (id uuid, bucket_id text, storage_path text)
language plpgsql
security definer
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
    join private.node_storage_objects o on o.id = q.storage_object_id
    where (p_job_ids is null or q.id = any(p_job_ids))
      and q.available_at <= now()
      and o.state = 'queued'
      and not private.storage_path_has_active_reference(
        o.bucket_id,
        o.storage_path,
        o.source_table,
        o.source_id
      )
      and (
        q.status = 'pending'
        or (q.status = 'processing' and q.lease_expires_at <= now())
      )
    order by q.available_at, q.created_at, q.id
    for update of q skip locked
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
    returning q.id, q.storage_object_id
  )
  select c.id, o.bucket_id, o.storage_path
  from claimed c
  join private.node_storage_objects o on o.id = c.storage_object_id;
end;
$$;

create or replace function public.complete_node_storage_cleanup_jobs(
  p_job_ids uuid[],
  p_worker_id text
)
returns table (job_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with completed as (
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
    returning q.id, q.storage_object_id
  ),
  completed_objects as (
    update private.node_storage_objects o
    set state = 'completed', updated_at = now()
    where o.id in (select c.storage_object_id from completed c)
    returning o.id
  )
  select c.id from completed c;
end;
$$;

create or replace function public.retry_node_storage_cleanup_jobs(
  p_job_ids uuid[],
  p_worker_id text,
  p_error_code text
)
returns table (job_id uuid)
language plpgsql
security definer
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
