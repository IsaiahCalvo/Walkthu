begin;
set local lock_timeout = '5s';
set local statement_timeout = '2min';
set local search_path = pg_catalog;

-- Web drawing commands opt in to this wrapper. Older clients remain compatible;
-- this is a record of observed commits, not a reconstruction of their history.
create table public.drawing_history_events (
 id uuid primary key default gen_random_uuid(),
 walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
 actor_id uuid references auth.users(id) on delete set null,
 actor_name text,
 command_key text not null,
 writer text not null check(writer in ('native','imported','selected','page','copy')),
 direction text not null check(direction in ('commit','undo','redo')),
 floor_id uuid, asset_id uuid, page_index integer,
 scopes jsonb not null,
 action_type text not null check(action_type in ('create','edit','delete','restore')),
 annotation_type text not null,
 item_count integer not null check(item_count>0),
 mark_ids jsonb not null,
 occurred_at timestamptz not null default clock_timestamp(),
 unique(walkthrough_id,command_key),
 check(jsonb_typeof(scopes)='array' and jsonb_array_length(scopes)<=4000),
 check(jsonb_typeof(mark_ids)='array' and jsonb_array_length(mark_ids)<=500)
);
create index drawing_history_scope_time on public.drawing_history_events(walkthrough_id,occurred_at desc,id desc);
alter table public.drawing_history_events enable row level security;
revoke all on public.drawing_history_events from public,anon,authenticated,service_role;
grant select on public.drawing_history_events to authenticated;
create policy drawing_history_read on public.drawing_history_events for select to authenticated
 using(private.current_user_can_read_walkthrough(walkthrough_id));

create function private.commit_drawing_history(p_writer text,p_input jsonb,p_direction text default 'commit')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 actor uuid := auth.uid(); wt uuid; mutation uuid; result jsonb;
 operations jsonb := '[]'; groups jsonb := '[]'; targets jsonb := '[]';
 before_native jsonb; before_imported jsonb; previous_order jsonb; previous_revision integer;
 op jsonb; g jsonb; e jsonb; prior jsonb; current_row jsonb; target jsonb; scope_rows jsonb;
 floor uuid; asset uuid; page integer; action text; kind text; key text;
 replayed boolean := false; total integer; created integer; hidden integer; replacement boolean := false;
