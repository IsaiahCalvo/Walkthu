-- KAL-344: imported PDF edits are immutable-source overlays. The source PDF
-- and floor asset remain unchanged; this table stores only an exact
-- asset/page/source-annotation transform intent.

begin;

create table if not exists public.imported_pdf_annotation_edits (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null,
  walkthrough_id uuid not null
    references public.walkthroughs(id) on delete cascade,
  floor_id uuid not null references public.floors(id) on delete cascade,
  asset_id uuid not null references public.floor_assets(id) on delete cascade,
  source_asset_id uuid not null
    references public.floor_assets(id) on delete cascade,
  page_index integer not null check (page_index >= 0),
  source_annotation_id text not null
    check (length(source_annotation_id) between 1 and 256),
  left_pct double precision not null,
  top_pct double precision not null,
  width_pct double precision not null,
  height_pct double precision not null,
  rotation_deg double precision not null,
  hidden boolean not null default false,
  revision integer not null check (revision > 0),
  last_mutation_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint imported_pdf_annotation_edits_finite_geometry check (
    left_pct not in ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
    and top_pct not in ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
    and width_pct not in ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
    and height_pct not in ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
    and rotation_deg not in ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
  ),
  constraint imported_pdf_annotation_edits_axis_bounds check (
    left_pct between 0 and 1
    and top_pct between 0 and 1
    and width_pct between 0.000001 and 1
    and height_pct between 0.000001 and 1
    and left_pct + width_pct <= 1.000001
    and top_pct + height_pct <= 1.000001
    and rotation_deg >= 0 and rotation_deg < 360
  ),
  constraint imported_pdf_annotation_edits_source_unique unique (
    asset_id, page_index, source_annotation_id
  )
);

create index if not exists imported_pdf_annotation_edits_walkthrough_idx
  on public.imported_pdf_annotation_edits(walkthrough_id, asset_id, page_index);
create index if not exists imported_pdf_annotation_edits_floor_idx
  on public.imported_pdf_annotation_edits(floor_id);
create index if not exists imported_pdf_annotation_edits_source_asset_idx
  on public.imported_pdf_annotation_edits(source_asset_id);
create index if not exists imported_pdf_annotation_edits_owner_idx
  on public.imported_pdf_annotation_edits(owner_id);
create index if not exists imported_pdf_annotation_edits_organization_idx
  on public.imported_pdf_annotation_edits(organization_id);

alter table public.imported_pdf_annotation_edits enable row level security;

drop policy if exists imported_pdf_annotation_edits_canonical_read
  on public.imported_pdf_annotation_edits;
create policy imported_pdf_annotation_edits_canonical_read
  on public.imported_pdf_annotation_edits
  for select to authenticated
  using (private.current_user_can_read_walkthrough(walkthrough_id));

revoke all on public.imported_pdf_annotation_edits from public, anon, authenticated;
grant select on public.imported_pdf_annotation_edits to authenticated;
grant select, insert, update, delete on public.imported_pdf_annotation_edits
  to service_role;

