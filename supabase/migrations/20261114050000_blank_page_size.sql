-- Blank pages can take a picked paper size (Survey's Insert blank page
-- picker: Letter, Tabloid, ARCH D...). The size lives on the page's
-- page_order entry as widthPt/heightPt in PDF points. Only the entry check
-- of save_walkthrough_page_order changes; copy_walkthrough_pages calls it.
begin;

create or replace function public.save_walkthrough_page_order(
  p_walkthrough_id uuid,
  p_expected_revision integer,
  p_order jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_walkthrough public.walkthroughs%rowtype;
  v_entry jsonb;
  v_floor_id uuid;
  v_asset_id uuid;
  v_page_index integer;
  v_seen text[] := '{}';
  v_key text;
begin
  if auth.uid() is null or not private.current_user_can_write_walkthrough(p_walkthrough_id) then
    raise exception using errcode = '42501', message = 'Page order is not writable.';
  end if;
  if p_expected_revision is null or p_expected_revision < 0
     or p_order is null or jsonb_typeof(p_order) <> 'array'
     or jsonb_array_length(p_order) > 2000 or pg_column_size(p_order) > 524288 then
    raise exception using errcode = '22023', message = 'Invalid page order.';
  end if;

  if jsonb_array_length(p_order) > 0 and not exists (select 1 from jsonb_array_elements(p_order) e where coalesce(e -> 'hidden', 'false'::jsonb) <> 'true'::jsonb) then
    raise exception using errcode = '22023', message = 'Keep at least one visible page.';
  end if;

  select * into v_walkthrough from public.walkthroughs
  where id = p_walkthrough_id and deleted_at is null
  for update;
  if not found then
    raise exception using errcode = '42501', message = 'Page order is not writable.';
  end if;

  for v_entry in select value from jsonb_array_elements(p_order) loop
    if jsonb_typeof(v_entry) <> 'object'
       or (select count(*) from jsonb_object_keys(v_entry)) not between 3 and 11
       or exists (select 1 from jsonb_object_keys(v_entry) key where key not in ('floorId', 'assetId', 'pageIndex', 'hidden', 'sourcePageIndex', 'blank', 'rotation', 'mirrorH', 'mirrorV', 'widthPt', 'heightPt'))
       or exists(select 1 from jsonb_object_keys(v_entry) key where key in ('hidden','blank','mirrorH','mirrorV') and v_entry -> key <> 'true'::jsonb)
       or (v_entry ? 'rotation' and v_entry -> 'rotation' not in ('90'::jsonb,'180'::jsonb,'270'::jsonb))
       or jsonb_typeof(v_entry -> 'floorId') is distinct from 'string'
       or jsonb_typeof(v_entry -> 'assetId') is distinct from 'string'
       or jsonb_typeof(v_entry -> 'pageIndex') is distinct from 'number'
       or (v_entry ->> 'floorId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or (v_entry ->> 'assetId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or (v_entry ->> 'pageIndex') !~ '^(0|[1-9][0-9]{0,9})$'
       or (v_entry ->> 'pageIndex')::numeric > 2147483647 then
      raise exception using errcode = '22023', message = 'Invalid page identity.';
    end if;
    v_floor_id := (v_entry ->> 'floorId')::uuid;
    v_asset_id := (v_entry ->> 'assetId')::uuid;
    v_page_index := (v_entry ->> 'pageIndex')::integer;
    if (v_page_index > 1000000) <> (v_entry ? 'sourcePageIndex')
       or (v_entry ? 'blank' and not v_entry ? 'sourcePageIndex')
       -- A blank page's picked size (Insert blank page size picker): both
       -- sides or neither, blank pages only, 72-14400 pt (1 in to 200 in).
       or ((v_entry ? 'widthPt') <> (v_entry ? 'heightPt'))
       or (v_entry ? 'widthPt' and (
            not v_entry ? 'blank'
            or coalesce(case when jsonb_typeof(v_entry -> 'widthPt') = 'number' then (v_entry ->> 'widthPt')::numeric end, 0) not between 72 and 14400
            or coalesce(case when jsonb_typeof(v_entry -> 'heightPt') = 'number' then (v_entry ->> 'heightPt')::numeric end, 0) not between 72 and 14400))
       or (v_entry ? 'sourcePageIndex' and (jsonb_typeof(v_entry -> 'sourcePageIndex') is distinct from 'number' or (v_entry ->> 'sourcePageIndex') !~ '^(0|[1-9][0-9]{0,6})$' or (v_entry ->> 'sourcePageIndex')::numeric > 1000000)) then
      raise exception using errcode='22023', message='Invalid virtual page source.';
    end if;
    v_key := v_floor_id::text || ':' || v_page_index::text;
    if v_key = any(v_seen) then
      raise exception using errcode = '22023', message = 'Duplicate page identity.';
    end if;
    v_seen := array_append(v_seen, v_key);
    if not exists (
      select 1 from public.floors f
      join public.floor_assets a on a.id = f.active_asset_id and a.floor_id = f.id
      where f.id = v_floor_id and f.walkthrough_id = p_walkthrough_id
        and f.deleted_at is null and a.id = v_asset_id and a.deleted_at is null
    ) then
      raise exception using errcode = '22023', message = 'The page source has changed. Reload before reordering.';
    end if;
  end loop;

  if v_walkthrough.page_order = p_order then
    return jsonb_build_object('status', 'saved', 'revision', v_walkthrough.page_order_revision, 'order', v_walkthrough.page_order);
  end if;
  if v_walkthrough.page_order_revision <> p_expected_revision then
    return jsonb_build_object('status', 'conflict', 'revision', v_walkthrough.page_order_revision, 'order', v_walkthrough.page_order);
  end if;
  update public.walkthroughs
  set page_order = p_order, page_order_revision = page_order_revision + 1
  where id = p_walkthrough_id
  returning * into v_walkthrough;
  if not found then
    raise exception using errcode = '42501', message = 'Page order is not writable.';
  end if;
  return jsonb_build_object('status', 'saved', 'revision', v_walkthrough.page_order_revision, 'order', v_walkthrough.page_order);
end;
$$;

commit;
