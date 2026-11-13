begin;
set local lock_timeout = '5s';
set local statement_timeout = '2min';
-- Add shape styles and measurement data without changing mutation permissions.
alter function private.annotation_stroke_point_count(jsonb) rename to annotation_stroke_point_count_base_20261024_shapes;
create function private.annotation_stroke_point_count(p_stroke jsonb)
returns integer language plpgsql immutable set search_path = '' as $$
declare base jsonb; s jsonb; m jsonb; sc jsonb; points jsonb; k text; kind text; n integer; i integer; area numeric:=0; count_points integer;
begin
 base:=p_stroke;
 if p_stroke ? 'shape' then
  s:=p_stroke->'shape'; kind:=s->>'kind';
  if jsonb_typeof(s)<>'object' or not(s?'kind') or kind not in ('line','arrow','rect','ellipse','polygon','polyline')
   or exists(select 1 from jsonb_object_keys(s) key where key not in ('kind','fillColor','fillOpacity','startArrowheadStyle','arrowheadStyle','cloudIntensity'))
   or p_stroke?'text' or p_stroke?'textMarkup' or p_stroke#>>'{geometry,type}'<>'centerline' then return -1; end if;
  if s?'cloudIntensity' and (jsonb_typeof(s->'cloudIntensity')<>'number' or (s->>'cloudIntensity')::numeric not between 1 and 20) then return -1; end if;
  if s?'fillColor' and (jsonb_typeof(s->'fillColor')<>'string' or (s->>'fillColor'<>'none' and s->>'fillColor'!~* '^#([0-9a-f]{3}|[0-9a-f]{6})$')) then return -1; end if;
  if s?'fillOpacity' and (jsonb_typeof(s->'fillOpacity')<>'number' or (s->>'fillOpacity')::numeric not between 0 and 1) then return -1; end if;
  foreach k in array array['startArrowheadStyle','arrowheadStyle'] loop
   if s?k and (jsonb_typeof(s->k)<>'string' or s->>k not in ('none','solidTriangle','openTriangle','openCircle','vShape','horizontalLine','diamond','square','slash')) then return -1; end if;
  end loop;
  if kind in ('rect','ellipse','polygon') then
   if s?'arrowheadStyle' or s?'startArrowheadStyle' then return -1; end if;
  elsif s?'fillColor' or s?'fillOpacity' then return -1;
  end if;
  base:=jsonb_set(base,'{shape}',jsonb_build_object('kind',kind));
  if kind in ('polygon','polyline') then
   if jsonb_array_length(p_stroke#>'{geometry,segments}')<>1 then return -1; end if;
   points:=p_stroke#>'{geometry,segments,0}'; n:=jsonb_array_length(points);
   if (select count(distinct value) from jsonb_array_elements(points)) < (case when kind='polygon' then 3 else 2 end) then return -1; end if;
   if kind='polygon' then
    if n<4 or points->0<>points->(n-1) then return -1; end if;
    for i in 0..n-2 loop
     area:=area+(points#>>array[i::text,'xPct'])::numeric*(points#>>array[(i+1)::text,'yPct'])::numeric-(points#>>array[(i+1)::text,'xPct'])::numeric*(points#>>array[i::text,'yPct'])::numeric;
    end loop;
    if abs(area)<=0.0000000001 then return -1; end if;
   end if;
   base:=base-'shape';
  elsif kind='arrow' and s?'arrowheadStyle' and jsonb_array_length(p_stroke#>'{geometry,segments}')=1 then
   base:=jsonb_set(base,'{shape}',jsonb_build_object('kind','line'));
  end if;
 end if;
 if p_stroke#>'{text,format}'?'cloudIntensity' then
  s:=p_stroke#>'{text,format}';
  if jsonb_typeof(s->'cloudIntensity')<>'number' or (s->>'cloudIntensity')::numeric not between 1 and 20 then return -1; end if;
  base:=jsonb_set(base,'{text,format}',s-'cloudIntensity');
 end if;
 if p_stroke->>'lineStyle'='cloud' then
  if not(p_stroke?'text') and (kind is null or kind not in ('rect','ellipse','polygon','polyline')) then return -1; end if;
  base:=base-'lineStyle';
 end if;
 if p_stroke?'measure' then
  m:=p_stroke->'measure';
  if jsonb_typeof(m)<>'object' or not(m?'kind') or jsonb_typeof(m->'kind')<>'string' or exists(select 1 from jsonb_object_keys(m) key where key not in ('kind','scale')) then return -1; end if;
  if not ((m->>'kind'='length' and kind in ('line','polyline')) or (m->>'kind'='area' and kind='polygon')) or kind is null then return -1; end if;
  if m->>'kind' not in ('length','area') then return -1; end if;
  base:=base-'measure';
 end if;
 if p_stroke?'pageScale' then
  if p_stroke?'shape' or p_stroke?'text' or p_stroke?'textMarkup' or p_stroke?'measure' or p_stroke->'opacity'<>'0'::jsonb or p_stroke->'locked'<>'true'::jsonb or not(p_stroke?'locked')
    or p_stroke#>>'{geometry,type}'<>'centerline' or jsonb_array_length(p_stroke#>'{geometry,segments}')<>1 or jsonb_array_length(p_stroke#>'{geometry,segments,0}')<>2 then return -1; end if;
  base:=base-'pageScale';
 end if;
 for sc in select value from jsonb_array_elements(case when p_stroke?'pageScale' then jsonb_build_array(p_stroke->'pageScale') when m?'scale' then jsonb_build_array(m->'scale') else '[]'::jsonb end) loop
  if jsonb_typeof(sc)<>'object' or not(sc?&array['ptPerUnit','unit','label']) or (select count(*) from jsonb_object_keys(sc))<>3
   or jsonb_typeof(sc->'ptPerUnit')<>'number' or (sc->>'ptPerUnit')::numeric<=0 or (sc->>'ptPerUnit')::numeric>1000000000000
   or jsonb_typeof(sc->'unit')<>'string' or sc->>'unit' not in ('in','ft','yd','mm','cm','m')
   or jsonb_typeof(sc->'label')<>'string' or length(sc->>'label')>160 then return -1; end if;
 end loop;
 count_points:=private.annotation_stroke_point_count_base_20261024_shapes(base);
 return count_points;
exception when others then return -1;
end;
$$;
revoke all on function private.annotation_stroke_point_count_base_20261024_shapes(jsonb), private.annotation_stroke_point_count(jsonb) from public, anon, authenticated, service_role;
grant execute on function private.annotation_stroke_point_count_base_20261024_shapes(jsonb), private.annotation_stroke_point_count(jsonb) to postgres;
commit;
