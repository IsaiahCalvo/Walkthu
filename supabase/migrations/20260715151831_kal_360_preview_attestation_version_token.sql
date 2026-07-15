begin;
set local lock_timeout = '5s';
set local statement_timeout = '2min';

select pg_advisory_xact_lock(
  hashtextextended('walkthru:kal-360:preview-enforcement', 0)
);

create or replace function private.pdf_first_page_preview_storage_version_token(
  p_storage_object_id uuid,
  p_storage_updated_at timestamptz,
  p_storage_metadata jsonb
)
returns text
language sql
immutable
set search_path = pg_catalog, extensions, pg_temp
as $$
  select encode(
    extensions.digest(
      uuid_send(p_storage_object_id)
      || timestamptz_send(p_storage_updated_at)
      || case
        when p_storage_metadata is null then decode('00', 'hex')
        else decode('01', 'hex') || convert_to(p_storage_metadata::text, 'UTF8')
      end,
      'sha256'
    ),
    'hex'
  );
$$;
revoke all on function private.pdf_first_page_preview_storage_version_token(
  uuid, timestamptz, jsonb
) from public, anon, authenticated, service_role;

create or replace function public.get_pdf_first_page_preview_storage_version_token(
  p_storage_path text
)
returns table(storage_version_token text)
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
  select private.pdf_first_page_preview_storage_version_token(
    object.id,
    object.updated_at,
    object.metadata
  )
  from storage.objects object
  where object.bucket_id = 'walkthrough-assets'
    and object.name = p_storage_path;