begin
 if p_writer is null or p_direction is null or p_writer not in ('native','imported','selected','page','copy') or p_direction not in ('commit','undo','redo')
 or jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>4194304 then raise exception 'invalid drawing command' using errcode='22023'; end if;
 wt := (p_input->>'p_walkthrough_id')::uuid;
 if actor is null or not private.current_user_can_write_walkthrough(wt) then raise exception 'walkthrough unavailable' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(wt::text,0));
 if p_writer in ('native','imported','selected') then
  mutation := (p_input->>'p_mutation_id')::uuid;
  if mutation is null then raise exception 'missing drawing mutation' using errcode='22023'; end if;
  key := actor::text||':'||p_writer||':'||mutation::text;
  -- Receipts predate tracking and are not a historical log. Do not backfill them.
  if p_writer='native' then select exists(select 1 from private.annotation_mutation_receipts where actor_id=actor and mutation_id=mutation) into replayed;
  elsif p_writer='imported' then select exists(select 1 from private.imported_pdf_annotation_edit_receipts where actor_id=actor and mutation_id=mutation) into replayed;
  else select exists(select 1 from private.selected_annotation_receipts where actor_id=actor and mutation_id=mutation) into replayed; end if;
  if not replayed and exists(select 1 from public.drawing_history_events where walkthrough_id=wt and command_key=key) then raise exception 'drawing command receipt expired; reload before retrying' using errcode='40001'; end if;
 end if;
 if p_writer in ('native','selected') then
  operations := coalesce(p_input->case when p_writer='native' then 'p_operations' else 'p_native_operations' end,'[]');
  select coalesce(jsonb_object_agg(a.id::text,to_jsonb(a)),'{}') into before_native from public.annotations a where a.walkthrough_id=wt and a.id in(select (v->>'annotationId')::uuid from jsonb_array_elements(operations) v);
 end if;
 if p_writer in ('imported','selected') then
  groups := case when p_writer='selected' then p_input->'p_imported_groups' else jsonb_build_array(jsonb_build_object('floorId',p_input->'p_floor_id','assetId',p_input->'p_asset_id','sourceAssetId',p_input->'p_source_asset_id','pageIndex',p_input->'p_page_index','edits',p_input->'p_edits')) end;
  select coalesce(jsonb_object_agg(s.asset_id::text||':'||s.page_index::text||':'||s.source_annotation_id,to_jsonb(s)),'{}') into before_imported
  from public.imported_pdf_annotation_edits s where s.walkthrough_id=wt and exists(select 1 from jsonb_array_elements(groups) group_value where s.asset_id=(group_value->>'assetId')::uuid and s.page_index=(group_value->>'pageIndex')::integer and exists(select 1 from jsonb_array_elements(group_value->'edits') edit where edit->>'sourceId'=s.source_annotation_id));
 end if;
 if p_writer in ('page','copy') then select page_order,page_order_revision into previous_order,previous_revision from public.walkthroughs where id=wt for update; end if;
 case p_writer
 when 'native' then result:=public.mutate_saved_annotations(wt,mutation,operations);
 when 'selected' then result:=public.commit_selected_annotation_edits(wt,mutation,operations,groups);
 when 'imported' then
  if (p_input->>'p_actor_id')::uuid is distinct from actor then raise exception 'actor mismatch' using errcode='42501'; end if;
  select jsonb_agg(to_jsonb(r)) into result from public.commit_imported_pdf_annotation_edits(actor,wt,(p_input->>'p_floor_id')::uuid,(p_input->>'p_asset_id')::uuid,(p_input->>'p_source_asset_id')::uuid,(p_input->>'p_page_index')::integer,mutation,p_input->'p_edits') r;
  if exists(select 1 from jsonb_array_elements(result) r where r->>'status'='conflict') then return result; end if;
 when 'page' then result:=public.save_walkthrough_page_order(wt,(p_input->>'p_expected_revision')::integer,p_input->'p_order');
 when 'copy' then result:=public.copy_walkthrough_pages(wt,(p_input->>'p_expected_revision')::integer,p_input->'p_order',p_input->'p_copies');
 end case;
 if replayed then return result; end if;
 if p_writer in ('page','copy') then
  if result->>'status'<>'saved' or (result->>'revision')::integer=previous_revision then return result; end if;
  key:=actor::text||':page:'||(result->>'revision');
  for e in select value from jsonb_array_elements(result->'order') loop
   select value into prior from jsonb_array_elements(previous_order) where value->>'floorId'=e->>'floorId' and value->>'assetId'=e->>'assetId' and value->>'pageIndex'=e->>'pageIndex';
   -- Include index changes as page edits, without persisting the layout/camera.
   if p_writer='copy' and not exists(select 1 from jsonb_array_elements(p_input->'p_copies') copy where copy->>'floorId'=e->>'floorId' and copy->>'pageIndex'=e->>'pageIndex') then continue; end if;
   if prior=e and (select ordinality from jsonb_array_elements(previous_order) with ordinality where value=e)=(select ordinality from jsonb_array_elements(result->'order') with ordinality where value=e) then continue; end if;
   action:=case when coalesce((e->>'hidden')::boolean,false) and not coalesce((prior->>'hidden')::boolean,false) then 'delete' when coalesce((prior->>'hidden')::boolean,false) and not coalesce((e->>'hidden')::boolean,false) then 'restore' when prior is null and (e?'sourcePageIndex' or coalesce((e->>'blank')::boolean,false)) then 'create' else 'edit' end;
   targets:=targets||jsonb_build_array(jsonb_build_object('floorId',e->'floorId','assetId',e->'assetId','pageIndex',e->'pageIndex','markId',null,'action',action,'kind','page','lane','page'));
  end loop;
  if p_writer='page' then
   for prior in select value from jsonb_array_elements(previous_order) previous where not exists(select 1 from jsonb_array_elements(result->'order') next where next->>'floorId'=previous.value->>'floorId' and next->>'assetId'=previous.value->>'assetId' and next->>'pageIndex'=previous.value->>'pageIndex') loop
    action:=case when prior?'sourcePageIndex' or coalesce((prior->>'blank')::boolean,false) then 'delete' when coalesce((prior->>'hidden')::boolean,false) then 'restore' else 'edit' end;
    targets:=targets||jsonb_build_array(jsonb_build_object('floorId',prior->'floorId','assetId',prior->'assetId','pageIndex',prior->'pageIndex','markId',null,'action',action,'kind','page','lane','page'));
   end loop;
  end if;
 else
  for op in select value from jsonb_array_elements(operations) loop
   prior:=before_native->(op->>'annotationId');
   select to_jsonb(a),a.floor_id,f.active_asset_id,a.page_index into current_row,floor,asset,page from public.annotations a left join public.floors f on f.id=a.floor_id and f.walkthrough_id=wt where a.id=(op->>'annotationId')::uuid and a.walkthrough_id=wt;
   if prior is not null and prior->'stroke'=current_row->'stroke' and prior->'deleted_at'=current_row->'deleted_at' then continue; end if;
   action:=case op->>'type' when 'create' then 'create' when 'delete' then 'delete' when 'restore' then 'restore' else 'edit' end;
   kind:=coalesce(current_row->'stroke'->'textMarkup'->>'kind',current_row->'stroke'->'shape'->>'kind',current_row->'stroke'->'text'->>'kind',case when current_row->'stroke'?'text' then 'text' end,current_row->>'kind','mark');
   targets:=targets||jsonb_build_array(jsonb_build_object('floorId',floor,'assetId',asset,'pageIndex',page,'markId',op->>'annotationId','action',action,'kind',kind,'lane','native','replacementEligible',current_row->'stroke'?'textMarkup'));
  end loop;
  for g in select value from jsonb_array_elements(groups) loop
   for e in select value from jsonb_array_elements(g->'edits') loop
    prior:=before_imported->((g->>'assetId')||':'||(g->>'pageIndex')||':'||(e->>'sourceId'));
    select to_jsonb(s) into current_row from public.imported_pdf_annotation_edits s where s.walkthrough_id=wt and s.asset_id=(g->>'assetId')::uuid and s.page_index=(g->>'pageIndex')::integer and s.source_annotation_id=e->>'sourceId';
    if prior is not null and (prior-array['revision','updated_at','last_mutation_id'])=(current_row-array['revision','updated_at','last_mutation_id']) then continue; end if;
    action:=case when coalesce((current_row->>'hidden')::boolean,false) and not coalesce((prior->>'hidden')::boolean,false) then 'delete' when coalesce((prior->>'hidden')::boolean,false) and not coalesce((current_row->>'hidden')::boolean,false) then 'restore' when prior is null and current_row->>'copy_source_id' is not null then 'create' else 'edit' end;
    targets:=targets||jsonb_build_array(jsonb_build_object('floorId',g->'floorId','assetId',g->'assetId','pageIndex',g->'pageIndex','markId',(g->>'assetId')||':'||(g->>'pageIndex')||':'||(e->>'sourceId'),'action',action,'kind','mark','lane','imported'));
   end loop;
  end loop;
 end if;
 if jsonb_array_length(targets)=0 then return result; end if;
 total:=jsonb_array_length(targets);
 select count(*) filter(where v->>'lane'='native' and v->>'action'='create' and (v->>'replacementEligible')::boolean),count(*) filter(where v->>'lane'='imported' and v->>'action'='delete') into created,hidden from jsonb_array_elements(targets) v;
 replacement:=p_writer='selected' and created>0 and created=hidden and created+hidden=total and not exists(select 1 from jsonb_array_elements(targets) v group by v->'floorId',v->'assetId',v->'pageIndex' having count(*) filter(where v->>'lane'='native')<>count(*) filter(where v->>'lane'='imported'));
 select jsonb_agg(jsonb_build_object('floorId',floor_id,'assetId',asset_id,'pageIndex',page_index,'markIds',ids,'itemCount',case when replacement then item_count/2 else item_count end)) into scope_rows from (
  select v->'floorId' floor_id,v->'assetId' asset_id,v->'pageIndex' page_index,count(*) item_count,coalesce(jsonb_agg(v->'markId') filter(where v->>'markId' is not null),'[]') ids from jsonb_array_elements(targets) v group by v->'floorId',v->'assetId',v->'pageIndex'
 ) scoped;
 -- A same-scope, equal-count text-markup/AP pair is one selected edit.
 if replacement then total:=greatest(created,hidden); end if;
 select case when count(distinct v->>'action')=1 then min(v->>'action') else 'edit' end,case when count(distinct v->>'kind')=1 then min(v->>'kind') else 'mark' end into action,kind from jsonb_array_elements(targets) v;
 if jsonb_array_length(scope_rows)=1 then target:=scope_rows->0; else target:='{}'; end if;
 insert into public.drawing_history_events(walkthrough_id,actor_id,actor_name,command_key,writer,direction,floor_id,asset_id,page_index,scopes,action_type,annotation_type,item_count,mark_ids)
 values(wt,actor,left(nullif(btrim(auth.jwt()->'user_metadata'->>'display_name'),''),120),key,p_writer,p_direction,(target->>'floorId')::uuid,(target->>'assetId')::uuid,(target->>'pageIndex')::integer,scope_rows,action,kind,total,(select coalesce(jsonb_agg(v->'markId') filter(where v->>'markId' is not null),'[]') from jsonb_array_elements(targets) v))
 on conflict(walkthrough_id,command_key) do nothing;
 return result;
