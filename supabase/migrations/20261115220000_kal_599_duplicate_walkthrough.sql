-- KAL-599: Duplicate a walkthrough.
--
-- Additive only: one definer function and a thin invoker wrapper. Applies to
-- Survey's Supabase project, where Walkthru lives in schema walkthru with its
-- helpers in walkthru_private. Not for the old Walkthru project.
--
-- The server first makes the new walkthrough as an empty shell (Storage only
-- accepts objects under a walkthrough that exists), copies every file into
-- the shell's folder, then calls this once. The fill is one transaction, so a
-- failure leaves the shell empty; the server then removes its copied files
-- and the shell.
--
-- Copied: pages (each floor's current drawing and its first-page preview),
-- page order, nodes (keeping suite_device_id, so one real device never splits
-- in two), node media, notes, note links, annotations, imported PDF markup
-- edits, page locations, and Categories that belong only to this walkthrough.
-- Not copied: recordings, transcripts, audio ranges, shares and history.
--
-- p_plan, built by the server from rows the caller can read:
--   walkthroughId  the empty shell's id
--   name           new name
--   floors         { oldFloorId: newFloorId }
--   assets         { oldAssetId: { id, path } }  drawings and previews
--   nodes          { oldNodeId: newNodeId }
--   media          { oldMediaId: { id, path } }
--   nodeTypes      { oldNodeTypeId: newNodeTypeId }  walkthrough-only Categories
--   blobs          { oldPath: newPath }  every copied file
-- Each map must cover exactly the live rows this function copies; anything
-- else means the walkthrough changed mid-copy (40001) and nothing is written.
begin;

create or replace function walkthru_private.duplicate_walkthrough_internal(
  p_source_walkthrough_id uuid,
  p_plan jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_now timestamptz := statement_timestamp();
  v_source walkthru.walkthroughs%rowtype;
  v_new_id uuid;
  v_name text;
  v_prefix text;
  v_floors jsonb;
  v_assets jsonb;
  v_nodes jsonb;
  v_media jsonb;
  v_types jsonb;
  v_blobs jsonb;
  v_note_map jsonb := '{}'::jsonb;
  v_order jsonb;
  v_floor walkthru.floors%rowtype;
  v_asset walkthru.floor_assets%rowtype;
  v_node walkthru.nodes%rowtype;
  v_type walkthru.node_types%rowtype;
  v_item walkthru.media_assets%rowtype;
  v_note walkthru.notes%rowtype;
  v_link walkthru.note_links%rowtype;
  v_annotation walkthru.annotations%rowtype;
  v_edit walkthru.imported_pdf_annotation_edits%rowtype;
  v_place walkthru.page_locations%rowtype;
  v_attestation walkthru_private.pdf_first_page_preview_attestations%rowtype;
  v_pair record;
  v_text text;
  v_path text;
  v_id uuid;
  v_object storage.objects%rowtype;
  v_old_object storage.objects%rowtype;
begin
  if v_actor is null
     or not walkthru_private.current_user_can_read_walkthrough(p_source_walkthrough_id) then
    raise exception using errcode = '42501', message = 'Walkthrough not found.';
  end if;
  if p_plan is null or jsonb_typeof(p_plan) is distinct from 'object'
     or pg_column_size(p_plan) > 4194304 then
    raise exception using errcode = '22023', message = 'Invalid duplicate plan.';
  end if;

  v_floors := p_plan -> 'floors';
  v_assets := p_plan -> 'assets';
  v_nodes := p_plan -> 'nodes';
  v_media := p_plan -> 'media';
  v_types := p_plan -> 'nodeTypes';
  v_blobs := p_plan -> 'blobs';
  if jsonb_typeof(v_floors) is distinct from 'object'
     or jsonb_typeof(v_assets) is distinct from 'object'
     or jsonb_typeof(v_nodes) is distinct from 'object'
     or jsonb_typeof(v_media) is distinct from 'object'
     or jsonb_typeof(v_types) is distinct from 'object'
     or jsonb_typeof(v_blobs) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Invalid duplicate plan.';
  end if;

  begin
    v_new_id := (p_plan ->> 'walkthroughId')::uuid;
  exception when others then
    v_new_id := null;
  end;
  v_name := btrim(coalesce(p_plan ->> 'name', ''));
  if v_new_id is null or v_new_id = p_source_walkthrough_id
     or v_name = '' or char_length(v_name) > 200 or v_name ~ '[\x00-\x1f]' then
    raise exception using errcode = '22023', message = 'Invalid duplicate plan.';
  end if;
  v_prefix := v_actor::text || '/walkthroughs/' || v_new_id::text || '/';

  select * into v_source
  from walkthru.walkthroughs w
  where w.id = p_source_walkthrough_id and w.deleted_at is null
  for share;
  if not found then
    raise exception using errcode = '42501', message = 'Walkthrough not found.';
  end if;
  if exists (
    select 1 from walkthru_private.walkthrough_upload_scaffolds s
    where s.walkthrough_id = p_source_walkthrough_id and s.status = 'pending'
  ) or exists (
    select 1 from walkthru_private.existing_floor_upload_scaffolds s
    where s.walkthrough_id = p_source_walkthrough_id and s.status = 'pending'
  ) then
    raise exception using errcode = '40001', message = 'A drawing is still uploading.';
  end if;

  -- The server made the new walkthrough as an empty shell first, through the
  -- caller's own access (so Storage can file the copied objects under it).
  -- Only that fresh, empty shell can be filled.
  perform 1 from walkthru.walkthroughs w
  where w.id = v_new_id and w.owner_id = v_actor and w.deleted_at is null
    and w.page_order = '[]'::jsonb and w.created_at > now() - interval '15 minutes'
  for update;
  if not found
     or exists (select 1 from walkthru.floors f where f.walkthrough_id = v_new_id)
     or exists (select 1 from walkthru.nodes n where n.walkthrough_id = v_new_id)
     or exists (select 1 from walkthru.notes n where n.walkthrough_id = v_new_id)
     or exists (select 1 from walkthru.annotations a where a.walkthrough_id = v_new_id)
     or exists (select 1 from walkthru.node_types t where t.walkthrough_id = v_new_id) then
    raise exception using errcode = '22023', message = 'Invalid duplicate plan.';
  end if;

  -- Every map must match the live rows exactly.
  if (select count(*) from jsonb_object_keys(v_floors)) <> (
       select count(*) from walkthru.floors f
       where f.walkthrough_id = p_source_walkthrough_id and f.deleted_at is null)
     or (select count(*) from jsonb_object_keys(v_assets)) <> (
       select count(*) from walkthru.floor_assets a
       join walkthru.floors f on f.id = a.floor_id
       where f.walkthrough_id = p_source_walkthrough_id and f.deleted_at is null
         and a.deleted_at is null
         and (a.id = f.active_asset_id
              or (a.source_asset_id = f.active_asset_id
                  and a.kind = 'raster' and a.format = 'jpeg'
                  and a.original_filename = 'first-page.jpg')))
     or (select count(*) from jsonb_object_keys(v_nodes)) <> (
       select count(*) from walkthru.nodes n
       join walkthru.floors f on f.id = n.floor_id
       where n.walkthrough_id = p_source_walkthrough_id and f.deleted_at is null
         and n.deleted_at is null)
     or (select count(*) from jsonb_object_keys(v_media)) <> (
       select count(*) from walkthru.media_assets m
       where m.walkthrough_id = p_source_walkthrough_id and m.deleted_at is null
         and v_nodes ? m.node_id::text)
     or (select count(*) from jsonb_object_keys(v_types)) <> (
       select count(*) from walkthru.node_types t
       where t.walkthrough_id = p_source_walkthrough_id and t.deleted_at is null) then
    raise exception using errcode = '40001', message = 'The walkthrough changed while copying.';
  end if;

  -- Every copied file must be a new object in the new walkthrough's folder,
  -- the same size as the one it came from.
  for v_pair in select key, value from jsonb_each_text(v_blobs) loop
    if not starts_with(v_pair.value, v_prefix) or length(v_pair.value) > 1024
       or v_pair.value like '%..%' then
      raise exception using errcode = '22023', message = 'Invalid duplicate plan.';
    end if;
    select * into v_old_object from storage.objects o
    where o.bucket_id = 'walkthrough-assets' and o.name = v_pair.key;
    select * into v_object from storage.objects o
    where o.bucket_id = 'walkthrough-assets' and o.name = v_pair.value
    for share;
    if v_old_object.id is null or v_object.id is null
       or (v_object.metadata ->> 'size') is distinct from (v_old_object.metadata ->> 'size') then
      raise exception using errcode = '40001', message = 'A copied file is missing.';
    end if;
    v_old_object := null;
    v_object := null;
  end loop;

  update walkthru.walkthroughs
  set name = v_name, address = v_source.address, status = v_source.status
  where id = v_new_id;

  for v_type in
    select * from walkthru.node_types t
    where t.walkthrough_id = p_source_walkthrough_id and t.deleted_at is null
  loop
    v_id := (v_types ->> v_type.id::text)::uuid;
    v_path := case when v_type.icon_storage_path is null then null
                   else v_blobs ->> v_type.icon_storage_path end;
    if v_id is null or (v_type.icon_storage_path is not null and v_path is null) then
      raise exception using errcode = '40001', message = 'The walkthrough changed while copying.';
    end if;
    insert into walkthru.node_types
    select (jsonb_populate_record(null::walkthru.node_types, to_jsonb(v_type) || jsonb_build_object(
      'id', v_id, 'owner_id', v_actor, 'walkthrough_id', v_new_id,
      'client_id', gen_random_uuid(), 'version', 1, 'icon_storage_path', v_path,
      'created_at', v_now, 'updated_at', v_now))).*;
  end loop;

  for v_floor in
    select * from walkthru.floors f
    where f.walkthrough_id = p_source_walkthrough_id and f.deleted_at is null
  loop
    v_id := (v_floors ->> v_floor.id::text)::uuid;
    if v_id is null then
      raise exception using errcode = '40001', message = 'The walkthrough changed while copying.';
    end if;
    insert into walkthru.floors
    select (jsonb_populate_record(null::walkthru.floors, to_jsonb(v_floor) || jsonb_build_object(
      'id', v_id, 'owner_id', v_actor, 'walkthrough_id', v_new_id,
      'client_id', gen_random_uuid(), 'version', 1,
      'active_asset_id', v_assets -> v_floor.active_asset_id::text ->> 'id',
      'created_at', v_now, 'updated_at', v_now))).*;
  end loop;

  -- Drawings before their previews, so each preview finds its new PDF.
  for v_asset in
    select a.* from walkthru.floor_assets a
    join walkthru.floors f on f.id = a.floor_id
    where f.walkthrough_id = p_source_walkthrough_id and f.deleted_at is null
      and a.deleted_at is null
      and (a.id = f.active_asset_id
           or (a.source_asset_id = f.active_asset_id
               and a.kind = 'raster' and a.format = 'jpeg'
               and a.original_filename = 'first-page.jpg'))
    order by (a.source_asset_id is not null), a.id
  loop
    v_id := (v_assets -> v_asset.id::text ->> 'id')::uuid;
    v_path := v_assets -> v_asset.id::text ->> 'path';
    if v_id is null or v_path is null
       or v_blobs ->> v_asset.storage_path is distinct from v_path then
      raise exception using errcode = '40001', message = 'The walkthrough changed while copying.';
    end if;
    insert into walkthru.floor_assets
    select (jsonb_populate_record(null::walkthru.floor_assets, to_jsonb(v_asset) || jsonb_build_object(
      'id', v_id, 'owner_id', v_actor, 'walkthrough_id', v_new_id,
      'floor_id', v_floors ->> v_asset.floor_id::text,
      'client_id', gen_random_uuid(), 'version', 1, 'storage_path', v_path,
      'source_asset_id', case when v_asset.source_asset_id is null then null
                              else v_assets -> v_asset.source_asset_id::text ->> 'id' end,
      'created_at', v_now, 'updated_at', v_now))).*;

    -- The preview's bytes are the source's bytes (same size, checked above),
    -- so its attestation carries over, bound to the new object.
    if v_asset.source_asset_id is not null then
      select * into v_attestation
      from walkthru_private.pdf_first_page_preview_attestations x
      where x.preview_asset_id = v_asset.id;
      if found and walkthru_private.pdf_first_page_preview_is_attested(v_asset.id, v_asset.storage_path) then
        select * into v_object from storage.objects o
        where o.bucket_id = 'walkthrough-assets' and o.name = v_path;
        insert into walkthru_private.pdf_first_page_preview_attestations (
          preview_asset_id, source_asset_id, storage_path, storage_object_id,
          storage_updated_at, storage_metadata, width, height, byte_size, sha256,
          validated_at
        ) values (
          v_id, (v_assets -> v_asset.source_asset_id::text ->> 'id')::uuid, v_path,
          v_object.id, v_object.updated_at, v_object.metadata,
          v_attestation.width, v_attestation.height, v_attestation.byte_size,
          v_attestation.sha256, v_now
        );
      end if;
      v_attestation := null;
      v_object := null;
    end if;
  end loop;

  for v_node in
    select n.* from walkthru.nodes n
    join walkthru.floors f on f.id = n.floor_id
    where n.walkthrough_id = p_source_walkthrough_id and f.deleted_at is null
      and n.deleted_at is null
  loop
    v_id := (v_nodes ->> v_node.id::text)::uuid;
    if v_id is null then
      raise exception using errcode = '40001', message = 'The walkthrough changed while copying.';
    end if;
    -- suite_device_id is kept as it is, so the copy is the same real device.
    insert into walkthru.nodes
    select (jsonb_populate_record(null::walkthru.nodes, to_jsonb(v_node) || jsonb_build_object(
      'id', v_id, 'owner_id', v_actor, 'walkthrough_id', v_new_id,
      'floor_id', v_floors ->> v_node.floor_id::text,
      'node_type_id', coalesce(v_types ->> v_node.node_type_id::text, v_node.node_type_id::text),
      'client_id', gen_random_uuid(), 'version', 1,
      'created_during_recording_id', null,
      'created_at', v_now, 'updated_at', v_now))).*;
  end loop;

  for v_item in
    select * from walkthru.media_assets m
    where m.walkthrough_id = p_source_walkthrough_id and m.deleted_at is null
      and v_nodes ? m.node_id::text
  loop
    v_id := (v_media -> v_item.id::text ->> 'id')::uuid;
    v_path := v_media -> v_item.id::text ->> 'path';
    if v_id is null or v_path is null
       or v_blobs ->> v_item.storage_path is distinct from v_path then
      raise exception using errcode = '40001', message = 'The walkthrough changed while copying.';
    end if;
    insert into walkthru.media_assets
    select (jsonb_populate_record(null::walkthru.media_assets, to_jsonb(v_item) || jsonb_build_object(
      'id', v_id, 'owner_id', v_actor, 'walkthrough_id', v_new_id,
      'floor_id', case when v_item.floor_id is null then null
                       else v_floors ->> v_item.floor_id::text end,
      'node_id', v_nodes ->> v_item.node_id::text,
      'client_id', gen_random_uuid(), 'version', 1, 'storage_path', v_path,
      'local_path', null, 'created_during_recording_id', null,
      'created_at', v_now, 'updated_at', v_now))).*;
  end loop;

  -- Notes on copied nodes, plus walkthrough and page notes. Notes made inside
  -- a recording stay with the recording, which is not copied.
  for v_note in
    select * from walkthru.notes n
    where n.walkthrough_id = p_source_walkthrough_id and n.deleted_at is null
      and (v_nodes ? n.node_id::text
           or (n.node_id is null and n.created_during_recording_id is null
               and (n.floor_id is null or v_floors ? n.floor_id::text)))
  loop
    v_id := gen_random_uuid();
    v_text := v_note.text;
    if v_text is not null then
      for v_pair in select key, value from jsonb_each_text(v_blobs) loop
        v_text := replace(v_text, v_pair.key, v_pair.value);
      end loop;
      for v_pair in select key, value from jsonb_each_text(v_nodes) loop
        v_text := replace(v_text, v_pair.key, v_pair.value);
      end loop;
    end if;
    v_path := case when v_note.drawing_path is null then null
                   else v_blobs ->> v_note.drawing_path end;
    if v_note.drawing_path is not null and v_path is null then
      raise exception using errcode = '40001', message = 'The walkthrough changed while copying.';
    end if;
    insert into walkthru.notes
    select (jsonb_populate_record(null::walkthru.notes, to_jsonb(v_note) || jsonb_build_object(
      'id', v_id, 'owner_id', v_actor, 'walkthrough_id', v_new_id,
      'floor_id', case when v_note.floor_id is null then null
                       else v_floors ->> v_note.floor_id::text end,
      'node_id', case when v_note.node_id is null then null
                      else v_nodes ->> v_note.node_id::text end,
      'client_id', gen_random_uuid(), 'version', 1, 'text', v_text,
      'drawing_path', v_path, 'created_during_recording_id', null,
      'created_at', v_now, 'updated_at', v_now))).*;
    v_note_map := v_note_map || jsonb_build_object(v_note.id::text, v_id);
  end loop;

  for v_link in
    select * from walkthru.note_links l
    where l.walkthrough_id = p_source_walkthrough_id and l.deleted_at is null
      and v_note_map ? l.note_id::text and v_nodes ? l.node_id::text
  loop
    insert into walkthru.note_links
    select (jsonb_populate_record(null::walkthru.note_links, to_jsonb(v_link) || jsonb_build_object(
      'id', gen_random_uuid(), 'owner_id', v_actor, 'walkthrough_id', v_new_id,
      'note_id', v_note_map ->> v_link.note_id::text,
      'node_id', v_nodes ->> v_link.node_id::text,
      'created_at', v_now, 'updated_at', v_now))).*;
  end loop;

  for v_annotation in
    select a.* from walkthru.annotations a
    where a.walkthrough_id = p_source_walkthrough_id and a.deleted_at is null
      and v_floors ? a.floor_id::text
  loop
    insert into walkthru.annotations
    select (jsonb_populate_record(null::walkthru.annotations, to_jsonb(v_annotation) || jsonb_build_object(
      'id', gen_random_uuid(), 'owner_id', v_actor, 'walkthrough_id', v_new_id,
      'floor_id', v_floors ->> v_annotation.floor_id::text,
      'client_id', gen_random_uuid(), 'version', 1,
      'created_at', v_now, 'updated_at', v_now))).*;
  end loop;

  for v_edit in
    select e.* from walkthru.imported_pdf_annotation_edits e
    where e.walkthrough_id = p_source_walkthrough_id
      and v_assets ? e.asset_id::text
      and (e.source_asset_id is null or v_assets ? e.source_asset_id::text)
  loop
    insert into walkthru.imported_pdf_annotation_edits
    select (jsonb_populate_record(null::walkthru.imported_pdf_annotation_edits, to_jsonb(v_edit) || jsonb_build_object(
      'id', gen_random_uuid(), 'created_by', v_actor, 'walkthrough_id', v_new_id,
      'floor_id', v_floors ->> v_edit.floor_id::text,
      'asset_id', v_assets -> v_edit.asset_id::text ->> 'id',
      'source_asset_id', case when v_edit.source_asset_id is null then null
                              else v_assets -> v_edit.source_asset_id::text ->> 'id' end,
      'revision', 1, 'last_mutation_id', gen_random_uuid(),
      'created_at', v_now, 'updated_at', v_now))).*;
  end loop;

  for v_place in
    select * from walkthru.page_locations p
    where p.walkthrough_id = p_source_walkthrough_id and v_floors ? p.floor_id::text
  loop
    insert into walkthru.page_locations
    select (jsonb_populate_record(null::walkthru.page_locations, to_jsonb(v_place) || jsonb_build_object(
      'id', gen_random_uuid(), 'owner_id', v_actor, 'walkthrough_id', v_new_id,
      'floor_id', v_floors ->> v_place.floor_id::text, 'version', 1,
      'created_at', v_now, 'updated_at', v_now))).*;
  end loop;

  -- Page order, pointed at the new floors and drawings. Entries for pages
  -- that were not copied are dropped.
  if v_source.page_order is not null and jsonb_typeof(v_source.page_order) = 'array' then
    select coalesce(jsonb_agg(
      e.value || jsonb_build_object('floorId', v_floors ->> (e.value ->> 'floorId'))
        || case when e.value ? 'assetId' and e.value ->> 'assetId' is not null
                then jsonb_build_object('assetId', v_assets -> (e.value ->> 'assetId') ->> 'id')
                else '{}'::jsonb end
      order by e.ordinality), '[]'::jsonb)
    into v_order
    from jsonb_array_elements(v_source.page_order) with ordinality e
    where v_floors ? (e.value ->> 'floorId')
      and (e.value ->> 'assetId' is null or v_assets ? (e.value ->> 'assetId'));
    update walkthru.walkthroughs
    set page_order = v_order
    where id = v_new_id;
  end if;

  return v_new_id;
end;
$$;

revoke all on function walkthru_private.duplicate_walkthrough_internal(uuid, jsonb)
  from public, anon, service_role;
grant execute on function walkthru_private.duplicate_walkthrough_internal(uuid, jsonb)
  to authenticated;

create or replace function walkthru.duplicate_walkthrough(
  p_source_walkthrough_id uuid,
  p_plan jsonb
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select walkthru_private.duplicate_walkthrough_internal(p_source_walkthrough_id, p_plan);
$$;

revoke all on function walkthru.duplicate_walkthrough(uuid, jsonb)
  from public, anon, service_role;
grant execute on function walkthru.duplicate_walkthrough(uuid, jsonb)
  to authenticated;

notify pgrst, 'reload schema';
commit;
