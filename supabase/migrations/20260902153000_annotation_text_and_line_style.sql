begin;

-- Keep the reviewed point and shape checks intact. This wrapper admits the
-- two new style fields, checks them, then sends the base stroke to that code.
alter function private.annotation_stroke_point_count(jsonb)
  rename to annotation_stroke_point_count_legacy;

create function private.annotation_stroke_point_count(p_stroke jsonb)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_text jsonb;
  v_geometry jsonb;
  v_segment jsonb;
begin
  if p_stroke is null
     or jsonb_typeof(p_stroke) <> 'object'
     or exists (
       select 1 from jsonb_object_keys(p_stroke) key
       where key not in (
         'points', 'geometry', 'color', 'opacity', 'widthPx',
         'shape', 'lineStyle', 'text'
       )
     ) then
    return -1;
  end if;

  if p_stroke ? 'lineStyle' and (
    jsonb_typeof(p_stroke -> 'lineStyle') <> 'string'
    or p_stroke ->> 'lineStyle' not in ('solid', 'dashed', 'dotted')
  ) then
    return -1;
  end if;

  if p_stroke ? 'text' then
    v_text := p_stroke -> 'text';
    v_geometry := p_stroke -> 'geometry';
    v_segment := v_geometry #> '{segments,0}';

    if jsonb_typeof(v_text) <> 'object'
       or (select count(*) from jsonb_object_keys(v_text)) <> 3
       or exists (
         select 1 from jsonb_object_keys(v_text) key
         where key not in ('kind', 'value', 'fontSizePx')
       )
       or jsonb_typeof(v_text -> 'kind') <> 'string'
       or v_text ->> 'kind' not in ('text', 'callout')
       or jsonb_typeof(v_text -> 'value') <> 'string'
       or length(btrim(v_text ->> 'value')) < 1
       or length(v_text ->> 'value') > 4000
       or jsonb_typeof(v_text -> 'fontSizePx') <> 'number'
       or (v_text ->> 'fontSizePx')::numeric not between 6 and 200
       or jsonb_typeof(v_geometry) <> 'object'
       or v_geometry ->> 'type' <> 'centerline'
       or jsonb_typeof(v_geometry -> 'segments') <> 'array'
       or jsonb_array_length(v_geometry -> 'segments') <> 1
       or jsonb_typeof(v_segment) <> 'array'
       or jsonb_array_length(v_segment) <> 5
       or v_segment -> 0 is distinct from v_segment -> 4 then
      return -1;
    end if;
  end if;

  return private.annotation_stroke_point_count_legacy(
    p_stroke - 'lineStyle' - 'text'
  );
exception when others then
  return -1;
end;
$$;

revoke all on function private.annotation_stroke_point_count(jsonb)
  from public, anon, authenticated, service_role;
revoke all on function private.annotation_stroke_point_count_legacy(jsonb)
  from public, anon, authenticated, service_role;

comment on function private.annotation_stroke_point_count(jsonb) is
  'Validates saved annotation strokes, including text and line styles.';
comment on function private.annotation_stroke_point_count_legacy(jsonb) is
  'Base point, geometry, and shape checks used by annotation_stroke_point_count.';

commit;
