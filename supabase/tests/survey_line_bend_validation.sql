begin;
do $$
declare stroke jsonb := '{"points":[{"xPct":0.2,"yPct":0.2},{"xPct":0.8,"yPct":0.2}],"geometry":{"type":"centerline","segments":[[{"xPct":0.2,"yPct":0.2},{"xPct":0.8,"yPct":0.2}]]},"color":"#000000","widthPx":2,"opacity":1,"shape":{"kind":"line"}}';
 midpoint jsonb; changed jsonb;
begin
 if private.annotation_stroke_point_count(stroke)<>2 then raise exception 'Straight line rejected'; end if;
 changed:=jsonb_set(stroke,'{shape,midpoint}','{"xPct":0.5,"yPct":0.5}');
 if private.annotation_stroke_point_count(changed)<>2 then raise exception 'Curve rejected'; end if;
 changed:=jsonb_set(changed,'{shape,kind}','"arrow"');changed:=jsonb_set(changed,'{shape,arrowheadStyle}','"vShape"');
 if private.annotation_stroke_point_count(changed)<>2 then raise exception 'Curved arrow rejected'; end if;
 foreach midpoint in array array['null'::jsonb,'{"xPct":2,"yPct":0.5}'::jsonb,'{"xPct":"0.5","yPct":0.5}'::jsonb,'{"xPct":0.5}'::jsonb,'{"xPct":0.5,"yPct":0.5,"extra":1}'::jsonb] loop
  if private.annotation_stroke_point_count(jsonb_set(stroke,'{shape,midpoint}',midpoint))<>-1 then raise exception 'Invalid curve accepted: %',midpoint; end if;
 end loop;
 if has_function_privilege('anon','private.annotation_stroke_point_count(jsonb)','EXECUTE') or has_function_privilege('authenticated','private.annotation_stroke_point_count(jsonb)','EXECUTE') then raise exception 'Private validator exposed'; end if;
end $$;
rollback;
