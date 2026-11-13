begin;
set local lock_timeout = '5s';
set local statement_timeout = '2min';

-- Stamps are text boxes drawn with a square border and centred words. They
-- carry text.kind = 'stamp' and otherwise follow every callout rule.
alter function private.annotation_stroke_point_count(jsonb) rename to annotation_stroke_point_count_base_20261113_stamps;
create function private.annotation_stroke_point_count(p_stroke jsonb)
returns integer language plpgsql immutable set search_path = '' as $$
begin
 if p_stroke#>>'{text,kind}' = 'stamp' then
  return private.annotation_stroke_point_count_base_20261113_stamps(jsonb_set(p_stroke, '{text,kind}', '"callout"'::jsonb));
 end if;
 return private.annotation_stroke_point_count_base_20261113_stamps(p_stroke);
exception when others then return -1;
end;
$$;
revoke all on function private.annotation_stroke_point_count_base_20261113_stamps(jsonb), private.annotation_stroke_point_count(jsonb) from public, anon, authenticated, service_role;
grant execute on function private.annotation_stroke_point_count_base_20261113_stamps(jsonb), private.annotation_stroke_point_count(jsonb) to postgres;
commit;
