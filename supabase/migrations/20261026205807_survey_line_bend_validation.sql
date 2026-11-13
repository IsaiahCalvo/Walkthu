begin;
set local lock_timeout = '5s';
set local statement_timeout = '2min';

-- The curve through-point is optional; all prior shape and permission checks remain.
alter function private.annotation_stroke_point_count(jsonb) rename to annotation_stroke_point_count_base_20261026_lines;
create function private.annotation_stroke_point_count(p_stroke jsonb)
returns integer language plpgsql immutable set search_path = '' as $$
declare midpoint jsonb; coordinate text;
begin
 if p_stroke#>'{shape}' ? 'midpoint' then
  midpoint:=p_stroke#>'{shape,midpoint}';
  if p_stroke#>>'{shape,kind}' not in ('line','arrow')
   or jsonb_typeof(midpoint)<>'object'
   or not(midpoint ?& array['xPct','yPct'])
   or (select count(*) from jsonb_object_keys(midpoint))<>2 then return -1; end if;
  foreach coordinate in array array['xPct','yPct'] loop
   if jsonb_typeof(midpoint->coordinate)<>'number'
    or (midpoint->>coordinate)::numeric not between 0 and 1 then return -1; end if;
  end loop;
  return private.annotation_stroke_point_count_base_20261026_lines(p_stroke #- '{shape,midpoint}');
 end if;
 return private.annotation_stroke_point_count_base_20261026_lines(p_stroke);
exception when others then return -1;
end;
$$;
revoke all on function private.annotation_stroke_point_count_base_20261026_lines(jsonb), private.annotation_stroke_point_count(jsonb) from public, anon, authenticated, service_role;
grant execute on function private.annotation_stroke_point_count_base_20261026_lines(jsonb), private.annotation_stroke_point_count(jsonb) to postgres;
commit;
