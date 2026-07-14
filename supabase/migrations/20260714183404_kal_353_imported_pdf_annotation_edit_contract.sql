begin;

create table public.imported_pdf_annotation_edits (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references auth.users(id) on delete set null,
  organization_id uuid references public.organizations(id) on delete set null,
  walkthrough_id uuid not null
    references public.walkthroughs(id) on delete cascade,
  floor_id uuid not null references public.floors(id) on delete cascade,
  asset_id uuid not null references public.floor_assets(id) on delete cascade,
  source_asset_id uuid not null
    references public.floor_assets(id) on delete cascade,
  page_index integer not null check (page_index between 0 and 9999),
  source_annotation_id text not null check (
    length(source_annotation_id) between 1 and 256
    and octet_length(source_annotation_id) <= 1024
  ),
  left_pct double precision not null,
  top_pct double precision not null,
  width_pct double precision not null,
  height_pct double precision not null,
  rotation_deg double precision not null,
  hidden boolean not null,
  revision integer not null check (revision between 1 and 2147483647),
  last_mutation_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint imported_pdf_annotation_edits_finite_geometry check (
    left_pct not in (
      'NaN'::double precision,
      'Infinity'::double precision,
      '-Infinity'::double precision
    )
    and top_pct not in (
      'NaN'::double precision,
      'Infinity'::double precision,
      '-Infinity'::double precision
    )
    and width_pct not in (
      'NaN'::double precision,
      'Infinity'::double precision,
      '-Infinity'::double precision
    )
    and height_pct not in (
      'NaN'::double precision,
      'Infinity'::double precision,
      '-Infinity'::double precision
    )
    and rotation_deg not in (
      'NaN'::double precision,
      'Infinity'::double precision,
      '-Infinity'::double precision
    )
  ),
  constraint imported_pdf_annotation_edits_axis_bounds check (
    left_pct between 0 and 1
    and top_pct between 0 and 1
    and width_pct between 0.000001 and 1
    and height_pct between 0.000001 and 1
    and left_pct + width_pct <= 1.000001
    and top_pct + height_pct <= 1.000001
    and rotation_deg >= 0
    and rotation_deg < 360
  ),
  constraint imported_pdf_annotation_edits_rotated_bounds check (
    left_pct + width_pct / 2
      - (
          abs(cos(rotation_deg * pi() / 180)) * width_pct
          + abs(sin(rotation_deg * pi() / 180)) * height_pct
        ) / 2 >= -0.000001
    and left_pct + width_pct / 2
      + (
          abs(cos(rotation_deg * pi() / 180)) * width_pct
          + abs(sin(rotation_deg * pi() / 180)) * height_pct
        ) / 2 <= 1.000001
    and top_pct + height_pct / 2
      - (
          abs(sin(rotation_deg * pi() / 180)) * width_pct
          + abs(cos(rotation_deg * pi() / 180)) * height_pct
        ) / 2 >= -0.000001
    and top_pct + height_pct / 2
      + (
          abs(sin(rotation_deg * pi() / 180)) * width_pct
          + abs(cos(rotation_deg * pi() / 180)) * height_pct
        ) / 2 <= 1.000001
  ),
  constraint imported_pdf_annotation_edits_source_unique unique (
    asset_id,
    source_asset_id,
    page_index,
    source_annotation_id
  )
);

create index imported_pdf_annotation_edits_walkthrough_idx
  on public.imported_pdf_annotation_edits(
    walkthrough_id,
    asset_id,
    source_asset_id,
    page_index,
    source_annotation_id
  );
create index imported_pdf_annotation_edits_floor_idx
  on public.imported_pdf_annotation_edits(floor_id);
create index imported_pdf_annotation_edits_source_asset_idx
  on public.imported_pdf_annotation_edits(source_asset_id);
create index imported_pdf_annotation_edits_created_by_idx
  on public.imported_pdf_annotation_edits(created_by);
