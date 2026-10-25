begin;
set local lock_timeout = '5s';
set local statement_timeout = '2min';

-- Extend only the JSON stroke validator. Existing mutation/RLS/access paths stay intact.
alter function private.annotation_stroke_point_count(jsonb)
  rename to annotation_stroke_point_count_base_20261024;

create function private.annotation_stroke_point_count(p_stroke jsonb)
returns integer language plpgsql immutable set search_path = '' as $$
declare target jsonb; m jsonb; q jsonb; p jsonb; k text;
begin
  if not (p_stroke ? 'textMarkup') then
    return private.annotation_stroke_point_count_base_20261024(p_stroke);
  end if;
  if p_stroke ? 'text' or p_stroke ? 'shape' then return -1; end if;
  m := p_stroke -> 'textMarkup';
  if jsonb_typeof(m) <> 'object' or not (m ?& array['kind','quads','text'])
     or exists(select 1 from jsonb_object_keys(m) key where key not in ('kind','quads','text','url','pageNumber','pageTarget','applied','overlapMode'))
     or jsonb_typeof(m->'kind') <> 'string' or m->>'kind' not in ('highlight','underline','strikeout','squiggly','redact','link')
     or jsonb_typeof(m->'text') <> 'string' or length(m->>'text') > 16000
     or jsonb_typeof(m->'quads') <> 'array' or jsonb_array_length(m->'quads') not between 1 and 32 then return -1; end if;
  if m ? 'overlapMode' and (jsonb_typeof(m->'overlapMode') <> 'string' or m->>'overlapMode' not in ('layered','uniform')) then return -1; end if;
  if m ? 'applied' and (m->>'kind' <> 'redact' or jsonb_typeof(m->'applied') <> 'boolean') then return -1; end if;
  if m ? 'pageTarget' then
    target := m->'pageTarget';
    if jsonb_typeof(target) <> 'object' or not (target ?& array['floorId','assetId','pageIndex'])
       or (select count(*) from jsonb_object_keys(target)) <> 3 then return -1; end if;
    foreach k in array array['floorId','assetId'] loop
      if jsonb_typeof(target->k) <> 'string' or target->>k !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return -1; end if;
    end loop;
    if jsonb_typeof(target->'pageIndex') <> 'number' or (target->>'pageIndex')::numeric <> trunc((target->>'pageIndex')::numeric)
       or (target->>'pageIndex')::numeric not between 0 and 2147483647 then return -1; end if;
  end if;
  if m->>'kind' = 'link' then
    if m ? 'pageTarget' then
      if m ? 'url' or m ? 'pageNumber' then return -1; end if;
    elsif m ? 'url' then
      if m ? 'pageNumber' or jsonb_typeof(m->'url') <> 'string' or length(m->>'url') not between 1 and 2048
         or m->>'url' !~ '^(https?://[^/@[:space:]]+([/?#][^[:space:]]*)?|mailto:[^[:space:]]+)$' then return -1; end if;
    elsif m ? 'pageNumber' then
      if jsonb_typeof(m->'pageNumber') <> 'number' or (m->>'pageNumber')::numeric <> trunc((m->>'pageNumber')::numeric)
         or (m->>'pageNumber')::numeric not between 1 and 10000 then return -1; end if;
    else return -1; end if;
  elsif m ? 'url' or m ? 'pageNumber' or m ? 'pageTarget' then return -1;
  end if;
  for q in select value from jsonb_array_elements(m->'quads') loop
    if jsonb_typeof(q) <> 'array' or jsonb_array_length(q) <> 4 then return -1; end if;
    for p in select value from jsonb_array_elements(q) loop
      if jsonb_typeof(p) <> 'object' or not (p ?& array['xPct','yPct'])
         or (select count(*) from jsonb_object_keys(p)) <> 2 then return -1; end if;
      foreach k in array array['xPct','yPct'] loop
        if jsonb_typeof(p->k) <> 'number' or (p->>k)::numeric not between 0 and 1 then return -1; end if;
      end loop;
    end loop;
    if (q#>>'{0,xPct}')::numeric >= (q#>>'{1,xPct}')::numeric
       or (q#>>'{0,yPct}')::numeric >= (q#>>'{2,yPct}')::numeric
       or q#>'{0,xPct}' <> q#>'{2,xPct}' or q#>'{1,xPct}' <> q#>'{3,xPct}'
       or q#>'{0,yPct}' <> q#>'{1,yPct}' or q#>'{2,yPct}' <> q#>'{3,yPct}' then return -1; end if;
  end loop;
  return private.annotation_stroke_point_count_base_20261024(p_stroke-'textMarkup');
exception when others then return -1;
end;
$$;
revoke all on function private.annotation_stroke_point_count_base_20261024(jsonb), private.annotation_stroke_point_count(jsonb) from public, anon, authenticated, service_role;
grant execute on function private.annotation_stroke_point_count_base_20261024(jsonb), private.annotation_stroke_point_count(jsonb) to postgres;
commit;
