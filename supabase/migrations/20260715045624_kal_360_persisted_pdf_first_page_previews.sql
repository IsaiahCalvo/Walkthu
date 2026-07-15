begin;

set local lock_timeout = '5s';
set local statement_timeout = '2min';
set local search_path = pg_catalog;

select pg_advisory_xact_lock(
  hashtextextended('walkthru:kal-360:persisted-pdf-first-page-previews', 0)
);

do $$
begin
  if to_regprocedure(
       'public.create_walkthrough_upload_scaffold(uuid,uuid,uuid,uuid,uuid,text,text,text,text,text,text,text)'
     ) is null
     or to_regprocedure(
       'public.rebind_walkthrough_upload_scaffold_path(uuid,uuid,uuid,uuid,text)'
     ) is null
     or to_regprocedure(
       'public.finalize_walkthrough_upload_scaffold(uuid,uuid,uuid,uuid,text)'
     ) is null
     or to_regprocedure(
       'public.rollback_unfinished_walkthrough_upload(uuid,uuid,uuid,uuid)'
     ) is null then
    raise exception 'KAL-360 requires the canonical upload scaffold contract';
  end if;

  if exists (
    select 1
    from public.floor_assets preview
    left join public.floor_assets source on source.id = preview.source_asset_id
    where preview.kind = 'raster'
      and preview.format = 'jpeg'
      and preview.original_filename = 'first-page.jpg'
      and preview.deleted_at is null
      and (
        preview.source_asset_id is null
        or preview.width is null
        or preview.width <= 0
        or preview.height is null
        or preview.height <= 0
        or greatest(preview.width, preview.height) > 1280
        or source.id is null
        or source.kind <> 'source'
        or source.format <> 'pdf'
        or source.deleted_at is not null
        or source.owner_id is distinct from preview.owner_id
        or source.organization_id is distinct from preview.organization_id
        or source.walkthrough_id is distinct from preview.walkthrough_id
        or source.floor_id is distinct from preview.floor_id
      )
  ) then
    raise exception 'KAL-360 found an invalid live raster relationship';
  end if;

  if exists (
    select 1
    from public.floor_assets preview
    where preview.kind = 'raster'
      and preview.format = 'jpeg'
      and preview.original_filename = 'first-page.jpg'
      and preview.deleted_at is null
    group by preview.source_asset_id
    having count(*) > 1
  ) then
    raise exception 'KAL-360 found duplicate live raster previews';
  end if;
end;
$$;

create table private.pdf_first_page_preview_rollout (
  singleton boolean primary key default true check (singleton),
  enforce_previews boolean not null default false,
  enforced_at timestamptz,
  updated_at timestamptz not null default now(),
  check (
    (not enforce_previews and enforced_at is null)
    or (enforce_previews and enforced_at is not null)
  )
);
alter table private.pdf_first_page_preview_rollout enable row level security;
revoke all on private.pdf_first_page_preview_rollout
  from public, anon, authenticated, service_role;
insert into private.pdf_first_page_preview_rollout(singleton) values (true);

alter table private.walkthrough_upload_scaffolds
  add column preview_asset_id uuid,
  add column preview_storage_path text,
  add constraint walkthrough_upload_scaffolds_preview_pair_check
    check ((preview_asset_id is null) = (preview_storage_path is null)),
  add constraint walkthrough_upload_scaffolds_preview_distinct_check
    check (preview_asset_id is null or preview_asset_id <> asset_id);

create or replace function private.pdf_first_page_preview_enforced()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, private
as $$
  select coalesce((
    select rollout.enforce_previews
    from private.pdf_first_page_preview_rollout rollout
    where rollout.singleton
  ), false);
$$;
revoke all on function private.pdf_first_page_preview_enforced()
  from public, anon, authenticated, service_role;

alter function public.create_walkthrough_upload_scaffold(
  uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, text, text
) set schema private;
alter function private.create_walkthrough_upload_scaffold(
  uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, text, text
) rename to create_walkthrough_upload_scaffold_kal360_core;
revoke all on function private.create_walkthrough_upload_scaffold_kal360_core(
  uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, text, text
) from public, anon, authenticated, service_role;