create index imported_pdf_annotation_edits_organization_idx
  on public.imported_pdf_annotation_edits(organization_id);

alter table public.imported_pdf_annotation_edits enable row level security;

create policy imported_pdf_annotation_edits_canonical_read
  on public.imported_pdf_annotation_edits
  for select
  to authenticated
  using (
    (
      private.current_user_can_write_walkthrough(walkthrough_id)
      or private.current_user_can_read_walkthrough(walkthrough_id)
    )
    and exists (
      select 1
      from public.floors floor
      join public.floor_assets asset
        on asset.id = imported_pdf_annotation_edits.asset_id
       and asset.walkthrough_id = imported_pdf_annotation_edits.walkthrough_id
       and asset.floor_id = imported_pdf_annotation_edits.floor_id
       and asset.format = 'pdf'
       and asset.deleted_at is null
      join public.floor_assets source
        on source.id = imported_pdf_annotation_edits.source_asset_id
       and source.walkthrough_id = imported_pdf_annotation_edits.walkthrough_id
       and source.floor_id = imported_pdf_annotation_edits.floor_id
       and source.kind = 'source'
       and source.format = 'pdf'
       and source.deleted_at is null
      where floor.id = imported_pdf_annotation_edits.floor_id
        and floor.walkthrough_id = imported_pdf_annotation_edits.walkthrough_id
        and floor.active_asset_id = imported_pdf_annotation_edits.asset_id
        and floor.deleted_at is null
        and coalesce(asset.source_asset_id, asset.id)
              = imported_pdf_annotation_edits.source_asset_id
    )
  );

revoke all on table public.imported_pdf_annotation_edits
  from public, anon, authenticated, service_role;
grant select on table public.imported_pdf_annotation_edits to authenticated;

create table private.imported_pdf_annotation_edit_quotas (
  walkthrough_id uuid primary key
    references public.walkthroughs(id) on delete cascade,
  row_count integer not null default 0 check (row_count between 0 and 10000),
  updated_at timestamptz not null default now()
);
alter table private.imported_pdf_annotation_edit_quotas enable row level security;
revoke all on table private.imported_pdf_annotation_edit_quotas
  from public, anon, authenticated, service_role;

create or replace function private.track_imported_pdf_annotation_edit_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into private.imported_pdf_annotation_edit_quotas(walkthrough_id)
    values (new.walkthrough_id)
    on conflict on constraint imported_pdf_annotation_edit_quotas_pkey do nothing;

    update private.imported_pdf_annotation_edit_quotas quota
    set row_count = quota.row_count + 1,
        updated_at = statement_timestamp()
    where quota.walkthrough_id = new.walkthrough_id
      and quota.row_count < 10000;
    if not found then
      raise exception 'imported PDF edit walkthrough quota exceeded'
        using errcode = '22023';
    end if;
    return new;
  end if;

  update private.imported_pdf_annotation_edit_quotas quota
  set row_count = greatest(quota.row_count - 1, 0),
      updated_at = statement_timestamp()
  where quota.walkthrough_id = old.walkthrough_id;
  return old;
end;
$$;

revoke all on function private.track_imported_pdf_annotation_edit_quota()
  from public, anon, authenticated, service_role;
create trigger track_imported_pdf_annotation_edit_quota
  after insert or delete on public.imported_pdf_annotation_edits
  for each row execute function private.track_imported_pdf_annotation_edit_quota();

create table private.imported_pdf_annotation_edit_receipts (
  actor_id uuid not null references auth.users(id) on delete cascade,
  mutation_id uuid not null,
  walkthrough_id uuid not null
    references public.walkthroughs(id) on delete cascade,
  floor_id uuid not null references public.floors(id) on delete cascade,
  asset_id uuid not null
    references public.floor_assets(id) on delete cascade,
  source_asset_id uuid not null
    references public.floor_assets(id) on delete cascade,
  page_index integer not null,
  payload_hash bytea not null check (octet_length(payload_hash) = 32),
  result_metadata jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key (actor_id, mutation_id),
  check (
    (result_metadata is null and completed_at is null)
    or (result_metadata is not null and completed_at is not null)
  )
);
create index imported_pdf_annotation_edit_receipts_retention_idx
  on private.imported_pdf_annotation_edit_receipts(
    actor_id,
    walkthrough_id,
    completed_at,
    mutation_id
  );