create or replace function public.commit_imported_pdf_annotation_edits(
  p_actor_id uuid,
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_page_index integer,
  p_mutation_id uuid,
  p_edits jsonb
)
returns table (
  status text,
  asset_id uuid,
  source_asset_id uuid,
  source_id text,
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
set search_path = pg_catalog, public, private, auth, pg_temp
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_organization_id uuid;
  v_source_asset_id uuid;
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
  v_same_mutation integer;
  v_now timestamptz := now();
begin
  if p_actor_id is null
     or v_actor_id is null
     or p_actor_id is distinct from v_actor_id then
    raise exception 'walkthrough write authorization failed'
      using errcode = '42501';
  end if;
  if p_walkthrough_id is null
     or p_floor_id is null
     or p_asset_id is null
     or p_page_index is null or p_page_index < 0
     or p_mutation_id is null
     or jsonb_typeof(p_edits) is distinct from 'array'
     or jsonb_array_length(p_edits) < 1
     or jsonb_array_length(p_edits) > 64 then
    raise exception 'invalid imported PDF edit batch'
      using errcode = '22023';
  end if;

  v_organization_id := private.lock_actor_walkthrough_write_access(
    p_actor_id, p_walkthrough_id
  );

  -- This short parent lock serializes edits for the same immutable asset. It
  -- closes insert-vs-insert races while preserving atomic batch CAS.
  select coalesce(asset.source_asset_id, asset.id)
    into v_source_asset_id
  from public.floor_assets asset
  where asset.id = p_asset_id
    and asset.walkthrough_id = p_walkthrough_id
    and asset.floor_id = p_floor_id
    and lower(asset.format) = 'pdf'
    and asset.deleted_at is null
  for update;
  if not found then
    raise exception 'asset scope mismatch' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.floor_assets source
    where source.id = v_source_asset_id
      and source.walkthrough_id = p_walkthrough_id
      and source.floor_id = p_floor_id
      and lower(source.format) = 'pdf'
      and source.deleted_at is null
  ) then
    raise exception 'source asset scope mismatch' using errcode = '22023';
  end if;

  select count(*), count(distinct edit.value->>'sourceId')
    into v_total, v_matching
  from jsonb_array_elements(p_edits) edit(value);
  if v_total is distinct from v_matching then
    raise exception 'duplicate imported PDF edit source id'
      using errcode = '22023';
  end if;

  for v_edit in
    select edit.value
    from jsonb_array_elements(p_edits) edit(value)
    order by edit.value->>'sourceId'
  loop
    if jsonb_typeof(v_edit) is distinct from 'object'
       or jsonb_typeof(v_edit->'sourceId') is distinct from 'string'
       or length(v_edit->>'sourceId') not between 1 and 256
       or jsonb_typeof(v_edit->'expectedRevision') is distinct from 'number'
       or jsonb_typeof(v_edit->'leftPct') is distinct from 'number'
       or jsonb_typeof(v_edit->'topPct') is distinct from 'number'
       or jsonb_typeof(v_edit->'widthPct') is distinct from 'number'
       or jsonb_typeof(v_edit->'heightPct') is distinct from 'number'
       or jsonb_typeof(v_edit->'rotationDeg') is distinct from 'number'
       or jsonb_typeof(v_edit->'hidden') is distinct from 'boolean' then
      raise exception 'invalid imported PDF edit payload'
        using errcode = '22023';
    end if;

    begin
      v_source_id := v_edit->>'sourceId';
      v_expected_revision := (v_edit->>'expectedRevision')::integer;
      v_left := (v_edit->>'leftPct')::double precision;
      v_top := (v_edit->>'topPct')::double precision;
      v_width := (v_edit->>'widthPct')::double precision;
      v_height := (v_edit->>'heightPct')::double precision;
      v_rotation := (v_edit->>'rotationDeg')::double precision;
    exception when others then
      raise exception 'invalid imported PDF edit payload'
        using errcode = '22023';
    end;

    if v_expected_revision < 0
       or v_left not between 0 and 1
       or v_top not between 0 and 1
       or v_width not between 0.000001 and 1
       or v_height not between 0.000001 and 1
       or v_left + v_width > 1.000001
       or v_top + v_height > 1.000001
       or v_rotation < 0 or v_rotation >= 360
       or v_left in ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
       or v_top in ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
       or v_width in ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
       or v_height in ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision)
       or v_rotation in ('NaN'::double precision, 'Infinity'::double precision, '-Infinity'::double precision) then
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

  with requested as (
    select
      edit.value->>'sourceId' source_id,
      (edit.value->>'expectedRevision')::integer expected_revision,
      (edit.value->>'leftPct')::double precision left_pct,
      (edit.value->>'topPct')::double precision top_pct,
      (edit.value->>'widthPct')::double precision width_pct,
      (edit.value->>'heightPct')::double precision height_pct,
      (edit.value->>'rotationDeg')::double precision rotation_deg,
      (edit.value->>'hidden')::boolean hidden
    from jsonb_array_elements(p_edits) edit(value)
  )
  select
    count(*) filter (
      where stored.last_mutation_id = p_mutation_id
        and stored.revision = requested.expected_revision + 1
        and stored.left_pct = requested.left_pct
        and stored.top_pct = requested.top_pct
        and stored.width_pct = requested.width_pct
        and stored.height_pct = requested.height_pct
        and stored.rotation_deg = requested.rotation_deg
        and stored.hidden = requested.hidden
    ),
    count(*) filter (where stored.last_mutation_id = p_mutation_id)
  into v_matching, v_same_mutation
  from requested
  left join public.imported_pdf_annotation_edits stored
    on stored.asset_id = p_asset_id
   and stored.page_index = p_page_index
   and stored.source_annotation_id = requested.source_id;

  if v_matching = v_total then
    return query
    select
      'idempotent'::text,
      stored.asset_id,
      stored.source_asset_id,
      stored.source_annotation_id,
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
      on stored.source_annotation_id = edit.value->>'sourceId'
    where stored.asset_id = p_asset_id
      and stored.page_index = p_page_index
    order by stored.source_annotation_id;
    return;
  end if;

  if v_same_mutation > 0 then
    return query
    with requested as (
      select edit.value
      from jsonb_array_elements(p_edits) edit(value)
    )
    select
      'conflict'::text,
      p_asset_id,
      v_source_asset_id,
      requested.value->>'sourceId',
      coalesce(stored.left_pct, (requested.value->>'leftPct')::double precision),
      coalesce(stored.top_pct, (requested.value->>'topPct')::double precision),
      coalesce(stored.width_pct, (requested.value->>'widthPct')::double precision),
      coalesce(stored.height_pct, (requested.value->>'heightPct')::double precision),
      coalesce(stored.rotation_deg, (requested.value->>'rotationDeg')::double precision),
      coalesce(stored.hidden, (requested.value->>'hidden')::boolean),
      coalesce(stored.revision, 0),
      coalesce(stored.updated_at, v_now)
    from requested
    left join public.imported_pdf_annotation_edits stored
      on stored.asset_id = p_asset_id
     and stored.page_index = p_page_index
     and stored.source_annotation_id = requested.value->>'sourceId'
    order by requested.value->>'sourceId';
    return;
  end if;

  with requested as (
    select
      edit.value->>'sourceId' source_id,
      (edit.value->>'expectedRevision')::integer expected_revision
    from jsonb_array_elements(p_edits) edit(value)
  )
  select count(*) into v_matching
  from requested
  left join public.imported_pdf_annotation_edits stored
    on stored.asset_id = p_asset_id
   and stored.page_index = p_page_index
   and stored.source_annotation_id = requested.source_id
  where (requested.expected_revision = 0 and stored.id is null)
     or stored.revision = requested.expected_revision;

  if v_matching <> v_total then
    return query
    with requested as (
      select edit.value
      from jsonb_array_elements(p_edits) edit(value)
    )
    select
      'conflict'::text,
      p_asset_id,
      v_source_asset_id,
      requested.value->>'sourceId',
      coalesce(stored.left_pct, (requested.value->>'leftPct')::double precision),
      coalesce(stored.top_pct, (requested.value->>'topPct')::double precision),
      coalesce(stored.width_pct, (requested.value->>'widthPct')::double precision),
      coalesce(stored.height_pct, (requested.value->>'heightPct')::double precision),
      coalesce(stored.rotation_deg, (requested.value->>'rotationDeg')::double precision),
      coalesce(stored.hidden, (requested.value->>'hidden')::boolean),
      coalesce(stored.revision, 0),
      coalesce(stored.updated_at, v_now)
    from requested
    left join public.imported_pdf_annotation_edits stored
      on stored.asset_id = p_asset_id
     and stored.page_index = p_page_index
     and stored.source_annotation_id = requested.value->>'sourceId'
    order by requested.value->>'sourceId';
    return;
  end if;

  for v_edit in
    select edit.value
    from jsonb_array_elements(p_edits) edit(value)
    order by edit.value->>'sourceId'
  loop
    v_source_id := v_edit->>'sourceId';
    v_expected_revision := (v_edit->>'expectedRevision')::integer;
    if v_expected_revision = 0 then
      insert into public.imported_pdf_annotation_edits(
        owner_id, organization_id, walkthrough_id, floor_id, asset_id,
        source_asset_id, page_index, source_annotation_id, left_pct, top_pct,
        width_pct, height_pct, rotation_deg, hidden, revision,
        last_mutation_id, updated_at
      ) values (
        p_actor_id, v_organization_id, p_walkthrough_id, p_floor_id, p_asset_id,
        v_source_asset_id, p_page_index, v_source_id,
        (v_edit->>'leftPct')::double precision,
        (v_edit->>'topPct')::double precision,
        (v_edit->>'widthPct')::double precision,
        (v_edit->>'heightPct')::double precision,
        (v_edit->>'rotationDeg')::double precision,
        (v_edit->>'hidden')::boolean,
        1, p_mutation_id, v_now
      );
    else
      update public.imported_pdf_annotation_edits stored
      set
        left_pct = (v_edit->>'leftPct')::double precision,
        top_pct = (v_edit->>'topPct')::double precision,
        width_pct = (v_edit->>'widthPct')::double precision,
        height_pct = (v_edit->>'heightPct')::double precision,
        rotation_deg = (v_edit->>'rotationDeg')::double precision,
        hidden = (v_edit->>'hidden')::boolean,
        revision = v_expected_revision + 1,
        last_mutation_id = p_mutation_id,
        updated_at = v_now
      where stored.asset_id = p_asset_id
        and stored.page_index = p_page_index
        and stored.source_annotation_id = v_source_id
        and stored.revision = v_expected_revision;
      if not found then
        raise exception 'imported PDF edit revision conflict'
          using errcode = '40001';
      end if;
    end if;
  end loop;

  return query
  select
    'committed'::text,
    stored.asset_id,
    stored.source_asset_id,
    stored.source_annotation_id,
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
    on stored.source_annotation_id = edit.value->>'sourceId'
  where stored.asset_id = p_asset_id
    and stored.page_index = p_page_index
  order by stored.source_annotation_id;
