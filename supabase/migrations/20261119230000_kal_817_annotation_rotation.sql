begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- Keep the validator's identity: other functions and table constraints
-- already call it. Save its previous definition only on the first run.
do $copy$
declare
  definition text;
begin
  if to_regprocedure('private.annotation_stroke_point_count_before_rotation(jsonb)') is null then
    definition := pg_get_functiondef('private.annotation_stroke_point_count(jsonb)'::regprocedure);
    execute replace(definition, 'FUNCTION private.annotation_stroke_point_count(',
                                'FUNCTION private.annotation_stroke_point_count_before_rotation(');
  end if;
end;
$copy$;

create or replace function private.annotation_stroke_point_count(p_stroke jsonb)
returns integer language plpgsql immutable set search_path = '' as $fn$
begin
  if p_stroke ? 'rotationDeg' then
    if jsonb_typeof(p_stroke->'rotationDeg') <> 'number'
      or (p_stroke->>'rotationDeg')::numeric < 0
      or (p_stroke->>'rotationDeg')::numeric >= 360 then
      return -1;
    end if;
    p_stroke := p_stroke - 'rotationDeg';
  end if;
  return private.annotation_stroke_point_count_before_rotation(p_stroke);
end;
$fn$;

revoke all on function private.annotation_stroke_point_count_before_rotation(jsonb) from public, anon, authenticated, service_role;
grant execute on function private.annotation_stroke_point_count_before_rotation(jsonb) to postgres;

commit;
