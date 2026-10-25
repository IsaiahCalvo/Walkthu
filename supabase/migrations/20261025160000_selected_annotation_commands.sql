begin;
set local lock_timeout = '5s';
set local statement_timeout = '2min';
set local search_path = pg_catalog;

alter table public.imported_pdf_annotation_edits
  add column style jsonb not null default '{}'::jsonb,
  add column copy_source_id text;

create function private.valid_imported_annotation_style(value jsonb)
returns boolean language sql immutable set search_path = '' as $$
 select jsonb_typeof(value) = 'object'
 and not exists(select 1 from jsonb_object_keys(value) k where k not in ('color','fillColor','fillOpacity','widthPx','opacity','lineStyle','locked','order'))
 and (not value ? 'color' or (jsonb_typeof(value->'color')='string' and value->>'color' ~* '^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$'))
 and (not value ? 'fillColor' or value->>'fillColor'='none' or (jsonb_typeof(value->'fillColor')='string' and value->>'fillColor' ~* '^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$'))
 and (not value ? 'fillOpacity' or case when jsonb_typeof(value->'fillOpacity')='number' then (value->>'fillOpacity')::numeric between 0 and 1 else false end)
 and (not value ? 'widthPx' or case when jsonb_typeof(value->'widthPx')='number' then (value->>'widthPx')::numeric > 0 and (value->>'widthPx')::numeric <= 200 else false end)
 and (not value ? 'opacity' or case when jsonb_typeof(value->'opacity')='number' then (value->>'opacity')::numeric between 0 and 1 else false end)
 and (not value ? 'lineStyle' or value->>'lineStyle' in ('solid','dashed','dotted','cloud'))
 and (not value ? 'locked' or jsonb_typeof(value->'locked')='boolean')
 and (not value ? 'order' or case when jsonb_typeof(value->'order')='number' then abs((value->>'order')::numeric)<=1000000000000 else false end)
$$;
revoke all on function private.valid_imported_annotation_style(jsonb) from public,anon,authenticated,service_role;
alter table public.imported_pdf_annotation_edits add constraint imported_annotation_style_valid check (private.valid_imported_annotation_style(style));
alter table public.imported_pdf_annotation_edits add constraint imported_annotation_copy_valid check (copy_source_id is null or (source_annotation_id ~* '^copy:[0-9a-f-]{36}$' and copy_source_id ~ '^[1-9][0-9]*R[0-9]*$'));

create function private.guard_locked_imported_annotation() returns trigger language plpgsql set search_path = '' as $$
begin
 if coalesce((old.style->>'locked')::boolean,false) and (new.left_pct,new.top_pct,new.width_pct,new.height_pct,new.rotation_deg,new.hidden) is distinct from (old.left_pct,old.top_pct,old.width_pct,old.height_pct,old.rotation_deg,old.hidden) then raise exception 'annotation locked' using errcode='42501'; end if;
 return new;
end $$;
revoke all on function private.guard_locked_imported_annotation() from public,anon,authenticated,service_role;
create trigger guard_locked_imported_annotation before update on public.imported_pdf_annotation_edits for each row execute function private.guard_locked_imported_annotation();

create table private.selected_annotation_receipts (
 actor_id uuid not null references auth.users(id) on delete cascade,
 walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
 mutation_id uuid not null,
 payload jsonb not null,
 result jsonb not null,
 created_at timestamptz not null default now(),
 primary key(actor_id,mutation_id)
);
alter table private.selected_annotation_receipts enable row level security;
revoke all on private.selected_annotation_receipts from public,anon,authenticated,service_role;

