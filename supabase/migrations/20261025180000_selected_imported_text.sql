begin;
set local lock_timeout = '5s';
set local statement_timeout = '2min';
set local search_path = pg_catalog;

-- Optional uniform FreeText overrides. Existing rows and access rules stay valid.
create function private.valid_imported_text_style(value jsonb)
returns boolean language sql immutable set search_path = '' as $$
 select coalesce(case when jsonb_typeof(value) <> 'object' then false else
 not exists(select 1 from jsonb_object_keys(value) k where k not in ('value','fontSizePx','color','fontFamily','bold','italic','underline','strike','textAlign','verticalAlign'))
 and (not value ? 'value' or (jsonb_typeof(value->'value')='string' and length(value->>'value')<=8192))
 and (not value ? 'fontSizePx' or case when jsonb_typeof(value->'fontSizePx')='number' then (value->>'fontSizePx')::numeric between 6 and 200 else false end)
 and (not value ? 'fontFamily' or (jsonb_typeof(value->'fontFamily')='string' and value->>'fontFamily' ~ '^[a-zA-Z0-9 -]{1,64}$'))
 and (not value ? 'color' or (jsonb_typeof(value->'color')='string' and value->>'color' ~* '^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$'))
 and not exists(select 1 from jsonb_each(value) pair where pair.key in ('bold','italic','underline','strike') and jsonb_typeof(pair.value)<>'boolean')
 and (not value ? 'textAlign' or value->>'textAlign' in ('left','center','right','justify'))
 and (not value ? 'verticalAlign' or value->>'verticalAlign' in ('top','middle','bottom')) end,false)
$$;
revoke all on function private.valid_imported_text_style(jsonb) from public,anon,authenticated,service_role;

create or replace function private.valid_imported_annotation_style(value jsonb)
returns boolean language sql immutable set search_path = '' as $$
 select coalesce(jsonb_typeof(value) = 'object'
 and not exists(select 1 from jsonb_object_keys(value) k where k not in ('cloudIntensity','text','borderOpacity','color','fillColor','fillOpacity','widthPx','opacity','lineStyle','locked','order'))
 and (not value ? 'text' or private.valid_imported_text_style(value->'text'))
 and (not value ? 'cloudIntensity' or case when jsonb_typeof(value->'cloudIntensity')='number' then (value->>'cloudIntensity')::numeric between 1 and 20 else false end)
 and (not value ? 'borderOpacity' or case when jsonb_typeof(value->'borderOpacity')='number' then (value->>'borderOpacity')::numeric between 0 and 1 else false end)
 and (not value ? 'color' or (jsonb_typeof(value->'color')='string' and value->>'color' ~* '^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$'))
 and (not value ? 'fillColor' or value->>'fillColor'='none' or (jsonb_typeof(value->'fillColor')='string' and value->>'fillColor' ~* '^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$'))
 and (not value ? 'fillOpacity' or case when jsonb_typeof(value->'fillOpacity')='number' then (value->>'fillOpacity')::numeric between 0 and 1 else false end)
 and (not value ? 'widthPx' or case when jsonb_typeof(value->'widthPx')='number' then (value->>'widthPx')::numeric > 0 and (value->>'widthPx')::numeric <= 200 else false end)
 and (not value ? 'opacity' or case when jsonb_typeof(value->'opacity')='number' then (value->>'opacity')::numeric between 0 and 1 else false end)
 and (not value ? 'lineStyle' or value->>'lineStyle' in ('solid','dashed','dotted','cloud'))
 and (not value ? 'locked' or jsonb_typeof(value->'locked')='boolean')
 and (not value ? 'order' or case when jsonb_typeof(value->'order')='number' then abs((value->>'order')::numeric)<=1000000000000 else false end)
,false)
$$;
revoke all on function private.valid_imported_annotation_style(jsonb) from public,anon,authenticated,service_role;

commit;