end $$;
revoke all on function private.commit_drawing_history(text,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function private.commit_drawing_history(text,jsonb,text) to authenticated;
create function public.commit_drawing_history(p_writer text,p_input jsonb,p_direction text default 'commit')
returns jsonb language sql security invoker set search_path = '' as $$ select private.commit_drawing_history(p_writer,p_input,p_direction) $$;
revoke all on function public.commit_drawing_history(text,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.commit_drawing_history(text,jsonb,text) to authenticated;
-- Fetch one full event at a time; the cursor only holds small indexed IDs.
-- A count-only LIMIT would still permit hundreds of MiB of page scopes.
create function public.read_drawing_history(p_walkthrough_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
 candidate record; item jsonb; items jsonb := '[]';
 used_bytes integer := 64; item_bytes integer; included_count integer := 0;
 partial boolean := false;
begin
 if auth.uid() is null or not private.current_user_can_read_walkthrough(p_walkthrough_id) then
  raise exception 'walkthrough unavailable' using errcode='42501';
 end if;
 for candidate in select id from public.drawing_history_events
  where walkthrough_id=p_walkthrough_id order by occurred_at desc,id desc limit 501
 loop
  if included_count=500 then partial:=true;exit;end if;
  select jsonb_build_object('id',id,'scopes',scopes,'actor_id',actor_id,'actor_name',actor_name,
   'floor_id',floor_id,'asset_id',asset_id,'page_index',page_index,'direction',direction,
   'action_type',action_type,'annotation_type',annotation_type,'item_count',item_count,
   'mark_ids',mark_ids,'occurred_at',occurred_at) into item
  from public.drawing_history_events where id=candidate.id and walkthrough_id=p_walkthrough_id;
  if item is null then continue;end if;
  item_bytes:=octet_length(convert_to(item::text,'UTF8'))+2;
  if used_bytes+item_bytes>1048576 then partial:=true;exit;end if;
  items:=items||jsonb_build_array(item);used_bytes:=used_bytes+item_bytes;included_count:=included_count+1;
 end loop;
 return jsonb_build_object('rows',items,'truncated',partial);
end $$;
revoke all on function public.read_drawing_history(uuid) from public,anon,service_role;
grant execute on function public.read_drawing_history(uuid) to authenticated;

notify pgrst,'reload schema';
commit;