create index imported_pdf_annotation_edit_receipts_walkthrough_idx
  on private.imported_pdf_annotation_edit_receipts(walkthrough_id);
create index imported_pdf_annotation_edit_receipts_floor_idx
  on private.imported_pdf_annotation_edit_receipts(floor_id);
create index imported_pdf_annotation_edit_receipts_asset_idx
  on private.imported_pdf_annotation_edit_receipts(asset_id);
create index imported_pdf_annotation_edit_receipts_source_asset_idx
  on private.imported_pdf_annotation_edit_receipts(source_asset_id);
alter table private.imported_pdf_annotation_edit_receipts enable row level security;
revoke all on table private.imported_pdf_annotation_edit_receipts
  from public, anon, authenticated, service_role;

create or replace function public.commit_imported_pdf_annotation_edits(
  p_actor_id uuid,
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_source_asset_id uuid,
  p_page_index integer,
  p_mutation_id uuid,
  p_edits jsonb
)
returns table (
  status text,
  walkthrough_id uuid,
  floor_id uuid,
  asset_id uuid,
  source_asset_id uuid,
  page_index integer,
  source_id text,
  present boolean,
  left_pct double precision,
  top_pct double precision,
  width_pct double precision,
  height_pct double precision,
  rotation_deg double precision,
  hidden boolean,
  revision integer,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_organization_id uuid;
  v_actual_source_asset_id uuid;
  v_edit jsonb;
  v_source_id text;
  v_expected_revision integer;
  v_left double precision;
  v_top double precision;
  v_width double precision;
  v_height double precision;
  v_rotation double precision;
  v_center_x double precision;
  v_center_y double precision;
  v_extent_x double precision;
  v_extent_y double precision;
  v_total integer;
  v_matching integer;
  v_page_rows integer;
  v_payload_hash bytea;
  v_receipt_hash bytea;
  v_receipt_walkthrough_id uuid;
  v_receipt_floor_id uuid;
  v_receipt_asset_id uuid;
  v_receipt_source_asset_id uuid;
  v_receipt_page_index integer;
  v_receipt_result jsonb;
  v_receipt_count integer;
  v_receipt_found boolean;
  v_now timestamptz := statement_timestamp();
begin
  if p_actor_id is null
     or v_actor_id is null
     or p_actor_id is distinct from v_actor_id then
    raise exception 'imported PDF edit authorization failed'
      using errcode = '42501';
  end if;
  if p_walkthrough_id is null
     or p_floor_id is null
     or p_asset_id is null
     or p_source_asset_id is null
     or p_page_index is null
     or p_page_index not between 0 and 9999
     or p_mutation_id is null then
    raise exception 'invalid imported PDF edit batch'
      using errcode = '22023';
  end if;
  if p_edits is null or jsonb_typeof(p_edits) <> 'array' then
    raise exception 'invalid imported PDF edit batch'
      using errcode = '22023';
  end if;
  if jsonb_array_length(p_edits) not between 1 and 64
     or octet_length(convert_to(p_edits::text, 'UTF8')) > 131072 then
    raise exception 'invalid imported PDF edit batch'
      using errcode = '22023';
  end if;

  v_organization_id := private.lock_actor_walkthrough_write_access(
    p_actor_id,
    p_walkthrough_id
  );
  perform 1
  from private.walkthrough_upload_scaffolds scaffold
  where scaffold.walkthrough_id = p_walkthrough_id
    and scaffold.status = 'pending'
  for share;
  if found then
    raise exception 'imported PDF edit authorization failed'
      using errcode = '42501';
  end if;

  perform 1
  from public.floors floor
  where floor.id = p_floor_id
    and floor.walkthrough_id = p_walkthrough_id
    and floor.active_asset_id = p_asset_id
    and floor.deleted_at is null
  for share;
  if not found then
    raise exception 'floor scope mismatch' using errcode = '22023';
  end if;

  select coalesce(asset.source_asset_id, asset.id)
    into v_actual_source_asset_id
  from public.floor_assets asset
  where asset.id = p_asset_id
    and asset.walkthrough_id = p_walkthrough_id
    and asset.floor_id = p_floor_id
    and asset.format = 'pdf'
    and asset.deleted_at is null
  for update;
  if not found
     or v_actual_source_asset_id is distinct from p_source_asset_id then
    raise exception 'asset scope mismatch' using errcode = '22023';
  end if;

  perform 1
  from public.floor_assets source
  where source.id = p_source_asset_id
    and source.walkthrough_id = p_walkthrough_id
    and source.floor_id = p_floor_id
    and source.kind = 'source'
    and source.format = 'pdf'
    and source.deleted_at is null
  for share;
  if not found then
    raise exception 'source asset scope mismatch' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_edits) edit(value)
    where jsonb_typeof(edit.value) <> 'object'
       or jsonb_typeof(edit.value -> 'sourceId') <> 'string'
       or length(edit.value ->> 'sourceId') not between 1 and 256
       or octet_length(edit.value ->> 'sourceId') > 1024
       or jsonb_typeof(edit.value -> 'expectedRevision') <> 'number'
       or (edit.value ->> 'expectedRevision') !~ '^(0|[1-9][0-9]{0,9})$'
       or jsonb_typeof(edit.value -> 'leftPct') <> 'number'
       or jsonb_typeof(edit.value -> 'topPct') <> 'number'
       or jsonb_typeof(edit.value -> 'widthPct') <> 'number'
       or jsonb_typeof(edit.value -> 'heightPct') <> 'number'
       or jsonb_typeof(edit.value -> 'rotationDeg') <> 'number'
       or jsonb_typeof(edit.value -> 'hidden') <> 'boolean'
       or (select count(*) from jsonb_object_keys(edit.value)) <> 8
       or exists (
         select 1
         from jsonb_object_keys(edit.value) key
         where key not in (
           'sourceId',
           'expectedRevision',
           'leftPct',
           'topPct',
           'widthPct',
           'heightPct',
           'rotationDeg',
           'hidden'
         )
       )
  ) then
    raise exception 'invalid imported PDF edit payload'
      using errcode = '22023';
  end if;

  select count(*), count(distinct edit.value ->> 'sourceId')
    into v_total, v_matching
  from jsonb_array_elements(p_edits) edit(value);
  if v_total is distinct from v_matching then
    raise exception 'duplicate imported PDF edit source id'
      using errcode = '22023';
  end if;

  for v_edit in
    select edit.value
    from jsonb_array_elements(p_edits) edit(value)
    order by edit.value ->> 'sourceId'
  loop
    begin
      v_source_id := v_edit ->> 'sourceId';
      v_expected_revision := (v_edit ->> 'expectedRevision')::integer;
      v_left := (v_edit ->> 'leftPct')::double precision;
      v_top := (v_edit ->> 'topPct')::double precision;
      v_width := (v_edit ->> 'widthPct')::double precision;
      v_height := (v_edit ->> 'heightPct')::double precision;
      v_rotation := (v_edit ->> 'rotationDeg')::double precision;
    exception when others then
      raise exception 'invalid imported PDF edit payload'
        using errcode = '22023';
    end;

    if v_expected_revision < 0
       or v_expected_revision > 2147483646
       or v_left not between 0 and 1
       or v_top not between 0 and 1
       or v_width not between 0.000001 and 1
       or v_height not between 0.000001 and 1
       or v_left + v_width > 1.000001
       or v_top + v_height > 1.000001
       or v_rotation < 0
       or v_rotation >= 360
       or v_left in (
         'NaN'::double precision,
         'Infinity'::double precision,
         '-Infinity'::double precision
       )
       or v_top in (
         'NaN'::double precision,
         'Infinity'::double precision,
         '-Infinity'::double precision
       )
       or v_width in (
         'NaN'::double precision,
         'Infinity'::double precision,
         '-Infinity'::double precision
       )
       or v_height in (
         'NaN'::double precision,
         'Infinity'::double precision,
         '-Infinity'::double precision
       )
       or v_rotation in (
         'NaN'::double precision,
         'Infinity'::double precision,
         '-Infinity'::double precision
       ) then
      raise exception 'edit geometry exceeds page bounds'
        using errcode = '22023';
    end if;

    v_center_x := v_left + v_width / 2;
    v_center_y := v_top + v_height / 2;
    v_extent_x := (
      abs(cos(v_rotation * pi() / 180)) * v_width
      + abs(sin(v_rotation * pi() / 180)) * v_height
    ) / 2;
    v_extent_y := (
      abs(sin(v_rotation * pi() / 180)) * v_width
      + abs(cos(v_rotation * pi() / 180)) * v_height
    ) / 2;
    if v_center_x - v_extent_x < -0.000001
       or v_center_x + v_extent_x > 1.000001
       or v_center_y - v_extent_y < -0.000001
       or v_center_y + v_extent_y > 1.000001 then
      raise exception 'rotated edit exceeds page bounds'
        using errcode = '22023';
    end if;
  end loop;

  v_payload_hash := extensions.digest(
    convert_to(
      jsonb_build_object(
        'walkthroughId', p_walkthrough_id,
        'floorId', p_floor_id,
        'assetId', p_asset_id,
        'sourceAssetId', p_source_asset_id,
        'pageIndex', p_page_index,
        'edits', p_edits
      )::text,
      'UTF8'
    ),
    'sha256'
  );

  -- Serialize receipt retention across assets in the same walkthrough. Exact
  -- replay is guaranteed for the newest 512 successful mutations for up to
  -- 24 hours; older keys fail safely as conflicts instead of growing forever.
  insert into private.imported_pdf_annotation_edit_quotas(walkthrough_id)
  values (p_walkthrough_id)
  on conflict on constraint imported_pdf_annotation_edit_quotas_pkey do nothing;
  perform 1
  from private.imported_pdf_annotation_edit_quotas quota
  where quota.walkthrough_id = p_walkthrough_id
  for update;

  select
    receipt.walkthrough_id,
    receipt.floor_id,
    receipt.asset_id,
    receipt.source_asset_id,
    receipt.page_index,
    receipt.payload_hash,
    receipt.result_metadata
  into
    v_receipt_walkthrough_id,
    v_receipt_floor_id,
    v_receipt_asset_id,
    v_receipt_source_asset_id,
    v_receipt_page_index,
    v_receipt_hash,
    v_receipt_result
  from private.imported_pdf_annotation_edit_receipts receipt
  where receipt.actor_id = p_actor_id
    and receipt.mutation_id = p_mutation_id
  for update;
  v_receipt_found := found;

  if not v_receipt_found then
    insert into private.imported_pdf_annotation_edit_receipts(
      actor_id,
      mutation_id,
      walkthrough_id,
      floor_id,
      asset_id,
      source_asset_id,
      page_index,
      payload_hash
    ) values (
      p_actor_id,
      p_mutation_id,
      p_walkthrough_id,
      p_floor_id,
      p_asset_id,
      p_source_asset_id,
      p_page_index,
      v_payload_hash
    )
    on conflict (actor_id, mutation_id) do nothing;

    select
      receipt.walkthrough_id,
      receipt.floor_id,
      receipt.asset_id,
      receipt.source_asset_id,
      receipt.page_index,
      receipt.payload_hash,
      receipt.result_metadata
    into
      v_receipt_walkthrough_id,
      v_receipt_floor_id,
      v_receipt_asset_id,
      v_receipt_source_asset_id,
      v_receipt_page_index,
      v_receipt_hash,
      v_receipt_result
    from private.imported_pdf_annotation_edit_receipts receipt
    where receipt.actor_id = p_actor_id
      and receipt.mutation_id = p_mutation_id
    for update;
  end if;

  if v_receipt_walkthrough_id is distinct from p_walkthrough_id
     or v_receipt_floor_id is distinct from p_floor_id
     or v_receipt_asset_id is distinct from p_asset_id
     or v_receipt_source_asset_id is distinct from p_source_asset_id
     or v_receipt_page_index is distinct from p_page_index
     or v_receipt_hash is distinct from v_payload_hash then
    raise exception 'imported PDF edit mutation key reused'
      using errcode = '22023';
  end if;

  perform 1
  from public.imported_pdf_annotation_edits stored
  join (
    select edit.value ->> 'sourceId' source_id
    from jsonb_array_elements(p_edits) edit(value)
  ) requested
    on requested.source_id = stored.source_annotation_id
  where stored.asset_id = p_asset_id
    and stored.source_asset_id = p_source_asset_id
    and stored.page_index = p_page_index
  order by stored.source_annotation_id
  for update of stored;

  if v_receipt_result is not null then
    with requested as (
      select
        edit.value ->> 'sourceId' source_id,
        (edit.value ->> 'expectedRevision')::integer expected_revision,
        (edit.value ->> 'leftPct')::double precision left_pct,
        (edit.value ->> 'topPct')::double precision top_pct,
        (edit.value ->> 'widthPct')::double precision width_pct,
        (edit.value ->> 'heightPct')::double precision height_pct,
        (edit.value ->> 'rotationDeg')::double precision rotation_deg,
        (edit.value ->> 'hidden')::boolean hidden
      from jsonb_array_elements(p_edits) edit(value)
    )
    select count(*) into v_matching
    from requested
    join public.imported_pdf_annotation_edits stored
      on stored.asset_id = p_asset_id
     and stored.source_asset_id = p_source_asset_id
     and stored.page_index = p_page_index
     and stored.source_annotation_id = requested.source_id
    where stored.last_mutation_id = p_mutation_id
      and stored.revision = requested.expected_revision + 1
      and stored.left_pct = requested.left_pct
      and stored.top_pct = requested.top_pct
      and stored.width_pct = requested.width_pct
      and stored.height_pct = requested.height_pct
      and stored.rotation_deg = requested.rotation_deg
      and stored.hidden = requested.hidden;

    if v_matching = v_total then
      return query
      select
        'idempotent'::text,
        p_walkthrough_id,
        p_floor_id,
        stored.asset_id,
        stored.source_asset_id,
        stored.page_index,
        stored.source_annotation_id,
        true,
        stored.left_pct,
        stored.top_pct,
        stored.width_pct,
        stored.height_pct,
        stored.rotation_deg,
        stored.hidden,
        stored.revision,
        stored.updated_at
      from public.imported_pdf_annotation_edits stored
      join jsonb_array_elements(p_edits) edit(value)
        on stored.source_annotation_id = edit.value ->> 'sourceId'
      where stored.asset_id = p_asset_id
        and stored.source_asset_id = p_source_asset_id
        and stored.page_index = p_page_index
      order by stored.source_annotation_id;
      return;
    end if;

    return query
    with requested as (
      select edit.value ->> 'sourceId' source_id
      from jsonb_array_elements(p_edits) edit(value)
    )
    select
      'conflict'::text,
      p_walkthrough_id,
      p_floor_id,
      p_asset_id,
      p_source_asset_id,
      p_page_index,
      requested.source_id,
      stored.id is not null,
      stored.left_pct,
      stored.top_pct,
      stored.width_pct,
      stored.height_pct,
      stored.rotation_deg,
      stored.hidden,
      coalesce(stored.revision, 0),
      stored.updated_at
    from requested
    left join public.imported_pdf_annotation_edits stored
      on stored.asset_id = p_asset_id
     and stored.source_asset_id = p_source_asset_id
     and stored.page_index = p_page_index
     and stored.source_annotation_id = requested.source_id
    order by requested.source_id;
    return;
  end if;

  with requested as (
    select
      edit.value ->> 'sourceId' source_id,
      (edit.value ->> 'expectedRevision')::integer expected_revision
    from jsonb_array_elements(p_edits) edit(value)
  )
  select count(*) into v_matching
  from requested
  left join public.imported_pdf_annotation_edits stored
    on stored.asset_id = p_asset_id
   and stored.source_asset_id = p_source_asset_id
   and stored.page_index = p_page_index
   and stored.source_annotation_id = requested.source_id
  where (requested.expected_revision = 0 and stored.id is null)
     or (
       requested.expected_revision > 0
       and stored.revision = requested.expected_revision
     );

  if v_matching <> v_total then
    delete from private.imported_pdf_annotation_edit_receipts receipt
    where receipt.actor_id = p_actor_id
      and receipt.mutation_id = p_mutation_id
      and receipt.result_metadata is null;
    return query
    with requested as (
      select edit.value ->> 'sourceId' source_id
      from jsonb_array_elements(p_edits) edit(value)
    )
    select
      'conflict'::text,
      p_walkthrough_id,
      p_floor_id,
      p_asset_id,
      p_source_asset_id,
      p_page_index,
      requested.source_id,
      stored.id is not null,
      stored.left_pct,
      stored.top_pct,
      stored.width_pct,
      stored.height_pct,
      stored.rotation_deg,
      stored.hidden,
      coalesce(stored.revision, 0),
      stored.updated_at
    from requested
    left join public.imported_pdf_annotation_edits stored
      on stored.asset_id = p_asset_id
     and stored.source_asset_id = p_source_asset_id
     and stored.page_index = p_page_index
     and stored.source_annotation_id = requested.source_id
    order by requested.source_id;
    return;
  end if;

  select count(*) into v_page_rows
  from public.imported_pdf_annotation_edits stored
  where stored.asset_id = p_asset_id
    and stored.source_asset_id = p_source_asset_id
    and stored.page_index = p_page_index;
  if v_page_rows + (
    select count(*)
    from jsonb_array_elements(p_edits) edit(value)
    where (edit.value ->> 'expectedRevision')::integer = 0
  ) > 1000 then
    raise exception 'imported PDF edit page quota exceeded'
      using errcode = '22023';
  end if;

  for v_edit in
    select edit.value
    from jsonb_array_elements(p_edits) edit(value)
    order by edit.value ->> 'sourceId'
  loop
    v_source_id := v_edit ->> 'sourceId';
    v_expected_revision := (v_edit ->> 'expectedRevision')::integer;
    if v_expected_revision = 0 then
      insert into public.imported_pdf_annotation_edits(
        created_by,
        organization_id,
        walkthrough_id,
        floor_id,
        asset_id,
        source_asset_id,
        page_index,
        source_annotation_id,
        left_pct,
        top_pct,
        width_pct,
        height_pct,
        rotation_deg,
        hidden,
        revision,
        last_mutation_id,
        updated_at
      ) values (
        p_actor_id,
        v_organization_id,
        p_walkthrough_id,
        p_floor_id,
        p_asset_id,
        p_source_asset_id,
        p_page_index,
        v_source_id,
        (v_edit ->> 'leftPct')::double precision,
        (v_edit ->> 'topPct')::double precision,
        (v_edit ->> 'widthPct')::double precision,
        (v_edit ->> 'heightPct')::double precision,
        (v_edit ->> 'rotationDeg')::double precision,
        (v_edit ->> 'hidden')::boolean,
        1,
        p_mutation_id,
        v_now
      );
    else
      update public.imported_pdf_annotation_edits stored
      set left_pct = (v_edit ->> 'leftPct')::double precision,
          top_pct = (v_edit ->> 'topPct')::double precision,
          width_pct = (v_edit ->> 'widthPct')::double precision,
          height_pct = (v_edit ->> 'heightPct')::double precision,
          rotation_deg = (v_edit ->> 'rotationDeg')::double precision,
          hidden = (v_edit ->> 'hidden')::boolean,
          revision = v_expected_revision + 1,
          last_mutation_id = p_mutation_id,
          updated_at = v_now
      where stored.asset_id = p_asset_id
        and stored.source_asset_id = p_source_asset_id
        and stored.page_index = p_page_index
        and stored.source_annotation_id = v_source_id
        and stored.revision = v_expected_revision;
      if not found then
        raise exception 'imported PDF edit revision conflict'
          using errcode = '40001';
      end if;
    end if;
  end loop;

  update private.imported_pdf_annotation_edit_receipts receipt
  set result_metadata = jsonb_build_object('count', v_total),
      completed_at = v_now
  where receipt.actor_id = p_actor_id
    and receipt.mutation_id = p_mutation_id;

  -- A failed or conflicting mutation must not consume another mutation's
  -- replay guarantee. Retention advances only after this mutation commits.
  delete from private.imported_pdf_annotation_edit_receipts receipt
  where receipt.actor_id = p_actor_id
    and receipt.walkthrough_id = p_walkthrough_id
    and receipt.completed_at < v_now - interval '24 hours';
  select count(*) into v_receipt_count
  from private.imported_pdf_annotation_edit_receipts receipt
  where receipt.actor_id = p_actor_id
    and receipt.walkthrough_id = p_walkthrough_id
    and receipt.completed_at is not null;
  if v_receipt_count > 512 then
    delete from private.imported_pdf_annotation_edit_receipts receipt
    where (receipt.actor_id, receipt.mutation_id) in (
      select oldest.actor_id, oldest.mutation_id
      from private.imported_pdf_annotation_edit_receipts oldest
      where oldest.actor_id = p_actor_id
        and oldest.walkthrough_id = p_walkthrough_id
        and oldest.completed_at is not null
      order by oldest.completed_at, oldest.mutation_id
      limit v_receipt_count - 512
    );
  end if;

  return query
  select
    'committed'::text,
    p_walkthrough_id,
    p_floor_id,
    stored.asset_id,
    stored.source_asset_id,
    stored.page_index,
    stored.source_annotation_id,
    true,
    stored.left_pct,
    stored.top_pct,
    stored.width_pct,
    stored.height_pct,
    stored.rotation_deg,
    stored.hidden,
    stored.revision,
    stored.updated_at
  from public.imported_pdf_annotation_edits stored
  join jsonb_array_elements(p_edits) edit(value)
    on stored.source_annotation_id = edit.value ->> 'sourceId'
  where stored.asset_id = p_asset_id
    and stored.source_asset_id = p_source_asset_id
    and stored.page_index = p_page_index
  order by stored.source_annotation_id;
end;
$$;

revoke all on function public.commit_imported_pdf_annotation_edits(
  uuid,
  uuid,
  uuid,
  uuid,
  uuid,
  integer,
  uuid,
  jsonb
) from public, anon, authenticated, service_role;
grant execute on function public.commit_imported_pdf_annotation_edits(
  uuid,
  uuid,
  uuid,
  uuid,
  uuid,
  integer,
  uuid,
  jsonb
) to authenticated;

drop function public.get_public_share_walkthrough(text);

create function public.get_public_share_walkthrough(p_token text)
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
              asset.height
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

commit;
