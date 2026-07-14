begin;

create table private.annotation_mutation_receipts (
  actor_id uuid not null,
  mutation_id uuid not null,
  walkthrough_id uuid not null,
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

create index annotation_mutation_receipts_created_at_idx
  on private.annotation_mutation_receipts(created_at);

alter table private.annotation_mutation_receipts enable row level security;

comment on table private.annotation_mutation_receipts is
  'Durable KAL-351 replay keys. Keep indefinitely until an explicit, client-aware retention policy is deployed; created_at index supports audited cleanup.';

revoke all on table private.annotation_mutation_receipts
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
  v_payload_hash bytea;
  v_receipt_hash bytea;
  v_metadata jsonb;
  v_output jsonb;
  v_operation jsonb;
  v_row public.annotations%rowtype;
  v_locked_count integer := 0;
  v_total_points bigint;
  v_now timestamptz := statement_timestamp();
begin
  if v_actor_id is null then
    raise exception 'annotation mutation authorization failed'
      using errcode = '42501';
  end if;
  if p_walkthrough_id is null or p_mutation_id is null then
    raise exception 'invalid annotation mutation'
      using errcode = '22023';
  end if;
  if p_operations is null
     or jsonb_typeof(p_operations) <> 'array'
     or jsonb_array_length(p_operations) < 1
     or jsonb_array_length(p_operations) > 50
     or octet_length(convert_to(p_operations::text, 'UTF8')) > 524288 then
    raise exception 'invalid annotation mutation'
      using errcode = '22023';
  end if;

  -- Lock the live parent and active membership through this transaction before
  -- reading or creating a replay receipt, so outsiders cannot probe receipt keys.
  perform private.lock_actor_walkthrough_write_access(
    v_actor_id,
    p_walkthrough_id
  );
  -- Pending uploads are server-managed and are not workspace content yet.
  perform 1
  from private.walkthrough_upload_scaffolds scaffold
  where scaffold.walkthrough_id = p_walkthrough_id
    and scaffold.status = 'pending'
  for share;
  if found then
    raise exception 'annotation mutation authorization failed'
      using errcode = '42501';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_operations) operation(value)
    where jsonb_typeof(operation.value) <> 'object'
       or jsonb_typeof(operation.value -> 'type') <> 'string'
       or operation.value ->> 'type' not in ('update', 'delete')
       or jsonb_typeof(operation.value -> 'annotationId') <> 'string'
       or (operation.value ->> 'annotationId')
            !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       or jsonb_typeof(operation.value -> 'expectedRevision') <> 'number'
       or (operation.value ->> 'expectedRevision') !~ '^[1-9][0-9]{0,9}$'
       or (operation.value ->> 'expectedRevision')::numeric
            > 2147483647
       or exists (
         select 1
         from jsonb_object_keys(operation.value) key
         where key not in (
           'type', 'annotationId', 'expectedRevision', 'stroke'
         )
       )
       or (
         operation.value ->> 'type' = 'delete'
         and (
           operation.value ? 'stroke'
           or (
             select count(*) from jsonb_object_keys(operation.value)
           ) <> 3
         )
       )
       or (
         operation.value ->> 'type' = 'update'
         and (
           not operation.value ? 'stroke'
           or (
             select count(*) from jsonb_object_keys(operation.value)
           ) <> 4
         )
       )
  ) then
    raise exception 'invalid annotation mutation'
      using errcode = '22023';
  end if;

  if (
    select count(*) <> count(distinct lower(operation.value ->> 'annotationId'))
    from jsonb_array_elements(p_operations) operation(value)
  ) then
    raise exception 'duplicate annotation target'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_operations) operation(value)
    where operation.value ->> 'type' = 'update'
      and (
        jsonb_typeof(operation.value -> 'stroke') <> 'object'
        or exists (
          select 1
          from jsonb_object_keys(operation.value -> 'stroke') key
          where key not in ('points', 'geometry', 'color', 'opacity', 'widthPx')
        )
        or (
          select count(*)
          from jsonb_object_keys(operation.value -> 'stroke')
        ) <> 5
        or jsonb_typeof(operation.value #> '{stroke,points}') <> 'array'
        or jsonb_typeof(operation.value #> '{stroke,geometry}') <> 'object'
        or jsonb_typeof(operation.value #> '{stroke,geometry,type}') <> 'string'
        or operation.value #>> '{stroke,geometry,type}'
             not in ('centerline', 'outline')
        or exists (
          select 1
          from jsonb_object_keys(operation.value #> '{stroke,geometry}') key
          where key not in ('type', 'segments', 'polygons')
        )
        or (
          select count(*)
          from jsonb_object_keys(operation.value #> '{stroke,geometry}')
        ) <> 2
        or (
          operation.value #>> '{stroke,geometry,type}' = 'centerline'
          and (
            jsonb_typeof(operation.value #> '{stroke,geometry,segments}') <> 'array'
            or operation.value #> '{stroke,geometry}' ? 'polygons'
            or jsonb_array_length(
              operation.value #> '{stroke,geometry,segments}'
            ) not between 1 and 64
            or operation.value #> '{stroke,points}' is distinct from
               operation.value #> '{stroke,geometry,segments,0}'
          )
        )
        or (
          operation.value #>> '{stroke,geometry,type}' = 'outline'
          and (
            jsonb_typeof(operation.value #> '{stroke,geometry,polygons}') <> 'array'
            or operation.value #> '{stroke,geometry}' ? 'segments'
            or jsonb_array_length(
              operation.value #> '{stroke,geometry,polygons}'
            ) not between 1 and 32
            or operation.value #> '{stroke,points}' is distinct from
               operation.value #> '{stroke,geometry,polygons,0,0}'
          )
        )
        or jsonb_typeof(operation.value #> '{stroke,color}') <> 'string'
        or length(operation.value #>> '{stroke,color}') > 16
        or (operation.value #>> '{stroke,color}')
             !~* '^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$'
        or jsonb_typeof(operation.value #> '{stroke,opacity}') <> 'number'
        or (operation.value #>> '{stroke,opacity}')::numeric < 0
        or (operation.value #>> '{stroke,opacity}')::numeric > 1
        or jsonb_typeof(operation.value #> '{stroke,widthPx}') <> 'number'
        or (operation.value #>> '{stroke,widthPx}')::numeric <= 0
        or (operation.value #>> '{stroke,widthPx}')::numeric > 200
      )
  ) then
    raise exception 'invalid annotation stroke'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_operations) operation(value)
    cross join lateral jsonb_array_elements(
      case
        when operation.value #>> '{stroke,geometry,type}' = 'centerline'
          then operation.value #> '{stroke,geometry,segments}'
        else '[]'::jsonb
      end
    ) segment(value)
    where operation.value ->> 'type' = 'update'
      and (
        jsonb_typeof(segment.value) <> 'array'
        or jsonb_array_length(segment.value) < 1
      )
  ) then
    raise exception 'invalid annotation segment'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_operations) operation(value)
    cross join lateral jsonb_array_elements(
      case
        when operation.value #>> '{stroke,geometry,type}' = 'outline'
          then operation.value #> '{stroke,geometry,polygons}'
        else '[]'::jsonb
      end
    ) polygon(value)
    where operation.value ->> 'type' = 'update'
      and (
        jsonb_typeof(polygon.value) <> 'array'
        or jsonb_array_length(polygon.value) not between 1 and 32
      )
  ) then
    raise exception 'invalid annotation polygon'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_operations) operation(value)
    cross join lateral jsonb_array_elements(
      case
        when operation.value #>> '{stroke,geometry,type}' = 'outline'
          then operation.value #> '{stroke,geometry,polygons}'
        else '[]'::jsonb
      end
    ) polygon(value)
    cross join lateral jsonb_array_elements(polygon.value) ring(value)
    where operation.value ->> 'type' = 'update'
      and (
        jsonb_typeof(ring.value) <> 'array'
        or jsonb_array_length(ring.value) < 3
        or (
          select count(distinct point.value)
          from jsonb_array_elements(ring.value) point(value)
        ) < 3
      )
  ) then
    raise exception 'invalid annotation outline ring'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_operations) operation(value)
    where operation.value ->> 'type' = 'update'
      and operation.value #>> '{stroke,geometry,type}' = 'outline'
      and (
        select count(*)
        from jsonb_array_elements(
          operation.value #> '{stroke,geometry,polygons}'
        ) polygon(value)
        cross join lateral jsonb_array_elements(polygon.value) ring(value)
      ) > 128
  ) then
    raise exception 'annotation stroke has too many rings'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_operations) operation(value)
    where operation.value ->> 'type' = 'update'
      and (
        select count(*)
        from (
          select point.value
          from jsonb_array_elements(
            case
              when operation.value #>> '{stroke,geometry,type}' = 'centerline'
                then operation.value #> '{stroke,geometry,segments}'
              else '[]'::jsonb
            end
          ) segment(value)
          cross join lateral jsonb_array_elements(segment.value) point(value)
          union all
          select point.value
          from jsonb_array_elements(
            case
              when operation.value #>> '{stroke,geometry,type}' = 'outline'
                then operation.value #> '{stroke,geometry,polygons}'
              else '[]'::jsonb
            end
          ) polygon(value)
          cross join lateral jsonb_array_elements(polygon.value) ring(value)
          cross join lateral jsonb_array_elements(ring.value) point(value)
        ) stroke_point
      ) > 10000
  ) then
    raise exception 'annotation stroke too large'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_operations) operation(value)
    cross join lateral (
      select point.value
      from jsonb_array_elements(
        case
          when operation.value #>> '{stroke,geometry,type}' = 'centerline'
            then operation.value #> '{stroke,geometry,segments}'
          else '[]'::jsonb
        end
      ) segment(value)
      cross join lateral jsonb_array_elements(segment.value) point(value)
      union all
      select point.value
      from jsonb_array_elements(
        case
          when operation.value #>> '{stroke,geometry,type}' = 'outline'
            then operation.value #> '{stroke,geometry,polygons}'
          else '[]'::jsonb
        end
      ) polygon(value)
      cross join lateral jsonb_array_elements(polygon.value) ring(value)
      cross join lateral jsonb_array_elements(ring.value) point(value)
    ) point
    where operation.value ->> 'type' = 'update'
      and (
        jsonb_typeof(point.value) <> 'object'
        or (
          select count(*) from jsonb_object_keys(point.value)
        ) <> 2
        or exists (
          select 1
          from jsonb_object_keys(point.value) key
          where key not in ('xPct', 'yPct')
        )
        or jsonb_typeof(point.value -> 'xPct') <> 'number'
        or jsonb_typeof(point.value -> 'yPct') <> 'number'
        or (point.value ->> 'xPct')::numeric < 0
        or (point.value ->> 'xPct')::numeric > 1
        or (point.value ->> 'yPct')::numeric < 0
        or (point.value ->> 'yPct')::numeric > 1
      )
  ) then
    raise exception 'invalid annotation point'
      using errcode = '22023';
  end if;

  select coalesce(count(*), 0)
    into v_total_points
  from jsonb_array_elements(p_operations) operation(value)
  cross join lateral (
    select point.value
    from jsonb_array_elements(
      case
        when operation.value #>> '{stroke,geometry,type}' = 'centerline'
          then operation.value #> '{stroke,geometry,segments}'
        else '[]'::jsonb
      end
    ) segment(value)
    cross join lateral jsonb_array_elements(segment.value) point(value)
    union all
    select point.value
    from jsonb_array_elements(
      case
        when operation.value #>> '{stroke,geometry,type}' = 'outline'
          then operation.value #> '{stroke,geometry,polygons}'
        else '[]'::jsonb
      end
    ) polygon(value)
    cross join lateral jsonb_array_elements(polygon.value) ring(value)
    cross join lateral jsonb_array_elements(ring.value) point(value)
  ) point
  where operation.value ->> 'type' = 'update';
  if v_total_points > 20000 then
    raise exception 'annotation mutation too large'
      using errcode = '22023';
  end if;

  v_payload_hash := extensions.digest(
    convert_to(
      jsonb_build_object(
        'walkthroughId', p_walkthrough_id,
        'operations', p_operations
      )::text,
      'UTF8'
    ),
    'sha256'
  );

  insert into private.annotation_mutation_receipts(
    actor_id,
    mutation_id,
    walkthrough_id,
    payload_hash
  ) values (
    v_actor_id,
    p_mutation_id,
    p_walkthrough_id,
    v_payload_hash
  )
  on conflict (actor_id, mutation_id) do nothing;

  select receipt.payload_hash, receipt.result_metadata
    into v_receipt_hash, v_metadata
  from private.annotation_mutation_receipts receipt
  where receipt.actor_id = v_actor_id
    and receipt.mutation_id = p_mutation_id
  for update;

  if v_receipt_hash is distinct from v_payload_hash then
    raise exception 'annotation mutation key reused'
      using errcode = '22023';
  end if;

  if v_metadata is not null then
    select jsonb_build_object(
      'mutationId', p_mutation_id,
      'annotations', jsonb_agg(
        metadata.value
        || case
             when operation.value ->> 'type' = 'update'
               then jsonb_build_object('stroke', operation.value -> 'stroke')
             else '{}'::jsonb
           end
        order by metadata.ordinality
      )
    )
      into v_output
    from jsonb_array_elements(v_metadata) with ordinality metadata(value, ordinality)
    join jsonb_array_elements(p_operations) with ordinality operation(value, ordinality)
      using (ordinality);
    return v_output;
  end if;

  -- Every target is locked in UUID order and checked before the first write.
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
    v_locked_count := v_locked_count + 1;
    select operation.value
      into v_operation
    from jsonb_array_elements(p_operations) operation(value)
    where (operation.value ->> 'annotationId')::uuid = v_row.id;

    if v_row.walkthrough_id is distinct from p_walkthrough_id
       or v_row.deleted_at is not null then
      raise exception 'annotation unavailable'
        using errcode = 'P0002';
    end if;
    if v_row.version is distinct from
       (v_operation ->> 'expectedRevision')::integer then
      raise exception 'annotation revision conflict'
        using errcode = '40001';
    end if;
    if v_row.version >= 2147483647 then
      raise exception 'annotation revision exhausted'
        using errcode = '40001';
    end if;
  end loop;

  if v_locked_count <> jsonb_array_length(p_operations) then
    raise exception 'annotation unavailable'
      using errcode = 'P0002';
  end if;

  v_metadata := '[]'::jsonb;
  for v_operation in
    select operation.value
    from jsonb_array_elements(p_operations) with ordinality operation(value, ordinality)
    order by operation.ordinality
  loop
    if v_operation ->> 'type' = 'update' then
      update public.annotations annotation
      set stroke = v_operation -> 'stroke',
          version = annotation.version + 1,
          updated_at = v_now
      where annotation.id = (v_operation ->> 'annotationId')::uuid
        and annotation.walkthrough_id = p_walkthrough_id
        and annotation.deleted_at is null
        and annotation.version = (v_operation ->> 'expectedRevision')::integer
      returning annotation.* into v_row;
    else
      update public.annotations annotation
      set deleted_at = v_now,
          version = annotation.version + 1,
          updated_at = v_now
      where annotation.id = (v_operation ->> 'annotationId')::uuid
        and annotation.walkthrough_id = p_walkthrough_id
        and annotation.deleted_at is null
        and annotation.version = (v_operation ->> 'expectedRevision')::integer
      returning annotation.* into v_row;
    end if;

    if not found then
      raise exception 'annotation revision conflict'
        using errcode = '40001';
    end if;

    v_metadata := v_metadata || jsonb_build_array(
      jsonb_build_object(
        'id', v_row.id,
        'revision', v_row.version,
        'updatedAt', v_row.updated_at,
        'deletedAt', v_row.deleted_at
      )
    );
  end loop;

  update private.annotation_mutation_receipts receipt
  set result_metadata = v_metadata,
      completed_at = v_now
  where receipt.actor_id = v_actor_id
    and receipt.mutation_id = p_mutation_id;

  select jsonb_build_object(
    'mutationId', p_mutation_id,
    'annotations', jsonb_agg(
      metadata.value
      || case
           when operation.value ->> 'type' = 'update'
             then jsonb_build_object('stroke', operation.value -> 'stroke')
           else '{}'::jsonb
         end
      order by metadata.ordinality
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
  'KAL-351 bounded, exact-walkthrough, atomic CAS mutation for saved strokes.';

commit;
