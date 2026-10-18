begin;

-- Keep the database save/restore validator aligned with annotation-mutation.ts.
create function private.annotation_stroke_point_count_base_20261017(p_stroke jsonb)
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
  v_text jsonb;
  v_points integer := 0;
  v_rings integer := 0;
begin
  if p_stroke is null
     or jsonb_typeof(p_stroke) <> 'object'
     or (select count(*) from jsonb_object_keys(p_stroke)) not between 5 and 8
     or exists (
       select 1 from jsonb_object_keys(p_stroke) key
       where key not in ('points', 'geometry', 'color', 'opacity', 'widthPx', 'shape', 'lineStyle', 'text')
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

  if p_stroke ? 'lineStyle' and (
    jsonb_typeof(p_stroke -> 'lineStyle') <> 'string'
    or p_stroke ->> 'lineStyle' not in ('solid', 'dashed', 'dotted')
  ) then return -1; end if;

  if p_stroke ? 'text' then
    v_text := p_stroke -> 'text';
    if jsonb_typeof(v_text) <> 'object'
       or (select count(*) from jsonb_object_keys(v_text)) <> 3
       or exists (select 1 from jsonb_object_keys(v_text) key where key not in ('kind', 'value', 'fontSizePx'))
       or jsonb_typeof(v_text -> 'kind') <> 'string'
       or v_text ->> 'kind' not in ('text', 'callout')
       or jsonb_typeof(v_text -> 'value') <> 'string'
       or length(btrim(v_text ->> 'value', E' \t\r\n')) = 0
       or length(v_text ->> 'value') > 4000
       or jsonb_typeof(v_text -> 'fontSizePx') <> 'number'
       or (v_text ->> 'fontSizePx')::numeric not between 6 and 200
       or p_stroke ? 'shape'
       or v_geometry ->> 'type' <> 'centerline'
       or jsonb_array_length(v_geometry -> 'segments') <> 1
       or jsonb_array_length(v_geometry #> '{segments,0}') <> 5
       or v_geometry #> '{segments,0,0}' is distinct from v_geometry #> '{segments,0,4}' then
      return -1;
    end if;
  end if;

  return v_points;
exception when others then
  return -1;
end;
$$;


create function private.annotation_text_format_valid(p_format jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb;
begin
  if jsonb_typeof(p_format) is distinct from 'object' then return false; end if;
  for k, v in select key,value from jsonb_each(p_format) loop
    if k in ('bold','italic','underline','strike') then
      if jsonb_typeof(v) <> 'boolean' then return false; end if;
    elsif k = 'fontFamily' then
      if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^[a-zA-Z0-9 -]{1,64}$' then return false; end if;
    elsif k = 'textAlign' then
      if jsonb_typeof(v) <> 'string' or (v #>> '{}') not in ('left','center','right','justify') then return false; end if;
    elsif k = 'verticalAlign' then
      if jsonb_typeof(v) <> 'string' or (v #>> '{}') not in ('top','middle','bottom') then return false; end if;
    elsif k = 'arrowheadStyle' then
      if jsonb_typeof(v) <> 'string' or (v #>> '{}') not in ('none','solidTriangle','vShape','openCircle','square','horizontalLine','openTriangle','diamond','slash') then return false; end if;
    elsif k in ('borderColor','fillColor') then
      if jsonb_typeof(v) <> 'string' or ((v #>> '{}') !~* '^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$' and not (k='fillColor' and v='"transparent"'::jsonb)) then return false; end if;
    elsif k in ('borderOpacity','fillOpacity') then
      if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not between 0 and 1 then return false; end if;
    elsif k='borderWidth' then
      if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not between 1 and 200 then return false; end if;
    else return false;
    end if;
  end loop;
  return true;
exception when others then return false;
end;
$$;

create or replace function private.annotation_stroke_point_count(p_stroke jsonb)
returns integer language plpgsql immutable set search_path = '' as $$
declare v_text jsonb; v_plain jsonb; v_segments jsonb; v_count integer;
begin
  if (p_stroke ? 'locked' and jsonb_typeof(p_stroke->'locked') <> 'boolean')
     or (p_stroke ? 'order' and (jsonb_typeof(p_stroke->'order') <> 'number' or (p_stroke->>'order')::numeric <> trunc((p_stroke->>'order')::numeric) or abs((p_stroke->>'order')::numeric) > 1000000000)) then return -1; end if;
  p_stroke := p_stroke - 'locked' - 'order';
  if not (p_stroke ? 'text') then return private.annotation_stroke_point_count_base_20261017(p_stroke); end if;
  v_text := p_stroke -> 'text';
  if jsonb_typeof(v_text) <> 'object'
     or exists(select 1 from jsonb_object_keys(v_text) k where k not in ('kind','value','fontSizePx','format'))
     or (v_text ? 'format' and not private.annotation_text_format_valid(v_text -> 'format')) then return -1; end if;
  v_segments := p_stroke #> '{geometry,segments}';
  if jsonb_typeof(v_segments) <> 'array'
     or (jsonb_array_length(v_segments) <> 1 and not (
       v_text ->> 'kind' = 'callout' and jsonb_array_length(v_segments) = 2
       and jsonb_array_length(v_segments -> 1) = 3
     )) then return -1; end if;
  v_plain := jsonb_set(p_stroke, '{text}', v_text - 'format');
  v_plain := jsonb_set(v_plain, '{geometry,segments}', jsonb_build_array(v_segments -> 0));
  if private.annotation_stroke_point_count_base_20261017(v_plain) < 0 then return -1; end if;
  -- Validate every leader point with the same bounds/count contract as ink.
  v_count := private.annotation_stroke_point_count_base_20261017(p_stroke - 'text');
  return v_count;
exception when others then return -1;
end;
$$;

revoke all on function private.annotation_stroke_point_count_base_20261017(jsonb), private.annotation_text_format_valid(jsonb), private.annotation_stroke_point_count(jsonb) from public, anon, authenticated, service_role;
grant execute on function private.annotation_stroke_point_count_base_20261017(jsonb), private.annotation_text_format_valid(jsonb), private.annotation_stroke_point_count(jsonb) to postgres;
commit;
