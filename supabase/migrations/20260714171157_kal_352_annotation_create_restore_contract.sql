begin;

alter table private.annotation_mutation_receipts
  add constraint annotation_mutation_receipts_result_metadata_size
  check (
    result_metadata is null
    or octet_length(convert_to(result_metadata::text, 'UTF8')) <= 524288
  );

create or replace function private.annotation_stroke_point_count(p_stroke jsonb)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_geometry jsonb;
  v_segment jsonb;
  v_polygon jsonb;
  v_ring jsonb;
  v_point jsonb;
  v_shape jsonb;
  v_points integer := 0;
  v_rings integer := 0;
begin
  if p_stroke is null
     or jsonb_typeof(p_stroke) <> 'object'
     or (select count(*) from jsonb_object_keys(p_stroke)) not in (5, 6)
     or exists (
       select 1 from jsonb_object_keys(p_stroke) key
       where key not in ('points', 'geometry', 'color', 'opacity', 'widthPx', 'shape')
     )
     or jsonb_typeof(p_stroke -> 'points') <> 'array'
     or jsonb_array_length(p_stroke -> 'points') < 1
     or jsonb_typeof(p_stroke -> 'geometry') <> 'object'
     or jsonb_typeof(p_stroke -> 'color') <> 'string'
     or length(p_stroke ->> 'color') > 16
     or (p_stroke ->> 'color') !~* '^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$'
     or jsonb_typeof(p_stroke -> 'opacity') <> 'number'
     or (p_stroke ->> 'opacity')::numeric not between 0 and 1
     or jsonb_typeof(p_stroke -> 'widthPx') <> 'number'
     or (p_stroke ->> 'widthPx')::numeric <= 0
     or (p_stroke ->> 'widthPx')::numeric > 200 then
    return -1;
  end if;

  v_geometry := p_stroke -> 'geometry';
  if (select count(*) from jsonb_object_keys(v_geometry)) <> 2
     or exists (
       select 1 from jsonb_object_keys(v_geometry) key
       where key not in ('type', 'segments', 'polygons')
     )
     or jsonb_typeof(v_geometry -> 'type') <> 'string'
     or v_geometry ->> 'type' not in ('centerline', 'outline') then
    return -1;
  end if;

  if v_geometry ->> 'type' = 'centerline' then
    if jsonb_typeof(v_geometry -> 'segments') <> 'array'
       or v_geometry ? 'polygons'
       or jsonb_array_length(v_geometry -> 'segments') not between 1 and 64
       or p_stroke -> 'points' is distinct from v_geometry #> '{segments,0}' then
      return -1;
    end if;
    for v_segment in select value from jsonb_array_elements(v_geometry -> 'segments') loop
      if jsonb_typeof(v_segment) <> 'array' or jsonb_array_length(v_segment) < 1 then
        return -1;
      end if;
      v_points := v_points + jsonb_array_length(v_segment);
      if v_points > 10000 then return -1; end if;
      for v_point in select value from jsonb_array_elements(v_segment) loop
        if jsonb_typeof(v_point) <> 'object'
           or (select count(*) from jsonb_object_keys(v_point)) <> 2
           or exists (
             select 1 from jsonb_object_keys(v_point) key
             where key not in ('xPct', 'yPct')
           )
           or jsonb_typeof(v_point -> 'xPct') <> 'number'
           or jsonb_typeof(v_point -> 'yPct') <> 'number'
           or (v_point ->> 'xPct')::numeric not between 0 and 1
           or (v_point ->> 'yPct')::numeric not between 0 and 1 then
          return -1;
        end if;
      end loop;
    end loop;
  else
    if jsonb_typeof(v_geometry -> 'polygons') <> 'array'
       or v_geometry ? 'segments'
       or jsonb_array_length(v_geometry -> 'polygons') not between 1 and 32
       or p_stroke -> 'points' is distinct from v_geometry #> '{polygons,0,0}' then
      return -1;
    end if;
    for v_polygon in select value from jsonb_array_elements(v_geometry -> 'polygons') loop
      if jsonb_typeof(v_polygon) <> 'array'
         or jsonb_array_length(v_polygon) not between 1 and 32 then
        return -1;
      end if;
      v_rings := v_rings + jsonb_array_length(v_polygon);
      if v_rings > 128 then return -1; end if;
      for v_ring in select value from jsonb_array_elements(v_polygon) loop
        if jsonb_typeof(v_ring) <> 'array'
           or jsonb_array_length(v_ring) < 3
           or (select count(distinct value) from jsonb_array_elements(v_ring)) < 3 then
          return -1;
        end if;
        v_points := v_points + jsonb_array_length(v_ring);
        if v_points > 10000 then return -1; end if;
        for v_point in select value from jsonb_array_elements(v_ring) loop
          if jsonb_typeof(v_point) <> 'object'
             or (select count(*) from jsonb_object_keys(v_point)) <> 2
             or exists (
               select 1 from jsonb_object_keys(v_point) key
               where key not in ('xPct', 'yPct')
             )
             or jsonb_typeof(v_point -> 'xPct') <> 'number'
             or jsonb_typeof(v_point -> 'yPct') <> 'number'
             or (v_point ->> 'xPct')::numeric not between 0 and 1
             or (v_point ->> 'yPct')::numeric not between 0 and 1 then
            return -1;
          end if;
        end loop;
      end loop;
    end loop;
  end if;

  if p_stroke ? 'shape' then
    v_shape := p_stroke -> 'shape';
    if jsonb_typeof(v_shape) <> 'object'
       or (select count(*) from jsonb_object_keys(v_shape)) <> 1
       or not v_shape ? 'kind'
       or jsonb_typeof(v_shape -> 'kind') <> 'string'
       or v_shape ->> 'kind' not in ('line', 'arrow', 'rect', 'ellipse')
       or v_geometry ->> 'type' <> 'centerline' then
      return -1;
    end if;
    if v_shape ->> 'kind' = 'line' and not (
      jsonb_array_length(v_geometry -> 'segments') = 1
      and jsonb_array_length(v_geometry #> '{segments,0}') = 2
      and (select count(distinct value) from jsonb_array_elements(v_geometry #> '{segments,0}')) = 2
    ) then return -1; end if;
    if v_shape ->> 'kind' = 'arrow' and not (
      jsonb_array_length(v_geometry -> 'segments') = 2
      and jsonb_array_length(v_geometry #> '{segments,0}') = 2
      and jsonb_array_length(v_geometry #> '{segments,1}') = 3
      and (select count(distinct value) from jsonb_array_elements(v_geometry #> '{segments,0}')) = 2
      and (select count(distinct value) from jsonb_array_elements(v_geometry #> '{segments,1}')) = 3
      and v_geometry #> '{segments,0,1}' = v_geometry #> '{segments,1,1}'
    ) then return -1; end if;
    if v_shape ->> 'kind' = 'rect' and not (
      jsonb_array_length(v_geometry -> 'segments') = 1
      and jsonb_array_length(v_geometry #> '{segments,0}') = 5
      and v_geometry #> '{segments,0,0}' = v_geometry #> '{segments,0,4}'
      and (select count(distinct value) from jsonb_array_elements(v_geometry #> '{segments,0}')) = 4
    ) then return -1; end if;
    if v_shape ->> 'kind' = 'ellipse' and not (
      jsonb_array_length(v_geometry -> 'segments') = 1
      and jsonb_array_length(v_geometry #> '{segments,0}') >= 4
      and v_geometry #> '{segments,0,0}' = v_geometry #> array['segments', '0', (jsonb_array_length(v_geometry #> '{segments,0}') - 1)::text]
      and (select count(distinct value) from jsonb_array_elements(v_geometry #> '{segments,0}')) >= 3
    ) then return -1; end if;
  end if;

  return v_points;
exception when others then
  return -1;
end;
$$;

revoke all on function private.annotation_stroke_point_count(jsonb)
  from public, anon, authenticated, service_role;

create or replace function private.annotation_restorable_stroke_point_count(
  p_stroke jsonb
)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_point jsonb;
  v_points integer;
begin
  v_points := private.annotation_stroke_point_count(p_stroke);
  if v_points >= 1 then return v_points; end if;

  -- Pre-KAL-351 rows may contain the original bounded flat stroke. Restore
  -- preserves that exact stored JSONB payload; the client normalizes it on read.
  if p_stroke is null
     or jsonb_typeof(p_stroke) <> 'object'
     or (select count(*) from jsonb_object_keys(p_stroke)) <> 4
     or exists (
       select 1 from jsonb_object_keys(p_stroke) key
       where key not in ('points', 'color', 'opacity', 'widthPx')
     )
     or jsonb_typeof(p_stroke -> 'points') <> 'array'
     or jsonb_array_length(p_stroke -> 'points') not between 1 and 10000
     or jsonb_typeof(p_stroke -> 'color') <> 'string'
     or length(p_stroke ->> 'color') > 16
     or (p_stroke ->> 'color') !~* '^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$'
     or jsonb_typeof(p_stroke -> 'opacity') <> 'number'
     or (p_stroke ->> 'opacity')::numeric not between 0 and 1
     or jsonb_typeof(p_stroke -> 'widthPx') <> 'number'
     or (p_stroke ->> 'widthPx')::numeric <= 0
     or (p_stroke ->> 'widthPx')::numeric > 200 then
    return -1;
  end if;

  for v_point in select value from jsonb_array_elements(p_stroke -> 'points') loop
    if jsonb_typeof(v_point) <> 'object'
       or (select count(*) from jsonb_object_keys(v_point)) <> 2
       or exists (
         select 1 from jsonb_object_keys(v_point) key
         where key not in ('xPct', 'yPct')
       )
       or jsonb_typeof(v_point -> 'xPct') <> 'number'
       or jsonb_typeof(v_point -> 'yPct') <> 'number'
       or (v_point ->> 'xPct')::numeric not between 0 and 1
       or (v_point ->> 'yPct')::numeric not between 0 and 1 then
      return -1;
    end if;
  end loop;
  return jsonb_array_length(p_stroke -> 'points');
exception when others then
  return -1;
end;
$$;

revoke all on function private.annotation_restorable_stroke_point_count(jsonb)
  from public, anon, authenticated, service_role;

create or replace function public.mutate_saved_annotations(
  p_walkthrough_id uuid,
  p_mutation_id uuid,
  p_operations jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
  v_organization_id uuid;
  v_payload_hash bytea;
  v_receipt_hash bytea;
  v_metadata jsonb;
  v_output jsonb;
  v_operation jsonb;
  v_row public.annotations%rowtype;
  v_locked_count integer := 0;
  v_expected_locked integer := 0;
  v_floor_id uuid;
  v_locked_floors integer := 0;
  v_expected_floors integer := 0;
  v_total_points bigint := 0;
  v_restore_points integer;
  v_now timestamptz := statement_timestamp();
begin
  if v_actor_id is null then
    raise exception 'annotation mutation authorization failed' using errcode = '42501';
  end if;
  if p_walkthrough_id is null or p_mutation_id is null
     or p_operations is null
     or jsonb_typeof(p_operations) <> 'array'
     or jsonb_array_length(p_operations) not between 1 and 50
     or octet_length(convert_to(p_operations::text, 'UTF8')) > 524288 then
    raise exception 'invalid annotation mutation' using errcode = '22023';
  end if;

  v_organization_id := private.lock_actor_walkthrough_write_access(
    v_actor_id,
    p_walkthrough_id
  );
  perform 1 from private.walkthrough_upload_scaffolds scaffold
  where scaffold.walkthrough_id = p_walkthrough_id and scaffold.status = 'pending'
  for share;
  if found then
    raise exception 'annotation mutation authorization failed' using errcode = '42501';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_operations) operation(value)
    where jsonb_typeof(operation.value) <> 'object'
       or jsonb_typeof(operation.value -> 'type') <> 'string'
       or operation.value ->> 'type' not in ('create', 'update', 'delete', 'restore')
       or jsonb_typeof(operation.value -> 'annotationId') <> 'string'
       or (operation.value ->> 'annotationId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       or (
         operation.value ->> 'type' = 'create' and (
           (select count(*) from jsonb_object_keys(operation.value)) <> 6
           or exists (
             select 1 from jsonb_object_keys(operation.value) key
             where key not in ('type', 'annotationId', 'floorId', 'pageIndex', 'kind', 'stroke')
           )
           or not operation.value ? 'floorId'
           or not (
             jsonb_typeof(operation.value -> 'floorId') = 'null'
             or (
               jsonb_typeof(operation.value -> 'floorId') = 'string'
               and (operation.value ->> 'floorId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
             )
           )
           or jsonb_typeof(operation.value -> 'pageIndex') <> 'number'
           or (operation.value ->> 'pageIndex') !~ '^(0|[1-9][0-9]{0,9})$'
           or (operation.value ->> 'pageIndex')::numeric > 2147483647
           or jsonb_typeof(operation.value -> 'kind') <> 'string'
           or operation.value ->> 'kind' not in ('pen', 'highlighter')
           or private.annotation_stroke_point_count(operation.value -> 'stroke') < 1
         )
       )
       or (
         operation.value ->> 'type' = 'update' and (
           (select count(*) from jsonb_object_keys(operation.value)) <> 4
           or exists (
             select 1 from jsonb_object_keys(operation.value) key
             where key not in ('type', 'annotationId', 'expectedRevision', 'stroke')
           )
           or private.annotation_stroke_point_count(operation.value -> 'stroke') < 1
         )
       )
       or (
         operation.value ->> 'type' in ('delete', 'restore') and (
           (select count(*) from jsonb_object_keys(operation.value)) <> 3
           or exists (
             select 1 from jsonb_object_keys(operation.value) key
             where key not in ('type', 'annotationId', 'expectedRevision')
           )
         )
       )
       or (
         operation.value ->> 'type' <> 'create' and (
           jsonb_typeof(operation.value -> 'expectedRevision') <> 'number'
           or (operation.value ->> 'expectedRevision') !~ '^[1-9][0-9]{0,9}$'
           or (operation.value ->> 'expectedRevision')::numeric > 2147483646
         )
       )
  ) then
    raise exception 'invalid annotation mutation' using errcode = '22023';
  end if;

  if (
    select count(*) <> count(distinct lower(operation.value ->> 'annotationId'))
    from jsonb_array_elements(p_operations) operation(value)
  ) then
    raise exception 'duplicate annotation target' using errcode = '22023';
  end if;

  select coalesce(sum(private.annotation_stroke_point_count(operation.value -> 'stroke')), 0)
    into v_total_points
  from jsonb_array_elements(p_operations) operation(value)
  where operation.value ->> 'type' in ('create', 'update');
  if v_total_points > 20000 then
    raise exception 'annotation mutation too large' using errcode = '22023';
  end if;

  v_payload_hash := extensions.digest(
    convert_to(jsonb_build_object(
      'walkthroughId', p_walkthrough_id,
      'operations', p_operations
    )::text, 'UTF8'),
    'sha256'
  );

  insert into private.annotation_mutation_receipts(
    actor_id, mutation_id, walkthrough_id, payload_hash
  ) values (v_actor_id, p_mutation_id, p_walkthrough_id, v_payload_hash)
  on conflict (actor_id, mutation_id) do nothing;

  select receipt.payload_hash, receipt.result_metadata
    into v_receipt_hash, v_metadata
  from private.annotation_mutation_receipts receipt
  where receipt.actor_id = v_actor_id and receipt.mutation_id = p_mutation_id
  for update;

  if v_receipt_hash is distinct from v_payload_hash then
    raise exception 'annotation mutation key reused' using errcode = '22023';
  end if;

  if v_metadata is not null then
    select jsonb_build_object(
      'mutationId', p_mutation_id,
      'annotations', jsonb_agg(
        metadata.value || case
          when operation.value ->> 'type' in ('create', 'update')
            then jsonb_build_object('stroke', operation.value -> 'stroke')
          else '{}'::jsonb
        end order by metadata.ordinality
      )
    )
      into v_output
    from jsonb_array_elements(v_metadata) with ordinality metadata(value, ordinality)
    join jsonb_array_elements(p_operations) with ordinality operation(value, ordinality)
      using (ordinality);
    return v_output;
  end if;

  select count(*) into v_expected_locked
  from jsonb_array_elements(p_operations) operation(value)
  where operation.value ->> 'type' <> 'create';

  for v_row in
    select annotation.*
    from public.annotations annotation
    join (
      select (operation.value ->> 'annotationId')::uuid annotation_id
      from jsonb_array_elements(p_operations) operation(value)
    ) target on target.annotation_id = annotation.id
    order by annotation.id
    for update of annotation
  loop
    select operation.value into v_operation
    from jsonb_array_elements(p_operations) operation(value)
    where (operation.value ->> 'annotationId')::uuid = v_row.id;

    if v_operation ->> 'type' = 'create' then
      raise exception 'annotation id already exists' using errcode = '22023';
    end if;
    v_locked_count := v_locked_count + 1;
    if v_row.walkthrough_id is distinct from p_walkthrough_id then
      raise exception 'annotation unavailable' using errcode = 'P0002';
    end if;
    if v_operation ->> 'type' = 'restore' then
      if v_row.deleted_at is null then
        raise exception 'annotation unavailable' using errcode = 'P0002';
      end if;
      v_restore_points := private.annotation_restorable_stroke_point_count(v_row.stroke);
      if v_restore_points < 1 then
        raise exception 'invalid stored annotation stroke' using errcode = '22023';
      end if;
      v_total_points := v_total_points + v_restore_points;
      if v_total_points > 20000 then
        raise exception 'annotation mutation too large' using errcode = '22023';
      end if;
    elsif v_row.deleted_at is not null then
      raise exception 'annotation unavailable' using errcode = 'P0002';
    end if;
    if v_row.version is distinct from (v_operation ->> 'expectedRevision')::integer then
      raise exception 'annotation revision conflict' using errcode = '40001';
    end if;
    if v_row.version >= 2147483647 then
      raise exception 'annotation revision exhausted' using errcode = '40001';
    end if;
  end loop;

  if v_locked_count <> v_expected_locked then
    raise exception 'annotation unavailable' using errcode = 'P0002';
  end if;
  if v_total_points > 20000 then
    raise exception 'annotation mutation too large' using errcode = '22023';
  end if;

  with floor_targets as (
    select (operation.value ->> 'floorId')::uuid floor_id
    from jsonb_array_elements(p_operations) operation(value)
    where operation.value ->> 'type' = 'create'
      and jsonb_typeof(operation.value -> 'floorId') <> 'null'
    union
    select annotation.floor_id
    from jsonb_array_elements(p_operations) operation(value)
    join public.annotations annotation
      on annotation.id = (operation.value ->> 'annotationId')::uuid
    where operation.value ->> 'type' = 'restore'
      and annotation.floor_id is not null
  )
  select count(*) into v_expected_floors from floor_targets;

  for v_floor_id in
    with floor_targets as (
      select (operation.value ->> 'floorId')::uuid floor_id
      from jsonb_array_elements(p_operations) operation(value)
      where operation.value ->> 'type' = 'create'
        and jsonb_typeof(operation.value -> 'floorId') <> 'null'
      union
      select annotation.floor_id
      from jsonb_array_elements(p_operations) operation(value)
      join public.annotations annotation
        on annotation.id = (operation.value ->> 'annotationId')::uuid
      where operation.value ->> 'type' = 'restore'
        and annotation.floor_id is not null
    )
    select floor.id
    from public.floors floor
    join floor_targets target on target.floor_id = floor.id
    where floor.walkthrough_id = p_walkthrough_id
      and floor.deleted_at is null
    order by floor.id
    for share of floor
  loop
    v_locked_floors := v_locked_floors + 1;
  end loop;
  if v_locked_floors <> v_expected_floors then
    raise exception 'annotation floor unavailable' using errcode = 'P0002';
  end if;

  v_metadata := '[]'::jsonb;
  for v_operation in
    select operation.value
    from jsonb_array_elements(p_operations) with ordinality operation(value, ordinality)
    order by operation.ordinality
  loop
    case v_operation ->> 'type'
      when 'create' then
        insert into public.annotations(
          id, owner_id, organization_id, walkthrough_id, floor_id, page_index,
          kind, stroke, client_id, version, created_at, updated_at, deleted_at
        ) values (
          (v_operation ->> 'annotationId')::uuid,
          v_actor_id,
          v_organization_id,
          p_walkthrough_id,
          nullif(v_operation ->> 'floorId', '')::uuid,
          (v_operation ->> 'pageIndex')::integer,
          v_operation ->> 'kind',
          v_operation -> 'stroke',
          (v_operation ->> 'annotationId')::uuid,
          1,
          v_now,
          v_now,
          null
        ) returning * into v_row;
      when 'update' then
        update public.annotations annotation
        set stroke = v_operation -> 'stroke',
            version = annotation.version + 1,
            updated_at = v_now
        where annotation.id = (v_operation ->> 'annotationId')::uuid
          and annotation.walkthrough_id = p_walkthrough_id
          and annotation.deleted_at is null
          and annotation.version = (v_operation ->> 'expectedRevision')::integer
        returning annotation.* into v_row;
      when 'delete' then
        update public.annotations annotation
        set deleted_at = v_now,
            version = annotation.version + 1,
            updated_at = v_now
        where annotation.id = (v_operation ->> 'annotationId')::uuid
          and annotation.walkthrough_id = p_walkthrough_id
          and annotation.deleted_at is null
          and annotation.version = (v_operation ->> 'expectedRevision')::integer
        returning annotation.* into v_row;
      when 'restore' then
        update public.annotations annotation
        set deleted_at = null,
            version = annotation.version + 1,
            updated_at = v_now
        where annotation.id = (v_operation ->> 'annotationId')::uuid
          and annotation.walkthrough_id = p_walkthrough_id
          and annotation.deleted_at is not null
          and annotation.version = (v_operation ->> 'expectedRevision')::integer
        returning annotation.* into v_row;
    end case;

    if not found then
      raise exception 'annotation revision conflict' using errcode = '40001';
    end if;
    v_metadata := v_metadata || jsonb_build_array(
      jsonb_build_object(
        'id', v_row.id,
        'revision', v_row.version,
        'updatedAt', v_row.updated_at,
        'deletedAt', v_row.deleted_at
      ) || case
        when v_operation ->> 'type' = 'restore'
          then jsonb_build_object('stroke', v_row.stroke)
        else '{}'::jsonb
      end
    );
  end loop;

  if octet_length(convert_to(v_metadata::text, 'UTF8')) > 524288 then
    raise exception 'annotation mutation result too large' using errcode = '22023';
  end if;

  update private.annotation_mutation_receipts receipt
  set result_metadata = v_metadata, completed_at = v_now
  where receipt.actor_id = v_actor_id and receipt.mutation_id = p_mutation_id;

  select jsonb_build_object(
    'mutationId', p_mutation_id,
    'annotations', jsonb_agg(
      metadata.value || case
        when operation.value ->> 'type' in ('create', 'update')
          then jsonb_build_object('stroke', operation.value -> 'stroke')
        else '{}'::jsonb
      end order by metadata.ordinality
    )
  )
    into v_output
  from jsonb_array_elements(v_metadata) with ordinality metadata(value, ordinality)
  join jsonb_array_elements(p_operations) with ordinality operation(value, ordinality)
    using (ordinality);

  return v_output;
end;
$$;

revoke all on function public.mutate_saved_annotations(uuid, uuid, jsonb)
  from public, anon, service_role;
grant execute on function public.mutate_saved_annotations(uuid, uuid, jsonb)
  to authenticated;

comment on function public.mutate_saved_annotations(uuid, uuid, jsonb) is
  'KAL-352 bounded, exact-walkthrough, atomic, idempotent create/restore/update/delete CAS mutation for saved strokes.';

commit;