create function public.create_walkthrough_upload_scaffold(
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
  perform pg_advisory_xact_lock(
    hashtextextended('walkthru:kal-360:preview-enforcement', 0)
  );
  if p_format = 'pdf' and private.pdf_first_page_preview_enforced() then
    raise exception 'PDF uploads require a first-page preview'
      using errcode = '22023';
  end if;
  return private.create_walkthrough_upload_scaffold_kal360_core(
    p_walkthrough_id, p_floor_id, p_asset_id, p_actor_id,
    p_organization_id, p_walkthrough_client_id, p_floor_client_id,
    p_asset_client_id, p_name, p_format, p_storage_path, p_original_filename
  );
end;
$$;
revoke all on function public.create_walkthrough_upload_scaffold(
  uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, text, text
) from public, anon, authenticated, service_role;
grant execute on function public.create_walkthrough_upload_scaffold(
  uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, text, text
) to service_role;

alter function public.finalize_walkthrough_upload_scaffold(
  uuid, uuid, uuid, uuid, text
) set schema private;
alter function private.finalize_walkthrough_upload_scaffold(
  uuid, uuid, uuid, uuid, text
) rename to finalize_walkthrough_upload_scaffold_kal360_core;
revoke all on function private.finalize_walkthrough_upload_scaffold_kal360_core(
  uuid, uuid, uuid, uuid, text
) from public, anon, authenticated, service_role;

create function public.finalize_walkthrough_upload_scaffold(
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
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if private.pdf_first_page_preview_enforced() and exists (
    select 1 from public.floor_assets source
    where source.id = p_asset_id
      and source.walkthrough_id = p_walkthrough_id
      and source.floor_id = p_floor_id
      and source.owner_id = p_actor_id
      and source.kind = 'source'
      and source.format = 'pdf'
      and source.deleted_at is null
  ) then
    raise exception 'PDF uploads require a first-page preview'
      using errcode = '22023';
  end if;
  return private.finalize_walkthrough_upload_scaffold_kal360_core(
    p_walkthrough_id, p_floor_id, p_asset_id, p_actor_id, p_storage_path
  );
end;
$$;
revoke all on function public.finalize_walkthrough_upload_scaffold(
  uuid, uuid, uuid, uuid, text
) from public, anon, authenticated, service_role;
grant execute on function public.finalize_walkthrough_upload_scaffold(
  uuid, uuid, uuid, uuid, text
) to service_role;

create unique index floor_assets_one_live_raster_per_source_idx
  on public.floor_assets(source_asset_id)
  where kind = 'raster'
    and format = 'jpeg'
    and original_filename = 'first-page.jpg'
    and deleted_at is null;

create table private.pdf_first_page_preview_attestations (
  preview_asset_id uuid primary key
    references public.floor_assets(id) on delete cascade,
  source_asset_id uuid not null,
  storage_path text not null,
  storage_object_id uuid not null,
  storage_updated_at timestamptz not null,
  storage_metadata jsonb,
  width integer not null check (width > 0 and width <= 1280),
  height integer not null check (height > 0 and height <= 1280),
  byte_size bigint not null check (byte_size between 4 and 307200),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  validated_at timestamptz not null default now()
);
alter table private.pdf_first_page_preview_attestations enable row level security;
revoke all on private.pdf_first_page_preview_attestations
  from public, anon, authenticated, service_role;

create or replace function private.pdf_first_page_preview_is_attested(
  p_preview_asset_id uuid,
  p_storage_path text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, storage
as $$
begin
  perform 1
  from private.pdf_first_page_preview_attestations attestation
  join public.floor_assets preview
    on preview.id = attestation.preview_asset_id
  join storage.objects object
    on object.bucket_id = 'walkthrough-assets'
   and object.name = attestation.storage_path
   and object.id = attestation.storage_object_id
   and object.updated_at = attestation.storage_updated_at
   and object.metadata is not distinct from attestation.storage_metadata
  where attestation.preview_asset_id = p_preview_asset_id
    and attestation.storage_path = p_storage_path
    and attestation.source_asset_id = preview.source_asset_id
    and attestation.width = preview.width
    and attestation.height = preview.height
    and preview.kind = 'raster'
    and preview.format = 'jpeg'
    and preview.original_filename = 'first-page.jpg'
    and preview.storage_path = p_storage_path
    and preview.deleted_at is null
  for share of object;
  return found;
end;
$$;
revoke all on function private.pdf_first_page_preview_is_attested(uuid, text)
  from public, anon, authenticated, service_role;

create or replace function public.pdf_first_page_preview_attestation_current(
  p_preview_asset_id uuid,
  p_storage_path text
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
  return private.pdf_first_page_preview_is_attested(
    p_preview_asset_id,
    p_storage_path
  );
end;
$$;
revoke all on function public.pdf_first_page_preview_attestation_current(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.pdf_first_page_preview_attestation_current(uuid, text)
  to service_role;

create or replace function public.get_pdf_first_page_preview_storage_version(
  p_storage_path text
)
returns table(
  storage_object_id uuid,
  storage_updated_at timestamptz,
  storage_metadata jsonb
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, storage, private, pg_temp
as $$
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  return query
  select object.id, object.updated_at, object.metadata
  from storage.objects object
  where object.bucket_id = 'walkthrough-assets'
    and object.name = p_storage_path;
end;
$$;
revoke all on function public.get_pdf_first_page_preview_storage_version(text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_pdf_first_page_preview_storage_version(text)
  to service_role;

create or replace function public.attest_pdf_first_page_preview(
  p_preview_asset_id uuid,
  p_source_asset_id uuid,
  p_storage_path text,
  p_width integer,
  p_height integer,
  p_byte_size bigint,
  p_sha256 text,
  p_storage_object_id uuid,
  p_storage_updated_at timestamptz,
  p_storage_metadata jsonb
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, storage, pg_temp
as $$
declare
  v_storage_object_id uuid;
  v_storage_updated_at timestamptz;
  v_storage_metadata jsonb;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_preview_asset_id is null
     or p_source_asset_id is null
     or nullif(trim(coalesce(p_storage_path, '')), '') is null
     or p_width is null or p_width <= 0 or p_width > 1280
     or p_height is null or p_height <= 0 or p_height > 1280
     or p_byte_size is null or p_byte_size < 4 or p_byte_size > 307200
     or p_sha256 !~ '^[0-9a-f]{64}$'
     or p_storage_object_id is null
     or p_storage_updated_at is null then
    raise exception 'PDF preview attestation input is invalid'
      using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('walkthru:kal-360:preview-enforcement', 0)
  );
  perform 1
  from public.floor_assets preview
  where preview.id = p_preview_asset_id
    and preview.source_asset_id = p_source_asset_id
    and preview.kind = 'raster'
    and preview.format = 'jpeg'
    and preview.original_filename = 'first-page.jpg'
    and preview.storage_path = p_storage_path
    and preview.width = p_width
    and preview.height = p_height
    and preview.deleted_at is null
  for share;
  if not found then
    raise exception 'PDF preview metadata changed' using errcode = '55000';
  end if;

  select object.id, object.updated_at, object.metadata
    into v_storage_object_id, v_storage_updated_at, v_storage_metadata
  from storage.objects object
  where object.bucket_id = 'walkthrough-assets'
    and object.name = p_storage_path
    and object.id = p_storage_object_id
    and object.updated_at = p_storage_updated_at
    and object.metadata is not distinct from p_storage_metadata
  for share;
  if not found
     or v_storage_object_id is null
     or v_storage_updated_at is null then
    raise exception 'PDF preview storage object is missing'
      using errcode = '55000';
  end if;

  insert into private.pdf_first_page_preview_attestations(
    preview_asset_id, source_asset_id, storage_path, storage_object_id,
    storage_updated_at, storage_metadata, width, height, byte_size, sha256,
    validated_at
  ) values (
    p_preview_asset_id, p_source_asset_id, p_storage_path, v_storage_object_id,
    v_storage_updated_at, v_storage_metadata, p_width, p_height, p_byte_size,
    p_sha256, now()
  )
  on conflict (preview_asset_id) do update
  set source_asset_id = excluded.source_asset_id,
      storage_path = excluded.storage_path,
      storage_object_id = excluded.storage_object_id,
      storage_updated_at = excluded.storage_updated_at,
      storage_metadata = excluded.storage_metadata,
      width = excluded.width,
      height = excluded.height,
      byte_size = excluded.byte_size,
      sha256 = excluded.sha256,
      validated_at = excluded.validated_at;
  return true;
end;
$$;
revoke all on function public.attest_pdf_first_page_preview(
  uuid, uuid, text, integer, integer, bigint, text, uuid, timestamptz, jsonb
) from public, anon, authenticated, service_role;
grant execute on function public.attest_pdf_first_page_preview(
  uuid, uuid, text, integer, integer, bigint, text, uuid, timestamptz, jsonb
) to service_role;

create or replace function private.enforce_pdf_first_page_preview_integrity()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_source public.floor_assets%rowtype;
begin
  if tg_op = 'UPDATE'
     and old.kind = 'source'
     and old.deleted_at is null
     and new.deleted_at is not null
     and exists (
       select 1
       from public.floor_assets preview
       where preview.source_asset_id = old.id
         and preview.kind = 'raster'
         and preview.format = 'jpeg'
         and preview.original_filename = 'first-page.jpg'
         and preview.deleted_at is null
     ) then
    if new.kind <> 'source'
       or new.format <> 'pdf'
       or new.owner_id is distinct from old.owner_id
       or new.organization_id is distinct from old.organization_id
       or new.walkthrough_id is distinct from old.walkthrough_id
       or new.floor_id is distinct from old.floor_id then
      raise exception 'source PDF preview cleanup requires an identity-preserving soft delete'
        using errcode = '23514';
    end if;

    update public.floor_assets preview
    set deleted_at = new.deleted_at, updated_at = now()
    where preview.source_asset_id = old.id
      and preview.kind = 'raster'
      and preview.format = 'jpeg'
      and preview.original_filename = 'first-page.jpg'
      and preview.deleted_at is null;
  end if;

  if new.kind = 'raster'
     and new.format = 'jpeg'
     and new.original_filename = 'first-page.jpg'
     and new.deleted_at is null then
    if new.source_asset_id is null
       or new.width is null
       or new.width <= 0
       or new.height is null
       or new.height <= 0
       or greatest(new.width, new.height) > 1280 then
      raise exception 'live raster must be a bounded JPEG preview'
        using errcode = '23514';
    end if;

    select source.* into v_source
    from public.floor_assets source
    where source.id = new.source_asset_id
    for key share;

    if not found
       or v_source.kind <> 'source'
       or v_source.format <> 'pdf'
       or v_source.deleted_at is not null
       or v_source.owner_id is distinct from new.owner_id
       or v_source.organization_id is distinct from new.organization_id
       or v_source.walkthrough_id is distinct from new.walkthrough_id
       or v_source.floor_id is distinct from new.floor_id then
      raise exception 'raster preview must match a live source PDF'
        using errcode = '23514';
    end if;
  end if;

  if tg_op = 'UPDATE'
     and old.kind = 'raster'
     and old.format = 'jpeg'
     and old.original_filename = 'first-page.jpg'
     and old.deleted_at is null
     and new.deleted_at is null
     and (
       new.kind <> 'raster'
       or new.format <> 'jpeg'
       or new.original_filename <> 'first-page.jpg'
     ) then
    raise exception 'live JPEG preview cannot change asset role'
      using errcode = '23514';
  end if;

  if tg_op = 'UPDATE'
     and old.kind = 'source'
     and exists (
       select 1
       from public.floor_assets preview
       where preview.source_asset_id = old.id
         and preview.kind = 'raster'
         and preview.format = 'jpeg'
         and preview.original_filename = 'first-page.jpg'
         and preview.deleted_at is null
     )
     and (
       new.kind <> 'source'
       or new.format <> 'pdf'
       or new.deleted_at is not null
       or new.owner_id is distinct from old.owner_id
       or new.organization_id is distinct from old.organization_id
       or new.walkthrough_id is distinct from old.walkthrough_id
       or new.floor_id is distinct from old.floor_id
     ) then
    raise exception 'source PDF with a live raster preview cannot be detached'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_pdf_first_page_preview_integrity()
  from public, anon, authenticated, service_role;
drop trigger if exists enforce_pdf_first_page_preview_integrity
  on public.floor_assets;
create trigger enforce_pdf_first_page_preview_integrity
  before insert or update on public.floor_assets
  for each row execute function private.enforce_pdf_first_page_preview_integrity();

create or replace function private.assert_active_pdf_has_first_page_preview(
  p_source_asset_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_preview_count integer;
begin
  if not private.pdf_first_page_preview_enforced() then
    return;
  end if;
  if p_source_asset_id is null or not exists (
    select 1
    from public.floor_assets source
    join public.floors floor
      on floor.id = source.floor_id
     and floor.walkthrough_id = source.walkthrough_id
    where source.id = p_source_asset_id
      and source.kind = 'source'
      and source.format = 'pdf'
      and source.deleted_at is null
      and floor.deleted_at is null
      and floor.active_asset_id = source.id
  ) then
    return;
  end if;

  select count(*)::integer into v_preview_count
  from public.floor_assets preview
  where preview.source_asset_id = p_source_asset_id
    and preview.kind = 'raster'
    and preview.format = 'jpeg'
    and preview.original_filename = 'first-page.jpg'
    and preview.deleted_at is null;
  if v_preview_count <> 1 then
    raise exception 'active PDF requires exactly one live first-page preview'
      using errcode = '23514';
  end if;
end;
$$;
revoke all on function private.assert_active_pdf_has_first_page_preview(uuid)
  from public, anon, authenticated, service_role;

create or replace function private.check_floor_asset_pdf_preview_deferred()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if tg_op <> 'INSERT' then
    if old.kind = 'source' then
      perform private.assert_active_pdf_has_first_page_preview(old.id);
    end if;
    if old.kind = 'raster'
       and old.format = 'jpeg'
       and old.original_filename = 'first-page.jpg' then
      perform private.assert_active_pdf_has_first_page_preview(old.source_asset_id);
    end if;
  end if;
  if tg_op <> 'DELETE' then
    if new.kind = 'source' then
      perform private.assert_active_pdf_has_first_page_preview(new.id);
    end if;
    if new.kind = 'raster'
       and new.format = 'jpeg'
       and new.original_filename = 'first-page.jpg' then
      perform private.assert_active_pdf_has_first_page_preview(new.source_asset_id);
    end if;
  end if;
  return null;
end;
$$;
revoke all on function private.check_floor_asset_pdf_preview_deferred()
  from public, anon, authenticated, service_role;
create constraint trigger check_floor_asset_pdf_preview_deferred
  after insert or update or delete on public.floor_assets
  deferrable initially deferred
  for each row execute function private.check_floor_asset_pdf_preview_deferred();

create or replace function private.check_floor_active_pdf_preview_deferred()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if tg_op <> 'INSERT' then
    perform private.assert_active_pdf_has_first_page_preview(old.active_asset_id);
  end if;
  if tg_op <> 'DELETE' then
    perform private.assert_active_pdf_has_first_page_preview(new.active_asset_id);
  end if;
  return null;
end;
$$;
revoke all on function private.check_floor_active_pdf_preview_deferred()
  from public, anon, authenticated, service_role;
create constraint trigger check_floor_active_pdf_preview_deferred
  after insert or update or delete on public.floors
  deferrable initially deferred
  for each row execute function private.check_floor_active_pdf_preview_deferred();

create or replace function private.delete_pdf_first_page_previews_with_source()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  -- A direct source purge would otherwise SET NULL on the preview FK and
  -- violate the live-preview invariant. During a walkthrough cascade the
  -- parent is already gone and its own FK cascade removes both rows.
  if old.kind = 'source'
     and exists (
       select 1 from public.walkthroughs walkthrough
       where walkthrough.id = old.walkthrough_id
     ) then
    delete from public.floor_assets preview
    where preview.source_asset_id = old.id
      and preview.kind = 'raster'
      and preview.format = 'jpeg'
      and preview.original_filename = 'first-page.jpg';
  end if;
  return old;
end;
$$;

revoke all on function private.delete_pdf_first_page_previews_with_source()
  from public, anon, authenticated, service_role;
drop trigger if exists delete_pdf_first_page_previews_with_source
  on public.floor_assets;
create trigger delete_pdf_first_page_previews_with_source
  before delete on public.floor_assets
  for each row execute function private.delete_pdf_first_page_previews_with_source();

create or replace function public.create_walkthrough_pdf_upload_scaffold(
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
  p_original_filename text,
  p_preview_asset_id uuid,
  p_preview_asset_client_id text,
  p_preview_storage_path text,
  p_preview_width integer,
  p_preview_height integer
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
  if p_format <> 'pdf'
     or p_preview_asset_id is null
     or p_preview_asset_id = p_asset_id
     or nullif(trim(coalesce(p_preview_asset_client_id, '')), '') is null
     or nullif(trim(coalesce(p_preview_storage_path, '')), '') is null
     or p_preview_storage_path = p_storage_path
     or position(
       '/' || p_walkthrough_id::text || '/' in p_preview_storage_path
     ) = 0 then
    raise exception 'PDF preview scaffold input is invalid'
      using errcode = '22023';
  end if;

  perform private.create_walkthrough_upload_scaffold_kal360_core(
    p_walkthrough_id,
    p_floor_id,
    p_asset_id,
    p_actor_id,
    p_organization_id,
    p_walkthrough_client_id,
    p_floor_client_id,
    p_asset_client_id,
    p_name,
    p_format,
    p_storage_path,
    p_original_filename
  );

  insert into public.floor_assets(
    id,
    owner_id,
    organization_id,
    walkthrough_id,
    floor_id,
    client_id,
    kind,
    format,
    storage_path,
    original_filename,
    width,
    height,
    source_asset_id
  ) values (
    p_preview_asset_id,
    p_actor_id,
    p_organization_id,
    p_walkthrough_id,
    p_floor_id,
    p_preview_asset_client_id,
    'raster',
    'jpeg',
    p_preview_storage_path,
    'first-page.jpg',
    p_preview_width,
    p_preview_height,
    p_asset_id
  );

  update private.walkthrough_upload_scaffolds scaffold
  set preview_asset_id = p_preview_asset_id,
      preview_storage_path = p_preview_storage_path,
      updated_at = now()
  where scaffold.walkthrough_id = p_walkthrough_id
    and scaffold.floor_id = p_floor_id
    and scaffold.asset_id = p_asset_id
    and scaffold.actor_id = p_actor_id
    and scaffold.status = 'pending';
  if not found then
    raise exception 'PDF preview scaffold changed' using errcode = '55000';
  end if;

  return true;
end;
$$;

revoke all on function public.create_walkthrough_pdf_upload_scaffold(
  uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, text, text,
  uuid, text, text, integer, integer
) from public, anon, authenticated, service_role;
grant execute on function public.create_walkthrough_pdf_upload_scaffold(
  uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, text, text,
  uuid, text, text, integer, integer
) to service_role;

create or replace function public.rebind_walkthrough_pdf_preview_path(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_preview_asset_id uuid,
  p_actor_id uuid,
  p_storage_path text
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
  if nullif(trim(coalesce(p_storage_path, '')), '') is null
     or position('/' || p_walkthrough_id::text || '/' in p_storage_path) = 0 then
    raise exception 'PDF preview path is invalid' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('walkthrough-upload:' || p_walkthrough_id::text, 0)
  );
  perform private.lock_actor_walkthrough_write_access(
    p_actor_id, p_walkthrough_id
  );
  perform 1
  from private.walkthrough_upload_scaffolds scaffold
  where scaffold.walkthrough_id = p_walkthrough_id
    and scaffold.floor_id = p_floor_id
    and scaffold.asset_id = p_asset_id
    and scaffold.actor_id = p_actor_id
    and scaffold.status = 'pending'
  for update;
  if not found then
    raise exception 'upload scaffold is not pending' using errcode = '55000';
  end if;

  update public.floor_assets preview
  set storage_path = p_storage_path, updated_at = now()
  where preview.id = p_preview_asset_id
    and preview.walkthrough_id = p_walkthrough_id
    and preview.floor_id = p_floor_id
    and preview.owner_id = p_actor_id
    and preview.kind = 'raster'
    and preview.format = 'jpeg'
    and preview.original_filename = 'first-page.jpg'
    and preview.source_asset_id = p_asset_id
    and preview.deleted_at is null;
  if not found then
    raise exception 'PDF preview scaffold changed' using errcode = '55000';
  end if;

  update private.walkthrough_upload_scaffolds scaffold
  set preview_storage_path = p_storage_path, updated_at = now()
  where scaffold.walkthrough_id = p_walkthrough_id
    and scaffold.floor_id = p_floor_id
    and scaffold.asset_id = p_asset_id
    and scaffold.preview_asset_id = p_preview_asset_id
    and scaffold.actor_id = p_actor_id
    and scaffold.status = 'pending';
  if not found then
    raise exception 'PDF preview scaffold changed' using errcode = '55000';
  end if;

  return true;
end;
$$;

revoke all on function public.rebind_walkthrough_pdf_preview_path(
  uuid, uuid, uuid, uuid, uuid, text
) from public, anon, authenticated, service_role;
grant execute on function public.rebind_walkthrough_pdf_preview_path(
  uuid, uuid, uuid, uuid, uuid, text
) to service_role;

create or replace function public.finalize_walkthrough_pdf_upload_scaffold(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_preview_asset_id uuid,
  p_actor_id uuid,
  p_storage_path text,
  p_preview_storage_path text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, storage, pg_temp
as $$
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('walkthrough-upload:' || p_walkthrough_id::text, 0)
  );
  perform 1
  from private.walkthrough_upload_scaffolds scaffold
  where scaffold.walkthrough_id = p_walkthrough_id
    and scaffold.floor_id = p_floor_id
    and scaffold.asset_id = p_asset_id
    and scaffold.actor_id = p_actor_id
    and scaffold.storage_path = p_storage_path
    and scaffold.preview_asset_id is not distinct from p_preview_asset_id
    and scaffold.preview_storage_path is not distinct from p_preview_storage_path
    and scaffold.status = 'pending'
  for update;
  if not found then
    raise exception 'PDF preview scaffold changed' using errcode = '55000';
  end if;

  if p_preview_asset_id is null then
    if private.pdf_first_page_preview_enforced() then
      raise exception 'PDF uploads require a first-page preview'
        using errcode = '22023';
    end if;
    return private.finalize_walkthrough_upload_scaffold_kal360_core(
      p_walkthrough_id,
      p_floor_id,
      p_asset_id,
      p_actor_id,
      p_storage_path
    );
  end if;

  perform 1
  from public.floor_assets preview
  join public.floor_assets source on source.id = preview.source_asset_id
  where preview.id = p_preview_asset_id
    and preview.walkthrough_id = p_walkthrough_id
    and preview.floor_id = p_floor_id
    and preview.owner_id = p_actor_id
    and preview.kind = 'raster'
    and preview.format = 'jpeg'
    and preview.original_filename = 'first-page.jpg'
    and preview.storage_path = p_preview_storage_path
    and preview.deleted_at is null
    and source.id = p_asset_id
    and source.storage_path = p_storage_path
    and source.kind = 'source'
    and source.format = 'pdf'
    and source.deleted_at is null
  for update of preview, source;
  if not found then
    raise exception 'PDF preview scaffold changed' using errcode = '55000';
  end if;

  if not exists (
       select 1 from storage.objects object
       where object.bucket_id = 'walkthrough-assets'
         and object.name = p_storage_path
     )
     or not exists (
       select 1 from storage.objects object
       where object.bucket_id = 'walkthrough-assets'
         and object.name = p_preview_storage_path
     ) then
    raise exception 'PDF upload objects are missing' using errcode = '55000';
  end if;

  if not private.pdf_first_page_preview_is_attested(
    p_preview_asset_id,
    p_preview_storage_path
  ) then
    raise exception 'PDF preview requires a validated byte attestation'
      using errcode = '55000';
  end if;

  return private.finalize_walkthrough_upload_scaffold_kal360_core(
    p_walkthrough_id,
    p_floor_id,
    p_asset_id,
    p_actor_id,
    p_storage_path
  );
end;
$$;

revoke all on function public.finalize_walkthrough_pdf_upload_scaffold(
  uuid, uuid, uuid, uuid, uuid, text, text
) from public, anon, authenticated, service_role;
grant execute on function public.finalize_walkthrough_pdf_upload_scaffold(
  uuid, uuid, uuid, uuid, uuid, text, text
) to service_role;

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
  v_preview_storage_path text;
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

  select scaffold.* into v_scaffold
  from private.walkthrough_upload_scaffolds scaffold
  where scaffold.walkthrough_id = p_walkthrough_id
    and scaffold.floor_id = p_floor_id
    and scaffold.asset_id = p_asset_id
    and scaffold.actor_id = p_actor_id
  for update;
  if not found then
    return null;
  end if;
  if v_scaffold.status = 'canceled' then
    return v_scaffold.storage_path;
  end if;
  if v_scaffold.status <> 'pending' then
    return null;
  end if;

  begin
    v_organization_id := private.lock_actor_walkthrough_write_access(
      p_actor_id, p_walkthrough_id
    );
  exception when insufficient_privilege then
    raise exception 'unfinished upload rollback authorization failed'
      using errcode = '42501';
  end;

  select source.storage_path
    into v_storage_path
  from public.walkthroughs walkthrough
  join public.floors floor on floor.walkthrough_id = walkthrough.id
  join public.floor_assets source
    on source.walkthrough_id = walkthrough.id and source.floor_id = floor.id
  where walkthrough.id = p_walkthrough_id
    and walkthrough.owner_id = p_actor_id
    and walkthrough.deleted_at is null
    and floor.id = p_floor_id
    and floor.owner_id = p_actor_id
    and floor.active_asset_id is null
    and floor.deleted_at is null
    and source.id = p_asset_id
    and source.owner_id = p_actor_id
    and source.kind = 'source'
    and source.storage_path = v_scaffold.storage_path
    and source.deleted_at is null
  for update of walkthrough, floor, source;

  select preview.storage_path into v_preview_storage_path
  from public.floor_assets preview
  where preview.source_asset_id = p_asset_id
    and preview.walkthrough_id = p_walkthrough_id
    and preview.floor_id = p_floor_id
    and preview.owner_id = p_actor_id
    and preview.kind = 'raster'
    and preview.format = 'jpeg'
    and preview.original_filename = 'first-page.jpg'
    and preview.deleted_at is null
  for update;

  if not found and exists (
    select 1
    from public.floor_assets preview
    where preview.source_asset_id = p_asset_id
      and preview.kind = 'raster'
      and preview.format = 'jpeg'
      and preview.original_filename = 'first-page.jpg'
      and preview.deleted_at is null
  ) then
    return null;
  end if;

  if v_storage_path is null
     or exists (
       select 1 from public.floors other_floor
       where other_floor.walkthrough_id = p_walkthrough_id
         and other_floor.id <> p_floor_id
     )
     or exists (
       select 1 from public.floor_assets other_asset
       where other_asset.walkthrough_id = p_walkthrough_id
         and other_asset.id <> p_asset_id
         and not (
           other_asset.kind = 'raster'
           and other_asset.format = 'jpeg'
           and other_asset.original_filename = 'first-page.jpg'
           and other_asset.source_asset_id = p_asset_id
           and other_asset.floor_id = p_floor_id
           and other_asset.owner_id = p_actor_id
           and other_asset.deleted_at is null
         )
     )
     or exists (select 1 from public.node_types row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.nodes row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.notes row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.note_links row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.media_assets row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.audio_recordings row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.audio_ranges row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.transcripts row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.action_items row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.movement_paths row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.annotations row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.transcript_cues row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.transcript_insights row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.tts_assets row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.ai_jobs row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.ai_job_attempts row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.walkthrough_shares row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.share_links row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.audio_upload_reservations row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.sync_operations row where row.walkthrough_id = p_walkthrough_id)
     or exists (select 1 from public.sync_conflicts row where row.walkthrough_id = p_walkthrough_id) then
    return null;
  end if;

  select array_agg(distinct candidate.name order by candidate.name)
    into v_object_names
  from (
    select v_storage_path name
    union all
    select v_preview_storage_path where v_preview_storage_path is not null
    union all
    select ledger.object_name
    from public.walkthrough_storage_ledger ledger
    where ledger.walkthrough_id = p_walkthrough_id and ledger.present
  ) candidate;

  insert into public.walkthrough_deletion_tombstones(
    walkthrough_id,
    owner_id,
    organization_id,
    object_names,
    purge_after,
    status,
    created_at,
    updated_at
  ) values (
    p_walkthrough_id,
    p_actor_id,
    v_organization_id,
    v_object_names,
    v_now + interval '28 hours',
    'pending',
    v_now,
    v_now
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

  update public.walkthroughs walkthrough
  set deleted_at = coalesce(walkthrough.deleted_at, v_now), updated_at = v_now
  where walkthrough.id = p_walkthrough_id
    and walkthrough.owner_id = p_actor_id;
  if not found then
    raise exception 'unfinished upload rollback lost parent lock';
  end if;

  update private.walkthrough_upload_scaffolds scaffold
  set status = 'canceled', consumed_at = v_now, updated_at = v_now
  where scaffold.walkthrough_id = p_walkthrough_id;

  return v_storage_path;
end;
$$;

revoke all on function public.rollback_unfinished_walkthrough_upload(
  uuid, uuid, uuid, uuid
) from public, anon, authenticated, service_role;
grant execute on function public.rollback_unfinished_walkthrough_upload(
  uuid, uuid, uuid, uuid
) to service_role;

-- New floors added to an existing walkthrough cannot use
-- walkthrough_upload_scaffolds: that table intentionally has one row per new
-- walkthrough. Keep a separate durable proof row per newly-created floor so
-- finalization and cancellation can only consume the exact rows they created.
create table private.existing_floor_upload_scaffolds (
  floor_id uuid primary key,
  walkthrough_id uuid not null
    references public.walkthroughs(id) on delete cascade,
  asset_id uuid not null unique,
  preview_asset_id uuid unique,
  actor_id uuid not null,
  storage_path text not null,
  preview_storage_path text,
  status text not null default 'pending'
    check (status in ('pending', 'finalized', 'canceled')),
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((preview_asset_id is null) = (preview_storage_path is null)),
  check (preview_asset_id is null or preview_asset_id <> asset_id),
  check (
    (status = 'pending' and consumed_at is null)
    or (status in ('finalized', 'canceled') and consumed_at is not null)
  )
);

alter table private.existing_floor_upload_scaffolds enable row level security;
revoke all on private.existing_floor_upload_scaffolds
  from public, anon, authenticated, service_role;

create index existing_floor_upload_scaffolds_walkthrough_idx
  on private.existing_floor_upload_scaffolds(walkthrough_id, status);

create table private.existing_floor_upload_cleanup_outbox (
  cleanup_id uuid primary key default gen_random_uuid(),
  floor_id uuid not null,
  walkthrough_id uuid not null,
  owner_id uuid not null,
  object_names text[] not null check (cardinality(object_names) between 1 and 2),
  status text not null default 'pending' check (status in ('pending', 'completed')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  claim_id uuid,
  lease_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  check (
    (status = 'pending' and completed_at is null)
    or (status = 'completed' and completed_at is not null)
  ),
  check ((claim_id is null) = (lease_expires_at is null)),
  check (status = 'pending' or claim_id is null)
);
alter table private.existing_floor_upload_cleanup_outbox enable row level security;
revoke all on private.existing_floor_upload_cleanup_outbox
  from public, anon, authenticated, service_role;
create index existing_floor_upload_cleanup_outbox_pending_idx
  on private.existing_floor_upload_cleanup_outbox(
    next_attempt_at, created_at, cleanup_id
  ) where status = 'pending';

create or replace function private.floor_asset_cleanup_retry_delay(
  p_attempts integer
)
returns interval
language sql
immutable
set search_path = pg_catalog
as $$
  select interval '30 seconds' * power(
    2, least(greatest(coalesce(p_attempts, 1) - 1, 0), 10)
  );
$$;
revoke all on function private.floor_asset_cleanup_retry_delay(integer)
  from public, anon, authenticated, service_role;

create or replace function public.claim_existing_floor_upload_cleanup_batch(
  p_limit integer default 25
)
returns table(cleanup_id uuid, claim_id uuid, object_names text[])
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  return query
  with claimable as (
    select cleanup.cleanup_id
    from private.existing_floor_upload_cleanup_outbox cleanup
    where cleanup.status = 'pending'
      and cleanup.next_attempt_at <= now()
      and (
        cleanup.claim_id is null
        or cleanup.lease_expires_at <= now()
      )
    order by cleanup.next_attempt_at, cleanup.created_at, cleanup.cleanup_id
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  )
  update private.existing_floor_upload_cleanup_outbox cleanup
  set attempts = cleanup.attempts + 1,
      claim_id = gen_random_uuid(),
      lease_expires_at = now() + interval '2 minutes',
      next_attempt_at = now() + private.floor_asset_cleanup_retry_delay(
        cleanup.attempts + 1
      ),
      updated_at = now()
  from claimable
  where cleanup.cleanup_id = claimable.cleanup_id
  returning cleanup.cleanup_id, cleanup.claim_id, cleanup.object_names;
end;
$$;
revoke all on function public.claim_existing_floor_upload_cleanup_batch(integer)
  from public, anon, authenticated, service_role;
grant execute on function public.claim_existing_floor_upload_cleanup_batch(integer)
  to service_role;

create or replace function public.complete_existing_floor_upload_cleanup(
  p_cleanup_id uuid,
  p_claim_id uuid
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
  update private.existing_floor_upload_cleanup_outbox cleanup
  set status = 'completed', completed_at = coalesce(completed_at, now()),
      claim_id = null, lease_expires_at = null, updated_at = now()
  where cleanup.cleanup_id = p_cleanup_id
    and cleanup.status = 'pending'
    and cleanup.claim_id = p_claim_id;
  return found;
end;
$$;
revoke all on function public.complete_existing_floor_upload_cleanup(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.complete_existing_floor_upload_cleanup(uuid, uuid)
  to service_role;

create or replace function public.fail_existing_floor_upload_cleanup(
  p_cleanup_id uuid,
  p_claim_id uuid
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
  update private.existing_floor_upload_cleanup_outbox cleanup
  set claim_id = null, lease_expires_at = null, updated_at = now()
  where cleanup.cleanup_id = p_cleanup_id
    and cleanup.status = 'pending'
    and cleanup.claim_id = p_claim_id;
  return found;
end;
$$;
revoke all on function public.fail_existing_floor_upload_cleanup(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fail_existing_floor_upload_cleanup(uuid, uuid)
  to service_role;

create table private.pdf_preview_object_cleanup_outbox (
  storage_path text primary key check (length(storage_path) > 0),
  status text not null default 'pending' check (status in ('pending', 'completed')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  claim_id uuid,
  lease_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  check (
    (status = 'pending' and completed_at is null)
    or (status = 'completed' and completed_at is not null)
  ),
  check ((claim_id is null) = (lease_expires_at is null)),
  check (status = 'pending' or claim_id is null)
);
alter table private.pdf_preview_object_cleanup_outbox enable row level security;
revoke all on private.pdf_preview_object_cleanup_outbox
  from public, anon, authenticated, service_role;

create or replace function public.enqueue_pdf_preview_object_cleanup(
  p_storage_path text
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
  if p_storage_path is null or length(p_storage_path) = 0 then
    raise exception 'storage path required' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.floor_assets asset
    where asset.storage_path = p_storage_path and asset.deleted_at is null
  ) then
    raise exception 'storage path is still referenced' using errcode = '23514';
  end if;
  insert into private.pdf_preview_object_cleanup_outbox(storage_path)
  values (p_storage_path)
  on conflict (storage_path) do update
  set status = 'pending', completed_at = null,
      claim_id = null, lease_expires_at = null,
      next_attempt_at = now(), updated_at = now();
  return true;
end;
$$;
revoke all on function public.enqueue_pdf_preview_object_cleanup(text)
  from public, anon, authenticated, service_role;
grant execute on function public.enqueue_pdf_preview_object_cleanup(text)
  to service_role;

create or replace function public.claim_pdf_preview_object_cleanup_batch(
  p_limit integer default 25
)
returns table(cleanup_id text, claim_id uuid, object_names text[])
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  return query
  with claimable as (
    select cleanup.storage_path
    from private.pdf_preview_object_cleanup_outbox cleanup
    where cleanup.status = 'pending'
      and cleanup.next_attempt_at <= now()
      and (
        cleanup.claim_id is null
        or cleanup.lease_expires_at <= now()
      )
    order by cleanup.next_attempt_at, cleanup.created_at, cleanup.storage_path
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 25), 100))
  )
  update private.pdf_preview_object_cleanup_outbox cleanup
  set attempts = cleanup.attempts + 1,
      claim_id = gen_random_uuid(),
      lease_expires_at = now() + interval '2 minutes',
      next_attempt_at = now() + private.floor_asset_cleanup_retry_delay(
        cleanup.attempts + 1
      ),
      updated_at = now()
  from claimable
  where cleanup.storage_path = claimable.storage_path
  returning cleanup.storage_path, cleanup.claim_id, array[cleanup.storage_path];
end;
$$;
revoke all on function public.claim_pdf_preview_object_cleanup_batch(integer)
  from public, anon, authenticated, service_role;
grant execute on function public.claim_pdf_preview_object_cleanup_batch(integer)
  to service_role;

create or replace function public.complete_pdf_preview_object_cleanup(
  p_cleanup_id text,
  p_claim_id uuid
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
  update private.pdf_preview_object_cleanup_outbox cleanup
  set status = 'completed', completed_at = coalesce(completed_at, now()),
      claim_id = null, lease_expires_at = null, updated_at = now()
  where cleanup.storage_path = p_cleanup_id
    and cleanup.status = 'pending'
    and cleanup.claim_id = p_claim_id;
  return found;
end;
$$;
revoke all on function public.complete_pdf_preview_object_cleanup(text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.complete_pdf_preview_object_cleanup(text, uuid)
  to service_role;

create or replace function public.fail_pdf_preview_object_cleanup(
  p_cleanup_id text,
  p_claim_id uuid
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
  update private.pdf_preview_object_cleanup_outbox cleanup
  set claim_id = null, lease_expires_at = null, updated_at = now()
  where cleanup.storage_path = p_cleanup_id
    and cleanup.status = 'pending'
    and cleanup.claim_id = p_claim_id;
  return found;
end;
$$;
revoke all on function public.fail_pdf_preview_object_cleanup(text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fail_pdf_preview_object_cleanup(text, uuid)
  to service_role;

create or replace function private.create_existing_floor_upload_scaffold(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_actor_id uuid,
  p_floor_client_id text,
  p_asset_client_id text,
  p_name text,
  p_level_index integer,
  p_format text,
  p_storage_path text,
  p_original_filename text,
  p_preview_asset_id uuid default null,
  p_preview_asset_client_id text default null,
  p_preview_storage_path text default null,
  p_preview_width integer default null,
  p_preview_height integer default null
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_organization_id uuid;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_walkthrough_id is null
     or p_floor_id is null
     or p_asset_id is null
     or p_actor_id is null
     or p_format is null
     or p_floor_id = p_asset_id
     or p_floor_id = p_preview_asset_id
     or p_asset_id = p_preview_asset_id
     or nullif(trim(coalesce(p_floor_client_id, '')), '') is null
     or nullif(trim(coalesce(p_asset_client_id, '')), '') is null
     or nullif(trim(coalesce(p_name, '')), '') is null
     or p_level_index is null
     or p_level_index < -1000000
     or p_level_index > 1000000
     or nullif(trim(coalesce(p_storage_path, '')), '') is null
     or nullif(trim(coalesce(p_original_filename, '')), '') is null
     or position('/' || p_walkthrough_id::text || '/' in p_storage_path) = 0 then
    raise exception 'existing floor upload scaffold input is invalid'
      using errcode = '22023';
  end if;

  if p_format = 'pdf' then
    if p_preview_asset_id is null then
      if private.pdf_first_page_preview_enforced() then
        raise exception 'PDF uploads require a first-page preview'
          using errcode = '22023';
      end if;
    elsif nullif(trim(coalesce(p_preview_asset_client_id, '')), '') is null
       or nullif(trim(coalesce(p_preview_storage_path, '')), '') is null
       or p_preview_storage_path = p_storage_path
       or position(
         '/' || p_walkthrough_id::text || '/' in p_preview_storage_path
       ) = 0
       or p_preview_width is null
       or p_preview_width <= 0
       or p_preview_height is null
       or p_preview_height <= 0
       or greatest(p_preview_width, p_preview_height) > 1280 then
      raise exception 'PDF preview scaffold input is invalid'
        using errcode = '22023';
    end if;
  elsif p_format not in ('png', 'jpeg', 'webp')
        or p_preview_asset_id is not null
        or p_preview_asset_client_id is not null
        or p_preview_storage_path is not null
        or p_preview_width is not null
        or p_preview_height is not null then
    raise exception 'existing floor source format is invalid'
      using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('walkthrough-upload:' || p_walkthrough_id::text, 0)
  );
  v_organization_id := private.lock_actor_walkthrough_write_access(
    p_actor_id, p_walkthrough_id
  );

  if exists (
    select 1
    from private.existing_floor_upload_scaffolds scaffold
    where scaffold.floor_id = p_floor_id
       or scaffold.asset_id = p_asset_id
       or (
         p_preview_asset_id is not null
         and scaffold.preview_asset_id = p_preview_asset_id
       )
  ) then
    raise exception 'existing floor upload identity was already consumed'
      using errcode = '23505';
  end if;

  insert into public.floors(
    id,
    owner_id,
    organization_id,
    walkthrough_id,
    client_id,
    name,
    level_index,
    active_asset_id
  ) values (
    p_floor_id,
    p_actor_id,
    v_organization_id,
    p_walkthrough_id,
    p_floor_client_id,
    p_name,
    p_level_index,
    null
  );

  insert into public.floor_assets(
    id,
    owner_id,
    organization_id,
    walkthrough_id,
    floor_id,
    client_id,
    kind,
    format,
    storage_path,
    original_filename
  ) values (
    p_asset_id,
    p_actor_id,
    v_organization_id,
    p_walkthrough_id,
    p_floor_id,
    p_asset_client_id,
    'source',
    p_format,
    p_storage_path,
    p_original_filename
  );

  if p_preview_asset_id is not null then
    insert into public.floor_assets(
      id,
      owner_id,
      organization_id,
      walkthrough_id,
      floor_id,
      client_id,
      kind,
      format,
      storage_path,
      original_filename,
      width,
      height,
      source_asset_id
    ) values (
      p_preview_asset_id,
      p_actor_id,
      v_organization_id,
      p_walkthrough_id,
      p_floor_id,
      p_preview_asset_client_id,
      'raster',
      'jpeg',
      p_preview_storage_path,
      'first-page.jpg',
      p_preview_width,
      p_preview_height,
      p_asset_id
    );
  end if;

  insert into private.existing_floor_upload_scaffolds(
    floor_id,
    walkthrough_id,
    asset_id,
    preview_asset_id,
    actor_id,
    storage_path,
    preview_storage_path
  ) values (
    p_floor_id,
    p_walkthrough_id,
    p_asset_id,
    p_preview_asset_id,
    p_actor_id,
    p_storage_path,
    p_preview_storage_path
  );

  return true;
end;
$$;

revoke all on function private.create_existing_floor_upload_scaffold(
  uuid, uuid, uuid, uuid, text, text, text, integer, text, text, text,
  uuid, text, text, integer, integer
) from public, anon, authenticated, service_role;

create or replace function public.create_existing_floor_upload_scaffold(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_actor_id uuid,
  p_floor_client_id text,
  p_asset_client_id text,
  p_name text,
  p_level_index integer,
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
  perform pg_advisory_xact_lock(
    hashtextextended('walkthru:kal-360:preview-enforcement', 0)
  );
  if p_format = 'pdf' and private.pdf_first_page_preview_enforced() then
    raise exception 'PDF uploads require a first-page preview'
      using errcode = '22023';
  end if;

  return private.create_existing_floor_upload_scaffold(
    p_walkthrough_id,
    p_floor_id,
    p_asset_id,
    p_actor_id,
    p_floor_client_id,
    p_asset_client_id,
    p_name,
    p_level_index,
    p_format,
    p_storage_path,
    p_original_filename
  );
end;
$$;

revoke all on function public.create_existing_floor_upload_scaffold(
  uuid, uuid, uuid, uuid, text, text, text, integer, text, text, text
) from public, anon, authenticated, service_role;
grant execute on function public.create_existing_floor_upload_scaffold(
  uuid, uuid, uuid, uuid, text, text, text, integer, text, text, text
) to service_role;

create or replace function public.create_existing_floor_pdf_upload_scaffold(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_actor_id uuid,
  p_floor_client_id text,
  p_asset_client_id text,
  p_name text,
  p_level_index integer,
  p_storage_path text,
  p_original_filename text,
  p_preview_asset_id uuid,
  p_preview_asset_client_id text,
  p_preview_storage_path text,
  p_preview_width integer,
  p_preview_height integer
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

  return private.create_existing_floor_upload_scaffold(
    p_walkthrough_id,
    p_floor_id,
    p_asset_id,
    p_actor_id,
    p_floor_client_id,
    p_asset_client_id,
    p_name,
    p_level_index,
    'pdf',
    p_storage_path,
    p_original_filename,
    p_preview_asset_id,
    p_preview_asset_client_id,
    p_preview_storage_path,
    p_preview_width,
    p_preview_height
  );
end;
$$;

revoke all on function public.create_existing_floor_pdf_upload_scaffold(
  uuid, uuid, uuid, uuid, text, text, text, integer, text, text,
  uuid, text, text, integer, integer
) from public, anon, authenticated, service_role;
grant execute on function public.create_existing_floor_pdf_upload_scaffold(
  uuid, uuid, uuid, uuid, text, text, text, integer, text, text,
  uuid, text, text, integer, integer
) to service_role;

create or replace function public.rebind_existing_floor_upload_scaffold_path(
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
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if nullif(trim(coalesce(p_storage_path, '')), '') is null
     or position('/' || p_walkthrough_id::text || '/' in p_storage_path) = 0 then
    raise exception 'existing floor source path is invalid'
      using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('walkthrough-upload:' || p_walkthrough_id::text, 0)
  );
  perform private.lock_actor_walkthrough_write_access(
    p_actor_id, p_walkthrough_id
  );
  perform 1
  from private.existing_floor_upload_scaffolds scaffold
  where scaffold.walkthrough_id = p_walkthrough_id
    and scaffold.floor_id = p_floor_id
    and scaffold.asset_id = p_asset_id
    and scaffold.actor_id = p_actor_id
    and scaffold.status = 'pending'
    and scaffold.preview_storage_path is distinct from p_storage_path
  for update;
  if not found then
    raise exception 'existing floor upload scaffold is not pending'
      using errcode = '55000';
  end if;

  update public.floor_assets asset
  set storage_path = p_storage_path, updated_at = now()
  where asset.id = p_asset_id
    and asset.walkthrough_id = p_walkthrough_id
    and asset.floor_id = p_floor_id
    and asset.owner_id = p_actor_id
    and asset.kind = 'source'
    and asset.deleted_at is null;
  if not found then
    raise exception 'existing floor upload scaffold changed'
      using errcode = '55000';
  end if;

  update private.existing_floor_upload_scaffolds scaffold
  set storage_path = p_storage_path, updated_at = now()
  where scaffold.floor_id = p_floor_id;

  return true;
end;
$$;

revoke all on function public.rebind_existing_floor_upload_scaffold_path(
  uuid, uuid, uuid, uuid, text
) from public, anon, authenticated, service_role;
grant execute on function public.rebind_existing_floor_upload_scaffold_path(
  uuid, uuid, uuid, uuid, text
) to service_role;

create or replace function public.rebind_existing_floor_pdf_preview_path(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_preview_asset_id uuid,
  p_actor_id uuid,
  p_storage_path text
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
  if nullif(trim(coalesce(p_storage_path, '')), '') is null
     or position('/' || p_walkthrough_id::text || '/' in p_storage_path) = 0 then
    raise exception 'existing floor PDF preview path is invalid'
      using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('walkthrough-upload:' || p_walkthrough_id::text, 0)
  );
  perform private.lock_actor_walkthrough_write_access(
    p_actor_id, p_walkthrough_id
  );
  perform 1
  from private.existing_floor_upload_scaffolds scaffold
  where scaffold.walkthrough_id = p_walkthrough_id
    and scaffold.floor_id = p_floor_id
    and scaffold.asset_id = p_asset_id
    and scaffold.preview_asset_id = p_preview_asset_id
    and scaffold.actor_id = p_actor_id
    and scaffold.status = 'pending'
    and scaffold.storage_path is distinct from p_storage_path
  for update;
  if not found then
    raise exception 'existing floor PDF upload scaffold is not pending'
      using errcode = '55000';
  end if;

  update public.floor_assets preview
  set storage_path = p_storage_path, updated_at = now()
  where preview.id = p_preview_asset_id
    and preview.walkthrough_id = p_walkthrough_id
    and preview.floor_id = p_floor_id
    and preview.owner_id = p_actor_id
    and preview.kind = 'raster'
    and preview.format = 'jpeg'
    and preview.original_filename = 'first-page.jpg'
    and preview.source_asset_id = p_asset_id
    and preview.deleted_at is null;
  if not found then
    raise exception 'existing floor PDF upload scaffold changed'
      using errcode = '55000';
  end if;

  update private.existing_floor_upload_scaffolds scaffold
  set preview_storage_path = p_storage_path, updated_at = now()
  where scaffold.floor_id = p_floor_id;

  return true;
end;
$$;

revoke all on function public.rebind_existing_floor_pdf_preview_path(
  uuid, uuid, uuid, uuid, uuid, text
) from public, anon, authenticated, service_role;
grant execute on function public.rebind_existing_floor_pdf_preview_path(
  uuid, uuid, uuid, uuid, uuid, text
) to service_role;

create or replace function private.finalize_existing_floor_upload_scaffold(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_preview_asset_id uuid,
  p_actor_id uuid,
  p_storage_path text,
  p_preview_storage_path text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, storage, pg_temp
as $$
declare
  v_scaffold private.existing_floor_upload_scaffolds%rowtype;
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
  select scaffold.* into v_scaffold
  from private.existing_floor_upload_scaffolds scaffold
  where scaffold.walkthrough_id = p_walkthrough_id
    and scaffold.floor_id = p_floor_id
    and scaffold.asset_id = p_asset_id
    and scaffold.preview_asset_id is not distinct from p_preview_asset_id
    and scaffold.actor_id = p_actor_id
    and scaffold.storage_path = p_storage_path
    and scaffold.preview_storage_path is not distinct from p_preview_storage_path
  for update;
  if not found or v_scaffold.status = 'canceled' then
    raise exception 'existing floor upload scaffold changed'
      using errcode = '55000';
  end if;

  perform 1
  from public.floors floor
  join public.floor_assets source
    on source.id = p_asset_id
   and source.walkthrough_id = floor.walkthrough_id
   and source.floor_id = floor.id
  where floor.id = p_floor_id
    and floor.walkthrough_id = p_walkthrough_id
    and floor.owner_id = p_actor_id
    and floor.deleted_at is null
    and source.owner_id = p_actor_id
    and source.kind = 'source'
    and source.storage_path = p_storage_path
    and source.deleted_at is null
    and (
      (
        p_preview_asset_id is null
        and (
          source.format in ('png', 'jpeg', 'webp')
          or (
            source.format = 'pdf'
            and not private.pdf_first_page_preview_enforced()
          )
        )
      )
      or (
        p_preview_asset_id is not null
        and source.format = 'pdf'
        and exists (
          select 1
          from public.floor_assets preview
          where preview.id = p_preview_asset_id
            and preview.walkthrough_id = p_walkthrough_id
            and preview.floor_id = p_floor_id
            and preview.owner_id = p_actor_id
            and preview.kind = 'raster'
            and preview.format = 'jpeg'
            and preview.original_filename = 'first-page.jpg'
            and preview.storage_path = p_preview_storage_path
            and preview.source_asset_id = p_asset_id
            and preview.deleted_at is null
        )
      )
    )
  for update of floor, source;
  if not found then
    raise exception 'existing floor upload scaffold changed'
      using errcode = '55000';
  end if;

  if p_preview_asset_id is not null then
    perform 1
    from public.floor_assets preview
    where preview.id = p_preview_asset_id
      and preview.walkthrough_id = p_walkthrough_id
      and preview.floor_id = p_floor_id
      and preview.owner_id = p_actor_id
      and preview.kind = 'raster'
      and preview.format = 'jpeg'
      and preview.original_filename = 'first-page.jpg'
      and preview.storage_path = p_preview_storage_path
      and preview.source_asset_id = p_asset_id
      and preview.deleted_at is null
    for update;
    if not found then
      raise exception 'existing floor PDF preview changed'
        using errcode = '55000';
    end if;
  end if;

  if not exists (
    select 1 from storage.objects object
    where object.bucket_id = 'walkthrough-assets'
      and object.name = p_storage_path
  ) or (
    p_preview_storage_path is not null
    and not exists (
      select 1 from storage.objects object
      where object.bucket_id = 'walkthrough-assets'
        and object.name = p_preview_storage_path
    )
  ) then
    raise exception 'existing floor upload objects are missing'
      using errcode = '55000';
  end if;

  if p_preview_asset_id is not null
     and not private.pdf_first_page_preview_is_attested(
       p_preview_asset_id,
       p_preview_storage_path
     ) then
    raise exception 'PDF preview requires a validated byte attestation'
      using errcode = '55000';
  end if;

  if v_scaffold.status = 'finalized' then
    perform 1
    from public.floors floor
    where floor.id = p_floor_id
      and floor.walkthrough_id = p_walkthrough_id
      and floor.active_asset_id = p_asset_id;
    if not found then
      raise exception 'finalized existing floor upload changed'
        using errcode = '55000';
    end if;
    return true;
  end if;

  update public.floors floor
  set active_asset_id = p_asset_id, updated_at = now()
  where floor.id = p_floor_id
    and floor.walkthrough_id = p_walkthrough_id
    and floor.active_asset_id is null
    and floor.deleted_at is null;
  if not found then
    raise exception 'existing floor cannot be activated'
      using errcode = '55000';
  end if;

  update private.existing_floor_upload_scaffolds scaffold
  set status = 'finalized', consumed_at = now(), updated_at = now()
  where scaffold.floor_id = p_floor_id and scaffold.status = 'pending';
  if not found then
    raise exception 'existing floor upload scaffold is not pending'
      using errcode = '55000';
  end if;

  return true;
end;
$$;

revoke all on function private.finalize_existing_floor_upload_scaffold(
  uuid, uuid, uuid, uuid, uuid, text, text
) from public, anon, authenticated, service_role;

create or replace function public.finalize_existing_floor_upload_scaffold(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_actor_id uuid,
  p_storage_path text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, storage, pg_temp
as $$
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  return private.finalize_existing_floor_upload_scaffold(
    p_walkthrough_id,
    p_floor_id,
    p_asset_id,
    null,
    p_actor_id,
    p_storage_path,
    null
  );
end;
$$;

revoke all on function public.finalize_existing_floor_upload_scaffold(
  uuid, uuid, uuid, uuid, text
) from public, anon, authenticated, service_role;
grant execute on function public.finalize_existing_floor_upload_scaffold(
  uuid, uuid, uuid, uuid, text
) to service_role;

create or replace function public.finalize_existing_floor_pdf_upload_scaffold(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_preview_asset_id uuid,
  p_actor_id uuid,
  p_storage_path text,
  p_preview_storage_path text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, storage, pg_temp
as $$
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  return private.finalize_existing_floor_upload_scaffold(
    p_walkthrough_id,
    p_floor_id,
    p_asset_id,
    p_preview_asset_id,
    p_actor_id,
    p_storage_path,
    p_preview_storage_path
  );
end;
$$;

revoke all on function public.finalize_existing_floor_pdf_upload_scaffold(
  uuid, uuid, uuid, uuid, uuid, text, text
) from public, anon, authenticated, service_role;
grant execute on function public.finalize_existing_floor_pdf_upload_scaffold(
  uuid, uuid, uuid, uuid, uuid, text, text
) to service_role;

create or replace function public.rollback_existing_floor_upload(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_actor_id uuid
)
returns text[]
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_scaffold private.existing_floor_upload_scaffolds%rowtype;
  v_paths text[];
  v_reference record;
  v_has_referencing_rows boolean;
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
  select scaffold.* into v_scaffold
  from private.existing_floor_upload_scaffolds scaffold
  where scaffold.walkthrough_id = p_walkthrough_id
    and scaffold.floor_id = p_floor_id
    and scaffold.asset_id = p_asset_id
    and scaffold.actor_id = p_actor_id
  for update;
  if not found or v_scaffold.status = 'finalized' then
    return null;
  end if;

  v_paths := array_remove(
    array[v_scaffold.storage_path, v_scaffold.preview_storage_path],
    null
  );
  if v_scaffold.status = 'canceled' then
    return v_paths;
  end if;

  perform 1
  from public.floors floor
  where floor.id = p_floor_id
    and floor.walkthrough_id = p_walkthrough_id
    and floor.owner_id = p_actor_id
    and floor.active_asset_id is null
    and floor.deleted_at is null
  for update;
  if not found
     or exists (
       select 1 from public.floor_assets asset
       where asset.floor_id = p_floor_id
         and asset.walkthrough_id = p_walkthrough_id
         and asset.id <> p_asset_id
         and asset.id is distinct from v_scaffold.preview_asset_id
     ) then
    return null;
  end if;

  -- Refuse to cascade or null out any content attached after scaffolding. Use
  -- the FK catalog so future floor-owned tables inherit this safety boundary.
  for v_reference in
    select
      referencing_namespace.nspname schema_name,
      referencing_table.relname table_name,
      referencing_column.attname column_name
    from pg_constraint constraint_row
    join pg_class referencing_table
      on referencing_table.oid = constraint_row.conrelid
    join pg_namespace referencing_namespace
      on referencing_namespace.oid = referencing_table.relnamespace
    join pg_class referenced_table
      on referenced_table.oid = constraint_row.confrelid
    join pg_namespace referenced_namespace
      on referenced_namespace.oid = referenced_table.relnamespace
    join lateral unnest(constraint_row.conkey) with ordinality referencing_key(
      attnum, position
    ) on true
    join lateral unnest(constraint_row.confkey) with ordinality referenced_key(
      attnum, position
    ) on referenced_key.position = referencing_key.position
    join pg_attribute referencing_column
      on referencing_column.attrelid = referencing_table.oid
     and referencing_column.attnum = referencing_key.attnum
    join pg_attribute referenced_column
      on referenced_column.attrelid = referenced_table.oid
     and referenced_column.attnum = referenced_key.attnum
    where constraint_row.contype = 'f'
      and referenced_namespace.nspname = 'public'
      and referenced_table.relname = 'floors'
      and referenced_column.attname = 'id'
      and not (
        referencing_namespace.nspname = 'public'
        and referencing_table.relname = 'floor_assets'
      )
  loop
    execute format(
      'select exists (select 1 from %I.%I where %I = $1)',
      v_reference.schema_name,
      v_reference.table_name,
      v_reference.column_name
    ) into v_has_referencing_rows using p_floor_id;
    if v_has_referencing_rows then
      return null;
    end if;
  end loop;

  perform 1
  from public.floor_assets source
  where source.id = p_asset_id
    and source.walkthrough_id = p_walkthrough_id
    and source.floor_id = p_floor_id
    and source.owner_id = p_actor_id
    and source.kind = 'source'
    and source.storage_path = v_scaffold.storage_path
    and source.deleted_at is null
    and (
      (
        v_scaffold.preview_asset_id is null
        and source.format in ('png', 'jpeg', 'webp', 'pdf')
      )
      or (
        v_scaffold.preview_asset_id is not null
        and source.format = 'pdf'
        and exists (
          select 1 from public.floor_assets preview
          where preview.id = v_scaffold.preview_asset_id
            and preview.walkthrough_id = p_walkthrough_id
            and preview.floor_id = p_floor_id
            and preview.owner_id = p_actor_id
            and preview.kind = 'raster'
            and preview.format = 'jpeg'
            and preview.original_filename = 'first-page.jpg'
            and preview.storage_path = v_scaffold.preview_storage_path
            and preview.source_asset_id = p_asset_id
            and preview.deleted_at is null
        )
      )
    )
  for update;
  if not found then
    return null;
  end if;

  if v_scaffold.preview_asset_id is not null then
    perform 1
    from public.floor_assets preview
    where preview.id = v_scaffold.preview_asset_id
      and preview.walkthrough_id = p_walkthrough_id
      and preview.floor_id = p_floor_id
      and preview.owner_id = p_actor_id
      and preview.kind = 'raster'
      and preview.format = 'jpeg'
      and preview.original_filename = 'first-page.jpg'
      and preview.storage_path = v_scaffold.preview_storage_path
      and preview.source_asset_id = p_asset_id
      and preview.deleted_at is null
    for update;
    if not found then
      return null;
    end if;
  end if;

  update private.existing_floor_upload_scaffolds scaffold
  set status = 'canceled', consumed_at = now(), updated_at = now()
  where scaffold.floor_id = p_floor_id and scaffold.status = 'pending';
  if not found then
    return null;
  end if;

  insert into private.existing_floor_upload_cleanup_outbox(
    floor_id, walkthrough_id, owner_id, object_names
  ) values (
    p_floor_id, p_walkthrough_id, p_actor_id, v_paths
  );

  delete from public.floor_assets preview
  where preview.id = v_scaffold.preview_asset_id
    and preview.floor_id = p_floor_id
    and preview.walkthrough_id = p_walkthrough_id;
  delete from public.floor_assets source
  where source.id = p_asset_id
    and source.floor_id = p_floor_id
    and source.walkthrough_id = p_walkthrough_id;
  delete from public.floors floor
  where floor.id = p_floor_id
    and floor.walkthrough_id = p_walkthrough_id
    and floor.active_asset_id is null;
  if not found then
    raise exception 'existing floor upload rollback lost floor lock';
  end if;

  return v_paths;
end;
$$;

revoke all on function public.rollback_existing_floor_upload(
  uuid, uuid, uuid, uuid
) from public, anon, authenticated, service_role;
grant execute on function public.rollback_existing_floor_upload(
  uuid, uuid, uuid, uuid
) to service_role;

-- A marker preview is mutable while its upload scaffold is pending, so the
-- signed upload can finish or retry. Once finalized (or backfilled without a
-- pending scaffold), only the service cleanup path may mutate the object.
create or replace function private.is_finalized_pdf_preview_storage_object(
  p_storage_path text
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, private
as $$
  select exists (
    select 1
    from public.floor_assets preview
    where preview.storage_path = p_storage_path
      and preview.kind = 'raster'
      and preview.format = 'jpeg'
      and preview.original_filename = 'first-page.jpg'
      and preview.deleted_at is null
      and not exists (
        select 1
        from private.walkthrough_upload_scaffolds scaffold
        where scaffold.asset_id = preview.source_asset_id
          and scaffold.status = 'pending'
      )
      and not exists (
        select 1
        from private.existing_floor_upload_scaffolds scaffold
        where scaffold.preview_asset_id = preview.id
          and scaffold.status = 'pending'
      )
  );
$$;
revoke all on function private.is_finalized_pdf_preview_storage_object(text)
  from public, anon, authenticated, service_role;
grant execute on function private.is_finalized_pdf_preview_storage_object(text)
  to authenticated;

create policy floor_assets_finalized_preview_update_guard
  on public.floor_assets as restrictive
  for update to authenticated
  using (
    not private.is_finalized_pdf_preview_storage_object(storage_path)
  )
  with check (
    not private.is_finalized_pdf_preview_storage_object(storage_path)
  );

create policy floor_assets_finalized_preview_delete_guard
  on public.floor_assets as restrictive
  for delete to authenticated
  using (
    not private.is_finalized_pdf_preview_storage_object(storage_path)
  );

drop policy if exists walkthrough_assets_owner_delete on storage.objects;
create policy walkthrough_assets_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and not private.is_finalized_pdf_preview_storage_object(name)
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
    and not private.is_finalized_pdf_preview_storage_object(name)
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
    and not private.is_finalized_pdf_preview_storage_object(name)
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

-- Defined after both scaffold tables exist so PostgreSQL validates every
-- referenced relation when check_function_bodies is enabled.
create or replace function public.activate_pdf_first_page_preview_enforcement()
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, storage, pg_temp
as $$
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(
    hashtextextended('walkthru:kal-360:preview-enforcement', 0)
  );
  if private.pdf_first_page_preview_enforced() then
    return true;
  end if;

  if exists (
    select 1
    from public.floors floor
    join public.floor_assets source on source.id = floor.active_asset_id
    where floor.deleted_at is null
      and source.deleted_at is null
      and source.kind = 'source'
      and source.format = 'pdf'
      and (
        select count(*)
        from public.floor_assets preview
        where preview.source_asset_id = source.id
          and preview.kind = 'raster'
          and preview.format = 'jpeg'
          and preview.original_filename = 'first-page.jpg'
          and preview.deleted_at is null
      ) <> 1
  ) then
    raise exception 'active PDF requires exactly one live first-page preview'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.floors floor
    join public.floor_assets source on source.id = floor.active_asset_id
    join public.floor_assets preview
      on preview.source_asset_id = source.id
     and preview.kind = 'raster'
     and preview.format = 'jpeg'
     and preview.original_filename = 'first-page.jpg'
     and preview.deleted_at is null
    where floor.deleted_at is null
      and source.deleted_at is null
      and source.kind = 'source'
      and source.format = 'pdf'
      and not exists (
        select 1
        from storage.objects object
        where object.bucket_id = 'walkthrough-assets'
          and object.name = preview.storage_path
      )
  ) then
    raise exception 'active PDF preview storage object is missing'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.floors floor
    join public.floor_assets source on source.id = floor.active_asset_id
    join public.floor_assets preview
      on preview.source_asset_id = source.id
     and preview.kind = 'raster'
     and preview.format = 'jpeg'
     and preview.original_filename = 'first-page.jpg'
     and preview.deleted_at is null
    where floor.deleted_at is null
      and source.deleted_at is null
      and source.kind = 'source'
      and source.format = 'pdf'
      and not private.pdf_first_page_preview_is_attested(
        preview.id,
        preview.storage_path
      )
  ) then
    raise exception 'active PDF preview requires a validated byte attestation'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from private.walkthrough_upload_scaffolds scaffold
    join public.floor_assets source on source.id = scaffold.asset_id
    where scaffold.status = 'pending'
      and source.kind = 'source'
      and source.format = 'pdf'
      and source.deleted_at is null
      and not exists (
        select 1 from public.floor_assets preview
        where preview.source_asset_id = source.id
          and preview.kind = 'raster'
          and preview.format = 'jpeg'
          and preview.original_filename = 'first-page.jpg'
          and preview.deleted_at is null
      )
  ) or exists (
    select 1
    from private.existing_floor_upload_scaffolds scaffold
    join public.floor_assets source on source.id = scaffold.asset_id
    where scaffold.status = 'pending'
      and source.kind = 'source'
      and source.format = 'pdf'
      and source.deleted_at is null
      and scaffold.preview_asset_id is null
  ) then
    raise exception 'pending legacy PDF uploads must finish before enforcement'
      using errcode = '55000';
  end if;

  update private.pdf_first_page_preview_rollout
  set enforce_previews = true, enforced_at = now(), updated_at = now()
  where singleton;
  return true;
end;
$$;
revoke all on function public.activate_pdf_first_page_preview_enforcement()
  from public, anon, authenticated, service_role;
grant execute on function public.activate_pdf_first_page_preview_enforcement()
  to service_role;

create or replace function public.get_public_share_walkthrough(p_token text)
returns table (
  link_created_at timestamptz,
  link_expires_at timestamptz,
  walkthrough jsonb,
  floors jsonb,
  nodes jsonb,
  media_assets jsonb,
  notes jsonb,
  audio_recordings jsonb,
  transcripts jsonb,
  action_items jsonb,
  imported_pdf_annotation_edits jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_share record;
begin
  if nullif(btrim(p_token), '') is null or length(p_token) > 512 then
    return;
  end if;

  update public.share_links link
  set view_count = link.view_count + 1,
      last_viewed_at = now()
  from public.walkthroughs walkthrough
  where link.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and link.revoked_at is null
    and link.expires_at > now()
    and walkthrough.id = link.walkthrough_id
    and walkthrough.deleted_at is null
  returning link.walkthrough_id, link.created_at, link.expires_at
    into v_share;
  if not found then
    return;
  end if;

  return query
  with public_walkthrough as (
    select
      walkthrough.id,
      walkthrough.name,
      walkthrough.address,
      walkthrough.status,
      walkthrough.updated_at,
      walkthrough.owner_id
    from public.walkthroughs walkthrough
    where walkthrough.id = v_share.walkthrough_id
      and walkthrough.deleted_at is null
  ),
  public_floors as (
    select
      floor.id,
      floor.name,
      floor.level_index,
      floor.active_asset_id,
      coalesce(
        (
          select jsonb_agg(to_jsonb(asset_row) order by asset_row.kind, asset_row.id)
          from (
            select
              asset.id,
              asset.kind,
              asset.format,
              asset.storage_path,
              asset.original_filename,
              asset.width,
              asset.height,
              asset.source_asset_id
            from public.floor_assets asset
            where asset.walkthrough_id = v_share.walkthrough_id
              and asset.floor_id = floor.id
              and asset.deleted_at is null
            order by asset.kind, asset.id
          ) asset_row
        ),
        '[]'::jsonb
      ) floor_assets
    from public.floors floor
    where floor.walkthrough_id = v_share.walkthrough_id
      and floor.deleted_at is null
  ),
  public_nodes as (
    select
      node.id,
      node.floor_id,
      node.title,
      node.page_index,
      node.x_pct,
      node.y_pct,
      node.x,
      node.y,
      node.updated_at,
      node.node_type_id,
      node.created_during_recording_id
    from public.nodes node
    where node.walkthrough_id = v_share.walkthrough_id
      and node.deleted_at is null
  ),
  public_media_assets as (
    select
      media.id,
      media.kind,
      media.node_id,
      media.captured_at_ms,
      media.storage_path,
      media.created_during_recording_id
    from public.media_assets media
    where media.walkthrough_id = v_share.walkthrough_id
      and media.deleted_at is null
  ),
  public_notes as (
    select
      note.id,
      note.node_id,
      note.floor_id,
      note.walkthrough_id,
      note.input_kind,
      note.text,
      note.updated_at,
      note.created_during_recording_id
    from public.notes note
    where note.walkthrough_id = v_share.walkthrough_id
      and note.deleted_at is null
  ),
  public_audio_recordings as (
    select
      recording.id,
      recording.duration_ms,
      recording.storage_path,
      recording.started_at,
      recording.ended_at,
      recording.paused_at,
      recording.paused_duration_ms
    from public.audio_recordings recording
    where recording.walkthrough_id = v_share.walkthrough_id
      and recording.deleted_at is null
  ),
  public_transcripts as (
    select
      transcript.id,
      transcript.recording_id,
      transcript.kind,
      transcript.storage_path,
      transcript.created_at
    from public.transcripts transcript
    where transcript.walkthrough_id = v_share.walkthrough_id
      and transcript.deleted_at is null
  ),
  public_action_items as (
    select
      item.id,
      item.transcript_id,
      item.title,
      item.status,
      item.created_at
    from public.action_items item
    where item.walkthrough_id = v_share.walkthrough_id
      and item.deleted_at is null
  ),
  public_imported_pdf_annotation_edits as (
    select
      edit.walkthrough_id,
      edit.floor_id,
      edit.asset_id,
      edit.source_asset_id,
      edit.page_index,
      edit.source_annotation_id,
      edit.left_pct,
      edit.top_pct,
      edit.width_pct,
      edit.height_pct,
      edit.rotation_deg,
      edit.hidden,
      edit.revision,
      edit.updated_at
    from public.imported_pdf_annotation_edits edit
    join public.floors floor
      on floor.id = edit.floor_id
     and floor.walkthrough_id = edit.walkthrough_id
     and floor.active_asset_id = edit.asset_id
     and floor.deleted_at is null
    join public.floor_assets asset
      on asset.id = edit.asset_id
     and asset.walkthrough_id = edit.walkthrough_id
     and asset.floor_id = edit.floor_id
     and asset.format = 'pdf'
     and asset.deleted_at is null
     and coalesce(asset.source_asset_id, asset.id) = edit.source_asset_id
    join public.floor_assets source
      on source.id = edit.source_asset_id
     and source.walkthrough_id = edit.walkthrough_id
     and source.floor_id = edit.floor_id
     and source.kind = 'source'
     and source.format = 'pdf'
     and source.deleted_at is null
    where edit.walkthrough_id = v_share.walkthrough_id
    order by edit.asset_id, edit.page_index, edit.source_annotation_id
    limit 10000
  )
  select
    v_share.created_at,
    v_share.expires_at,
    (
      select to_jsonb(walkthrough_record)
      from public_walkthrough walkthrough_record
    ),
    coalesce(
      (
        select jsonb_agg(to_jsonb(floor) order by floor.level_index)
        from public_floors floor
      ),
      '[]'::jsonb
    ),
    coalesce(
      (
        select jsonb_agg(to_jsonb(node) order by node.updated_at desc)
        from public_nodes node
      ),
      '[]'::jsonb
    ),
    coalesce(
      (
        select jsonb_agg(to_jsonb(media) order by media.captured_at_ms)
        from public_media_assets media
      ),
      '[]'::jsonb
    ),
    coalesce(
      (
        select jsonb_agg(to_jsonb(note) order by note.updated_at desc)
        from public_notes note
      ),
      '[]'::jsonb
    ),
    coalesce(
      (
        select jsonb_agg(to_jsonb(recording) order by recording.started_at desc)
        from public_audio_recordings recording
      ),
      '[]'::jsonb
    ),
    coalesce(
      (
        select jsonb_agg(to_jsonb(transcript) order by transcript.created_at desc)
        from public_transcripts transcript
      ),
      '[]'::jsonb
    ),
    coalesce(
      (
        select jsonb_agg(to_jsonb(item) order by item.created_at desc)
        from public_action_items item
      ),
      '[]'::jsonb
    ),
    coalesce(
      (
        select jsonb_agg(
          to_jsonb(edit)
          order by edit.asset_id, edit.page_index, edit.source_annotation_id
        )
        from public_imported_pdf_annotation_edits edit
      ),
      '[]'::jsonb
    );
end;
$$;

revoke all on function public.get_public_share_walkthrough(text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_public_share_walkthrough(text)
  to service_role;

notify pgrst, 'reload schema';

commit;