end;
$$;

revoke all on function public.commit_imported_pdf_annotation_edits(
  uuid, uuid, uuid, uuid, integer, uuid, jsonb
) from public, anon, authenticated;
grant execute on function public.commit_imported_pdf_annotation_edits(
  uuid, uuid, uuid, uuid, integer, uuid, jsonb
) to authenticated, service_role;

create or replace function public.get_public_imported_pdf_annotation_edits(
  p_token text
)
returns table (
  walkthrough_id uuid,
  floor_id uuid,
  asset_id uuid,
  source_asset_id uuid,
  page_index integer,
  source_id text,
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
stable
set search_path = pg_catalog, public, extensions
as $$
declare
  v_walkthrough_id uuid;
begin
  if nullif(btrim(p_token), '') is null then
    return;
  end if;
  select link.walkthrough_id into v_walkthrough_id
  from public.share_links link
  join public.walkthroughs walkthrough
    on walkthrough.id = link.walkthrough_id
   and walkthrough.deleted_at is null
  where link.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and link.revoked_at is null
    and link.expires_at > now();
  if not found then
    return;
  end if;

  return query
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
   and floor.deleted_at is null
  join public.floor_assets asset
    on asset.id = edit.asset_id
   and asset.walkthrough_id = edit.walkthrough_id
   and asset.floor_id = edit.floor_id
   and asset.deleted_at is null
  join public.floor_assets source
    on source.id = edit.source_asset_id
   and source.walkthrough_id = edit.walkthrough_id
   and source.floor_id = edit.floor_id
   and source.deleted_at is null
  where edit.walkthrough_id = v_walkthrough_id
  order by edit.asset_id, edit.page_index, edit.source_annotation_id;
end;
$$;

revoke all on function public.get_public_imported_pdf_annotation_edits(text)
  from public, anon, authenticated;
grant execute on function public.get_public_imported_pdf_annotation_edits(text)
  to service_role;

commit;
