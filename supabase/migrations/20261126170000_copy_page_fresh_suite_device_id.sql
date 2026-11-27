begin;

-- Duplicating a page creates new devices on the new page, not duplicates of
-- the source page's shared suite_device_id. Without resetting suite_device_id
-- on INSERT, to_jsonb(v_node) copies the original node's suite_device_id,
-- causing both nodes to collide in Plot .kvjob imports (Plot #578).
create or replace function private.copy_walkthrough_pages_internal(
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
      -- Give each copied device its own fresh suite_device_id (its new UUID)
      -- instead of reusing the source node's suite_device_id.
      insert into public.nodes select (jsonb_populate_record(null::public.nodes,to_jsonb(v_node)||jsonb_build_object('id',v_id,'owner_id',auth.uid(),'client_id',gen_random_uuid(),'version',1,'page_index',v_target,'created_at',v_now,'updated_at',v_now,'created_during_recording_id',null,'suite_device_id',case when v_node.suite_device_id is not null or v_node.node_type_id is not null then v_id else null end))).*;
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

revoke all on function private.copy_walkthrough_pages_internal(uuid, integer, jsonb, jsonb)
  from public, anon, service_role;
grant execute on function private.copy_walkthrough_pages_internal(uuid, integer, jsonb, jsonb)
  to authenticated;

commit;