create function private.commit_selected_annotation_edits_internal(p_walkthrough_id uuid,p_mutation_id uuid,p_native_operations jsonb,p_imported_groups jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 actor uuid := (select auth.uid());
 payload jsonb; receipt private.selected_annotation_receipts%rowtype;
 group_value jsonb; edit jsonb; geometry jsonb; rows_value jsonb;
 native_result jsonb := null; imported_result jsonb := '[]'::jsonb;
 group_index integer := 0; group_mutation uuid; total integer := 0;
 stored public.imported_pdf_annotation_edits%rowtype;
begin
 if actor is null or not private.current_user_can_write_walkthrough(p_walkthrough_id) then raise exception 'walkthrough unavailable' using errcode='42501'; end if;
 if p_mutation_id is null or jsonb_typeof(p_native_operations) is distinct from 'array' or jsonb_typeof(p_imported_groups) is distinct from 'array'
 or jsonb_array_length(p_native_operations)>50 or jsonb_array_length(p_imported_groups)>8
 or jsonb_array_length(p_native_operations)+jsonb_array_length(p_imported_groups)<1
 or octet_length(convert_to((p_native_operations::text||p_imported_groups::text),'UTF8'))>655360 then raise exception 'invalid selection batch' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_walkthrough_id::text, 0));
 payload := jsonb_build_object('walkthroughId',p_walkthrough_id,'native',p_native_operations,'imported',p_imported_groups);
 select * into receipt from private.selected_annotation_receipts where actor_id=actor and mutation_id=p_mutation_id;
 if found then
  if receipt.payload is distinct from payload then raise exception 'selection mutation key reused' using errcode='22023'; end if;
  if exists(select 1 from jsonb_array_elements(receipt.result->'imported') g cross join lateral jsonb_array_elements(g->'rows') r left join public.imported_pdf_annotation_edits s on s.asset_id=(g->'scope'->>'assetId')::uuid and s.source_asset_id=(g->'scope'->>'sourceAssetId')::uuid and s.page_index=(g->'scope'->>'pageIndex')::integer and s.source_annotation_id=r->>'source_id' where s.id is null or s.revision<>(r->>'revision')::integer or s.style is distinct from r->'style') then raise exception 'selection changed after receipt' using errcode='40001'; end if;
  if jsonb_array_length(coalesce(receipt.result->'native'->'annotations','[]'::jsonb))>0 then
   if exists(select 1 from jsonb_array_elements(receipt.result->'native'->'annotations') r left join public.annotations a on a.id=(r->>'id')::uuid where a.id is null or a.revision<>(r->>'revision')::integer) then raise exception 'selection changed after receipt' using errcode='40001'; end if;
  end if;
  return receipt.result;
 end if;
 -- The existing RPCs retain all access, scope, CAS, quota and geometry checks.
 if jsonb_array_length(p_native_operations)>0 then native_result:=public.mutate_saved_annotations(p_walkthrough_id,p_mutation_id,p_native_operations); end if;
 for group_value in select value from jsonb_array_elements(p_imported_groups) loop
  if jsonb_typeof(group_value)<>'object' or (select count(*) from jsonb_object_keys(group_value))<>5
  or not group_value ?& array['floorId','assetId','sourceAssetId','pageIndex','edits']
  or jsonb_typeof(group_value->'edits')<>'array' then raise exception 'invalid selection scope' using errcode='22023'; end if;
  total:=total+jsonb_array_length(group_value->'edits');
  if total>64 then raise exception 'selection batch too large' using errcode='22023'; end if;
  for edit in select value from jsonb_array_elements(group_value->'edits') loop
   if (select count(*) from jsonb_object_keys(edit))<>10 or not edit ?& array['sourceId','expectedRevision','leftPct','topPct','widthPct','heightPct','rotationDeg','hidden','style','copySourceId']
   or not private.valid_imported_annotation_style(edit->'style')
   or (edit->'copySourceId'<>'null'::jsonb and (jsonb_typeof(edit->'copySourceId')<>'string' or edit->>'copySourceId' !~ '^[1-9][0-9]*R[0-9]*$' or edit->>'sourceId' !~* '^copy:[0-9a-f-]{36}$')) then raise exception 'invalid selection style or copy' using errcode='22023'; end if;
   select * into stored from public.imported_pdf_annotation_edits where asset_id=(group_value->>'assetId')::uuid and source_asset_id=(group_value->>'sourceAssetId')::uuid and page_index=(group_value->>'pageIndex')::integer and source_annotation_id=edit->>'sourceId' for update;
   if found and coalesce((stored.style->>'locked')::boolean,false) and (
    ((edit->'style') - 'locked') is distinct from (stored.style - 'locked') or coalesce((edit->'style'->>'locked')::boolean,true)
    or stored.left_pct<>(edit->>'leftPct')::float8 or stored.top_pct<>(edit->>'topPct')::float8 or stored.width_pct<>(edit->>'widthPct')::float8 or stored.height_pct<>(edit->>'heightPct')::float8 or stored.rotation_deg<>(edit->>'rotationDeg')::float8 or stored.hidden<>(edit->>'hidden')::boolean
   ) then raise exception 'annotation locked' using errcode='42501'; end if;
  end loop;
  select jsonb_agg(value-'style'-'copySourceId') into geometry from jsonb_array_elements(group_value->'edits');
  group_index:=group_index+1;
  group_mutation:=md5(p_mutation_id::text||':'||group_index::text)::uuid;
  select jsonb_agg(to_jsonb(r)) into rows_value from public.commit_imported_pdf_annotation_edits(actor,p_walkthrough_id,(group_value->>'floorId')::uuid,(group_value->>'assetId')::uuid,(group_value->>'sourceAssetId')::uuid,(group_value->>'pageIndex')::integer,group_mutation,geometry) r;
  if exists(select 1 from jsonb_array_elements(rows_value) r where r->>'status'='conflict') then raise exception 'imported annotation changed' using errcode='40001'; end if;
  for edit in select value from jsonb_array_elements(group_value->'edits') loop
   update public.imported_pdf_annotation_edits set style=edit->'style',copy_source_id=edit->>'copySourceId'
   where asset_id=(group_value->>'assetId')::uuid and source_asset_id=(group_value->>'sourceAssetId')::uuid and page_index=(group_value->>'pageIndex')::integer and source_annotation_id=edit->>'sourceId' and last_mutation_id=group_mutation;
  end loop;
  select jsonb_agg(r||jsonb_build_object('style',s.style,'copy_source_id',s.copy_source_id)) into rows_value from jsonb_array_elements(rows_value) r join public.imported_pdf_annotation_edits s on s.asset_id=(group_value->>'assetId')::uuid and s.source_asset_id=(group_value->>'sourceAssetId')::uuid and s.page_index=(group_value->>'pageIndex')::integer and s.source_annotation_id=r->>'source_id';
  imported_result:=imported_result||jsonb_build_array(jsonb_build_object('scope',group_value-'edits','rows',rows_value));
 end loop;
 payload:=jsonb_build_object('native',native_result,'imported',imported_result);
 delete from private.selected_annotation_receipts where actor_id=actor and walkthrough_id=p_walkthrough_id and mutation_id in (select mutation_id from private.selected_annotation_receipts where actor_id=actor and walkthrough_id=p_walkthrough_id order by created_at desc,mutation_id offset 511);
 insert into private.selected_annotation_receipts(actor_id,walkthrough_id,mutation_id,payload,result) values(actor,p_walkthrough_id,p_mutation_id,jsonb_build_object('walkthroughId',p_walkthrough_id,'native',p_native_operations,'imported',p_imported_groups),payload);
 return payload;