end;
$$;
revoke all on function public.get_pdf_first_page_preview_storage_version_token(text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_pdf_first_page_preview_storage_version_token(text)
  to service_role;

create or replace function public.attest_pdf_first_page_preview_version(
  p_preview_asset_id uuid,
  p_source_asset_id uuid,
  p_storage_path text,
  p_width integer,
  p_height integer,
  p_byte_size bigint,
  p_sha256 text,
  p_storage_version_token text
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
  v_storage_version_token text;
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
     or p_storage_version_token !~ '^[0-9a-f]{64}$' then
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

  select
    object.id,
    object.updated_at,
    object.metadata,
    private.pdf_first_page_preview_storage_version_token(
      object.id,
      object.updated_at,
      object.metadata
    )
    into
      v_storage_object_id,
      v_storage_updated_at,
      v_storage_metadata,
      v_storage_version_token
  from storage.objects object
  where object.bucket_id = 'walkthrough-assets'
    and object.name = p_storage_path
  for share;
  if not found
     or v_storage_object_id is null
     or v_storage_updated_at is null then
    raise exception 'PDF preview storage object is missing'
      using errcode = '55000';
  end if;
  if v_storage_version_token is distinct from p_storage_version_token then
    raise exception 'PDF preview storage version changed'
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
revoke all on function public.attest_pdf_first_page_preview_version(
  uuid, uuid, text, integer, integer, bigint, text, text
) from public, anon, authenticated, service_role;
grant execute on function public.attest_pdf_first_page_preview_version(
  uuid, uuid, text, integer, integer, bigint, text, text
) to service_role;

create or replace function public.publish_pdf_first_page_preview_attestation(
  p_preview_asset_id uuid,
  p_source_asset_id uuid,
  p_client_id uuid,
  p_storage_path text,
  p_width integer,
  p_height integer,
  p_byte_size bigint,
  p_sha256 text,
  p_storage_version_token text,
  p_expected_previous_storage_path text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
declare
  v_source public.floor_assets%rowtype;
  v_preview public.floor_assets%rowtype;
  v_previous_storage_path text;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_preview_asset_id is null
     or p_source_asset_id is null
     or p_client_id is null
     or nullif(trim(coalesce(p_storage_path, '')), '') is null then
    raise exception 'PDF preview publication input is invalid'
      using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('walkthru:kal-360:preview-enforcement', 0)
  );
  select source.* into v_source
  from public.floor_assets source
  where source.id = p_source_asset_id
  for key share;
  if not found
     or v_source.kind <> 'source'
     or v_source.format <> 'pdf'
     or v_source.deleted_at is not null then
    raise exception 'live source PDF required' using errcode = '55000';
  end if;

  select preview.* into v_preview
  from public.floor_assets preview
  where preview.id = p_preview_asset_id
  for update;
  if found then
    if v_preview.source_asset_id is distinct from p_source_asset_id
       or v_preview.kind <> 'raster'
       or v_preview.format <> 'jpeg'
       or v_preview.original_filename <> 'first-page.jpg'
       or v_preview.deleted_at is not null
       or v_preview.owner_id is distinct from v_source.owner_id
       or v_preview.organization_id is distinct from v_source.organization_id
       or v_preview.walkthrough_id is distinct from v_source.walkthrough_id
       or v_preview.floor_id is distinct from v_source.floor_id
       or p_expected_previous_storage_path is null
       or v_preview.storage_path is distinct from p_expected_previous_storage_path then
      raise exception 'PDF preview repair state changed' using errcode = '55000';
    end if;
    v_previous_storage_path := v_preview.storage_path;
    update public.floor_assets preview
    set storage_path = p_storage_path,
        width = p_width,
        height = p_height,
        updated_at = now()
    where preview.id = p_preview_asset_id;
  else
    if p_expected_previous_storage_path is not null then
      raise exception 'PDF preview repair row is missing' using errcode = '55000';
    end if;
    insert into public.floor_assets(
      id, owner_id, organization_id, walkthrough_id, floor_id, client_id,
      version, kind, format, storage_path, original_filename, width, height,
      source_asset_id
    ) values (
      p_preview_asset_id, v_source.owner_id, v_source.organization_id,
      v_source.walkthrough_id, v_source.floor_id, p_client_id::text, 1, 'raster',
      'jpeg', p_storage_path, 'first-page.jpg', p_width, p_height,
      p_source_asset_id
    );
  end if;

  perform public.attest_pdf_first_page_preview_version(
    p_preview_asset_id,
    p_source_asset_id,
    p_storage_path,
    p_width,
    p_height,
    p_byte_size,
    p_sha256,
    p_storage_version_token
  );

  if v_previous_storage_path is not null
     and v_previous_storage_path is distinct from p_storage_path then
    perform public.enqueue_pdf_preview_object_cleanup(v_previous_storage_path);
  end if;
  return v_previous_storage_path;
end;
$$;
revoke all on function public.publish_pdf_first_page_preview_attestation(
  uuid, uuid, uuid, text, integer, integer, bigint, text, text, text
) from public, anon, authenticated, service_role;
grant execute on function public.publish_pdf_first_page_preview_attestation(
  uuid, uuid, uuid, text, integer, integer, bigint, text, text, text
) to service_role;

create or replace function public.pdf_first_page_preview_publication_current(
  p_preview_asset_id uuid,
  p_source_asset_id uuid,
  p_storage_path text,
  p_storage_version_token text,
  p_expected_previous_storage_path text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, storage, pg_temp
as $$
declare
  v_storage_version_token text;
begin
  if not private.is_trusted_audio_server_request() then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_preview_asset_id is null
     or p_source_asset_id is null
     or nullif(trim(coalesce(p_storage_path, '')), '') is null
     or p_storage_version_token !~ '^[0-9a-f]{64}$' then
    raise exception 'PDF preview publication confirmation input is invalid'
      using errcode = '22023';
  end if;

  select private.pdf_first_page_preview_storage_version_token(
    object.id,
    object.updated_at,
    object.metadata
  ) into v_storage_version_token
  from storage.objects object
  where object.bucket_id = 'walkthrough-assets'
    and object.name = p_storage_path;
  if not found
     or v_storage_version_token is distinct from p_storage_version_token then
    return false;
  end if;

  return exists (
    select 1
    from public.floor_assets preview
    join public.floor_assets source
      on source.id = preview.source_asset_id
    where preview.id = p_preview_asset_id
      and preview.source_asset_id = p_source_asset_id
      and preview.kind = 'raster'
      and preview.format = 'jpeg'
      and preview.original_filename = 'first-page.jpg'
      and preview.storage_path = p_storage_path
      and preview.deleted_at is null
      and source.kind = 'source'
      and source.format = 'pdf'
      and source.deleted_at is null
      and preview.owner_id is not distinct from source.owner_id
      and preview.organization_id is not distinct from source.organization_id
      and preview.walkthrough_id is not distinct from source.walkthrough_id
      and preview.floor_id is not distinct from source.floor_id
      and private.pdf_first_page_preview_is_attested(
        preview.id,
        preview.storage_path
      )
      and (
        p_expected_previous_storage_path is null
        or exists (
          select 1
          from private.pdf_preview_object_cleanup_outbox cleanup
          where cleanup.storage_path = p_expected_previous_storage_path
            and cleanup.status in ('pending', 'completed')
        )
      )
  );
end;
$$;
revoke all on function public.pdf_first_page_preview_publication_current(
  uuid, uuid, text, text, text
) from public, anon, authenticated, service_role;
grant execute on function public.pdf_first_page_preview_publication_current(
  uuid, uuid, text, text, text
) to service_role;

create or replace function public.acknowledge_pdf_preview_object_cleanup(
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
  update private.pdf_preview_object_cleanup_outbox cleanup
  set status = 'completed',
      completed_at = coalesce(cleanup.completed_at, now()),
      updated_at = now()
  where cleanup.storage_path = p_storage_path
    and cleanup.status = 'pending'
    and cleanup.claim_id is null;
  return found or exists (
    select 1
    from private.pdf_preview_object_cleanup_outbox cleanup
    where cleanup.storage_path = p_storage_path
      and cleanup.status = 'completed'
  );
end;
$$;
revoke all on function public.acknowledge_pdf_preview_object_cleanup(text)
  from public, anon, authenticated, service_role;
grant execute on function public.acknowledge_pdf_preview_object_cleanup(text)
  to service_role;

commit;
