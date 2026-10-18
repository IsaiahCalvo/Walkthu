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
       or (select count(*) from jsonb_object_keys(v_entry)) not between 3 and 9
       or exists (select 1 from jsonb_object_keys(v_entry) key where key not in ('floorId', 'assetId', 'pageIndex', 'hidden', 'sourcePageIndex', 'blank', 'rotation', 'mirrorH', 'mirrorV'))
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

-- Copies are new page identities. Undo hides their wrappers; their original
-- rows and files remain available for redo without renumbering other pages.
create or replace function public.copy_walkthrough_pages(
  p_walkthrough_id uuid, p_expected_revision integer, p_order jsonb, p_copies jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_previous jsonb; v_result jsonb; v_copy jsonb; v_ref jsonb;
  v_floor uuid; v_source integer; v_target integer; v_id uuid; v_node_id uuid;
  v_node public.nodes%rowtype; v_note public.notes%rowtype;
  v_media public.media_assets%rowtype; v_range public.audio_ranges%rowtype;
  v_annotation public.annotations%rowtype; v_edit public.imported_pdf_annotation_edits%rowtype;
  v_link public.note_links%rowtype;
  v_map jsonb; v_media_map jsonb; v_note_map jsonb; v_blobs jsonb;
  v_pair record; v_item jsonb; v_text text; v_path text; v_prefix text;
  v_count integer:=0; v_now timestamptz:=statement_timestamp();
begin
  if auth.uid() is null or not private.current_user_can_write_walkthrough(p_walkthrough_id) then
    raise exception using errcode='42501',message='Pages are not writable.';
  end if;
  if p_copies is null or jsonb_typeof(p_copies) is distinct from 'array'
     or jsonb_array_length(p_copies) not between 1 and 50 or pg_column_size(p_copies)>2097152 then
    raise exception using errcode='22023',message='Invalid page copies.';
  end if;
  select page_order into v_previous from public.walkthroughs where id=p_walkthrough_id and deleted_at is null for update;
  v_result:=public.save_walkthrough_page_order(p_walkthrough_id,p_expected_revision,p_order);
  if v_result->>'status'<>'saved' or v_previous=p_order then return v_result; end if;
  for v_copy in select value from jsonb_array_elements(p_copies) loop
    v_floor:=(v_copy->>'floorId')::uuid; v_source:=(v_copy->>'sourcePageIndex')::integer; v_target:=(v_copy->>'pageIndex')::integer;
    select value into v_ref from jsonb_array_elements(p_order) where value->>'floorId'=v_floor::text and (value->>'pageIndex')::integer=v_target;
    if v_ref is null or v_source is null or v_source<0 or v_target is null or v_target<=1000000
       or coalesce(v_ref->'hidden','false'::jsonb)='true'::jsonb
       or exists(select 1 from jsonb_array_elements(v_previous) e where e->>'floorId'=v_floor::text and (e->>'pageIndex')::integer=v_target)
       or (v_source>1000000 and not exists(select 1 from jsonb_array_elements(v_previous) e where e->>'floorId'=v_floor::text and (e->>'pageIndex')::integer=v_source and e->>'assetId'=v_ref->>'assetId'))
       or exists(select 1 from public.nodes n where n.walkthrough_id=p_walkthrough_id and n.floor_id=v_floor and n.page_index=v_target)
       or exists(select 1 from public.annotations a where a.walkthrough_id=p_walkthrough_id and a.floor_id=v_floor and a.page_index=v_target) then
      raise exception using errcode='22023',message='Invalid page copy source or destination.';
    end if;
    v_map:=v_copy->'nodeMap'; v_media_map:=v_copy->'mediaMap'; v_blobs:=v_copy->'blobMap'; v_note_map:='{}'::jsonb;
    if jsonb_typeof(v_map) is distinct from 'object' or jsonb_typeof(v_media_map) is distinct from 'object' or jsonb_typeof(v_blobs) is distinct from 'object' then
      raise exception using errcode='22023',message='Invalid page copy mappings.';
    end if;
    if (select count(*) from jsonb_object_keys(v_map))<>(select count(*) from public.nodes n where n.walkthrough_id=p_walkthrough_id and n.floor_id=v_floor and n.page_index=v_source and n.deleted_at is null) then
      raise exception using errcode='40001',message='Page content changed. Reload before copying.';
    end if;
    for v_node in select * from public.nodes n where n.walkthrough_id=p_walkthrough_id and n.floor_id=v_floor and n.page_index=v_source and n.deleted_at is null for share loop
      v_id:=(v_map->>v_node.id::text)::uuid;
      if v_id is null then raise exception using errcode='40001',message='Page content changed. Reload before copying.'; end if;
      insert into public.nodes select (jsonb_populate_record(null::public.nodes,to_jsonb(v_node)||jsonb_build_object('id',v_id,'owner_id',auth.uid(),'client_id',gen_random_uuid(),'version',1,'page_index',v_target,'created_at',v_now,'updated_at',v_now,'created_during_recording_id',null))).*;
      v_count:=v_count+1;
    end loop;
    v_prefix:=auth.uid()::text||'/walkthroughs/'||p_walkthrough_id::text||'/nodes/';
    -- Paths come from the server's completed storage copies, with a new object
    -- per attachment. Deleting either node can therefore never remove the
    -- other node's file.
    for v_media in select * from public.media_assets m where m.walkthrough_id=p_walkthrough_id and v_map ? m.node_id::text and m.deleted_at is null for share loop
      v_item:=v_media_map->v_media.id::text; v_id:=(v_item->>'id')::uuid; v_path:=v_item->>'path'; v_node_id:=(v_map->>v_media.node_id::text)::uuid;
      if v_id is null or v_path is null or v_item->>'sourcePath' is distinct from v_media.storage_path
         or v_blobs->>v_media.storage_path is distinct from v_path
         or not starts_with(v_path,v_prefix||v_node_id::text||'/media/'||v_id::text||'.')
         or length(v_path)>2048 then raise exception using errcode='40001',message='Page attachment changed. Reload before copying.'; end if;
      insert into public.media_assets select (jsonb_populate_record(null::public.media_assets,to_jsonb(v_media)||jsonb_build_object('id',v_id,'owner_id',auth.uid(),'client_id',gen_random_uuid(),'version',1,'node_id',v_node_id,'storage_path',v_path,'local_path',null,'created_at',v_now,'updated_at',v_now,'created_during_recording_id',null))).*;
      v_count:=v_count+1;
    end loop;
    for v_note in select * from public.notes n where n.walkthrough_id=p_walkthrough_id and v_map ? n.node_id::text and n.deleted_at is null for share loop
      v_id:=gen_random_uuid(); v_node_id:=(v_map->>v_note.node_id::text)::uuid; v_text:=v_note.text;
      for v_pair in select * from jsonb_each_text(v_blobs) loop v_text:=replace(v_text,v_pair.key,v_pair.value); end loop;
      for v_pair in select * from jsonb_each_text(v_map) loop v_text:=replace(v_text,v_pair.key,v_pair.value); end loop;
      v_path:=case when v_note.drawing_path is null then null else v_blobs->>v_note.drawing_path end;
      if v_note.drawing_path is not null and (v_path is null or not starts_with(v_path,v_prefix||v_node_id::text||'/media/')) then raise exception using errcode='40001',message='Page drawing changed. Reload before copying.'; end if;
      insert into public.notes select (jsonb_populate_record(null::public.notes,to_jsonb(v_note)||jsonb_build_object('id',v_id,'owner_id',auth.uid(),'client_id',gen_random_uuid(),'version',1,'node_id',v_node_id,'text',v_text,'drawing_path',v_path,'created_at',v_now,'updated_at',v_now))).*;
      v_note_map:=v_note_map||jsonb_build_object(v_note.id::text,v_id); v_count:=v_count+1;
    end loop;
    for v_link in select * from public.note_links l where l.walkthrough_id=p_walkthrough_id and v_note_map ? l.note_id::text and v_map ? l.node_id::text and l.deleted_at is null loop
      insert into public.note_links select (jsonb_populate_record(null::public.note_links,to_jsonb(v_link)||jsonb_build_object('id',gen_random_uuid(),'owner_id',auth.uid(),'note_id',v_note_map->>v_link.note_id::text,'node_id',v_map->>v_link.node_id::text,'created_at',v_now,'updated_at',v_now))).*;
      v_count:=v_count+1;
    end loop;
    for v_range in select * from public.audio_ranges r where r.walkthrough_id=p_walkthrough_id and (v_map ? r.node_id::text or v_media_map ? r.media_asset_id::text) and r.deleted_at is null loop
      insert into public.audio_ranges select (jsonb_populate_record(null::public.audio_ranges,to_jsonb(v_range)||jsonb_build_object('id',gen_random_uuid(),'owner_id',auth.uid(),'node_id',coalesce(v_map->>v_range.node_id::text,v_range.node_id::text),'media_asset_id',coalesce(v_media_map->v_range.media_asset_id::text->>'id',v_range.media_asset_id::text),'client_id',gen_random_uuid(),'version',1,'created_at',v_now,'updated_at',v_now))).*;
      v_count:=v_count+1;
    end loop;
    for v_annotation in select * from public.annotations a where a.walkthrough_id=p_walkthrough_id and a.floor_id=v_floor and a.page_index=v_source and a.deleted_at is null for share loop
      insert into public.annotations select (jsonb_populate_record(null::public.annotations,to_jsonb(v_annotation)||jsonb_build_object('id',gen_random_uuid(),'owner_id',auth.uid(),'client_id',gen_random_uuid(),'version',1,'page_index',v_target,'created_at',v_now,'updated_at',v_now))).*;
      v_count:=v_count+1;
    end loop;
    for v_edit in select * from public.imported_pdf_annotation_edits e where e.walkthrough_id=p_walkthrough_id and e.floor_id=v_floor and e.asset_id=(v_ref->>'assetId')::uuid and e.page_index=v_source loop
      insert into public.imported_pdf_annotation_edits select (jsonb_populate_record(null::public.imported_pdf_annotation_edits,to_jsonb(v_edit)||jsonb_build_object('id',gen_random_uuid(),'created_by',auth.uid(),'revision',1,'last_mutation_id',gen_random_uuid(),'page_index',v_target,'created_at',v_now,'updated_at',v_now))).*;
      v_count:=v_count+1;
    end loop;
    if v_count>5000 then raise exception using errcode='22023',message='Copy fewer pages at once.'; end if;
  end loop;
  return v_result;
end;
$$;
revoke all on function public.copy_walkthrough_pages(uuid,integer,jsonb,jsonb) from public,anon;
grant execute on function public.copy_walkthrough_pages(uuid,integer,jsonb,jsonb) to authenticated,service_role;

alter table public.imported_pdf_annotation_edits drop constraint imported_pdf_annotation_edits_page_index_check;
alter table public.imported_pdf_annotation_edits add constraint imported_pdf_annotation_edits_page_index_check check(page_index between 0 and 9999 or page_index>=1000001);
-- Retain the existing edit RPC, its grants, receipt replay and geometry checks.
-- A virtual index is accepted only while that exact page belongs to this asset.
do $$
declare v_definition text;
begin
  select pg_get_functiondef(p.oid) into strict v_definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='commit_imported_pdf_annotation_edits_internal';
  if position('p_page_index not between 0 and 9999' in v_definition)=0 then raise exception 'Imported edit page guard has changed.'; end if;
  v_definition:=replace(v_definition,'p_page_index not between 0 and 9999', $guard$(p_page_index not between 0 and 9999 and (p_page_index<1000001 or not exists(select 1 from public.walkthroughs w cross join lateral jsonb_array_elements(w.page_order) e where w.id=p_walkthrough_id and e->>'floorId'=p_floor_id::text and e->>'assetId'=p_asset_id::text and (e->>'pageIndex')::integer=p_page_index)))$guard$);
  execute v_definition;
end $$;
notify pgrst, 'reload schema';
commit;
