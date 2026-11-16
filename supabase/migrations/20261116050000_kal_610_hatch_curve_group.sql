begin;
set local lock_timeout = '5s';
set local statement_timeout = '2min';

-- KAL-610 (Survey's Hatch fill, Curved polyline and Group): marks may carry
-- shape.hatch, shape.spline = { step } and a groupId. Checked here, then
-- stripped before the existing rules run. Adds only; nothing else changes.
alter function private.annotation_stroke_point_count(jsonb) rename to annotation_stroke_point_count_base_20261116_kal610;
create function private.annotation_stroke_point_count(p_stroke jsonb)
returns integer language plpgsql immutable set search_path = '' as $fn$
declare
 v jsonb := p_stroke;
 s jsonb := p_stroke->'shape';
 spline jsonb;
 n integer;
begin
 if jsonb_typeof(v) <> 'object' then
  return private.annotation_stroke_point_count_base_20261116_kal610(v);
 end if;
 -- Group: marks that pick and move together carry one shared uuid.
 if v ? 'groupId' then
  if jsonb_typeof(v->'groupId') <> 'string'
     or (v->>'groupId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
   return -1;
  end if;
  v := v - 'groupId';
 end if;
 if jsonb_typeof(s) = 'object' then
  -- Hatch fill: a line pattern inside a rect, ellipse or polygon.
  if s ? 'hatch' then
   if jsonb_typeof(s->'hatch') <> 'string'
      or (s->>'hatch') not in ('diagonal','back-diagonal','crosshatch','horizontal','vertical','grid')
      or coalesce(s->>'kind', '') not in ('rect','ellipse','polygon')
      or v ? 'measure' then
    return -1;
   end if;
   s := s - 'hatch';
  end if;
  -- Curved polyline: dense points, clicked corner j at points[j * step].
  if s ? 'spline' then
   spline := s->'spline';
   if jsonb_typeof(spline) <> 'object'
      or exists (select 1 from jsonb_object_keys(spline) k where k <> 'step')
      or jsonb_typeof(spline->'step') <> 'number'
      or (spline->>'step') !~ '^[0-9]+$'
      or (spline->>'step')::integer not between 2 and 32
      or coalesce(s->>'kind', '') <> 'polyline'
      or jsonb_typeof(v->'points') <> 'array' then
    return -1;
   end if;
   n := jsonb_array_length(v->'points');
   if n < (spline->>'step')::integer + 1 or (n - 1) % (spline->>'step')::integer <> 0 then
    return -1;
   end if;
   s := s - 'spline';
  end if;
  v := jsonb_set(v, '{shape}', s);
 end if;
 return private.annotation_stroke_point_count_base_20261116_kal610(v);
exception when others then return -1;
end;
$fn$;
revoke all on function private.annotation_stroke_point_count_base_20261116_kal610(jsonb), private.annotation_stroke_point_count(jsonb) from public, anon, authenticated, service_role;
grant execute on function private.annotation_stroke_point_count_base_20261116_kal610(jsonb), private.annotation_stroke_point_count(jsonb) to postgres;
commit;