end $$;
revoke all on function private.commit_selected_annotation_edits_internal(uuid,uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.commit_selected_annotation_edits_internal(uuid,uuid,jsonb,jsonb) to authenticated;
create function public.commit_selected_annotation_edits(p_walkthrough_id uuid,p_mutation_id uuid,p_native_operations jsonb,p_imported_groups jsonb)
returns jsonb language sql security invoker set search_path = '' as $$ select private.commit_selected_annotation_edits_internal(p_walkthrough_id,p_mutation_id,p_native_operations,p_imported_groups) $$;
revoke all on function public.commit_selected_annotation_edits(uuid,uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.commit_selected_annotation_edits(uuid,uuid,jsonb,jsonb) to authenticated;
-- Keep token-bound shared reads on the same appearance contract without
-- changing their existing access checks, grants or scope predicates.
do $$
declare signature regprocedure; definition text; rewritten text;
begin
 signature:=to_regprocedure('public.get_public_share_walkthrough(text)');
 if signature is not null then
  select pg_get_functiondef(signature) into definition;
  rewritten:=replace(definition,'      edit.hidden,'||chr(10)||'      edit.revision,','      edit.hidden,'||chr(10)||'      edit.style,'||chr(10)||'      edit.copy_source_id,'||chr(10)||'      edit.revision,');
  if rewritten is distinct from definition then execute rewritten; end if;
 end if;
end $$;
notify pgrst,'reload schema';
commit;
