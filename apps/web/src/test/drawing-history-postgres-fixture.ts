import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
export const root=resolve(import.meta.dirname,'../../../..');
export const sql=(file:string)=>readFileSync(resolve(root,file),'utf8');
export const migration=sql('supabase/migrations/20261025190000_drawing_history.sql');
export const OWNER='11111111-1111-4111-8111-111111111111',READER='22222222-2222-4222-8222-222222222222',OUTSIDER='33333333-3333-4333-8333-333333333333',WT='44444444-4444-4444-8444-444444444444',FLOOR='55555555-5555-4555-8555-555555555555',ASSET='66666666-6666-4666-8666-666666666666',MARK='77777777-7777-4777-8777-777777777777';
export const id=(n:number)=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
export const stroke={points:[{xPct:.1,yPct:.2}],geometry:{type:'centerline',segments:[[{xPct:.1,yPct:.2}]]},color:'#000000',widthPx:2,opacity:1};
export async function drawingHistoryDatabase(apply=true){
 const db=new PGlite();
 await db.exec(sql('apps/web/src/test/imported-pdf-annotation-edit-postgres-baseline.sql'));
 await db.exec(`
 create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('role','authenticated','user_metadata',jsonb_build_object('display_name','Fixture Editor')) $$;
 alter table public.notes add column drawing_path text;
 create table public.note_links(id uuid primary key,owner_id uuid,walkthrough_id uuid,note_id uuid,node_id uuid,selection jsonb,created_at timestamptz default now(),updated_at timestamptz default now(),deleted_at timestamptz);
 create table public.audio_ranges(id uuid primary key,owner_id uuid,walkthrough_id uuid,node_id uuid,media_asset_id uuid,recording_id uuid,start_ms integer,end_ms integer,duration_ms integer,created_at timestamptz default now(),updated_at timestamptz default now(),deleted_at timestamptz);
 create table public.annotations(id uuid primary key,owner_id uuid,organization_id uuid,walkthrough_id uuid,floor_id uuid,page_index integer,kind text,stroke jsonb,client_id uuid,version integer default 1,created_at timestamptz default now(),updated_at timestamptz default now(),deleted_at timestamptz);
 insert into auth.users values('${OWNER}'),('${READER}'),('${OUTSIDER}');
 insert into public.walkthroughs(id,owner_id) values('${WT}','${OWNER}');
 insert into public.floors(id,owner_id,walkthrough_id,active_asset_id) values('${FLOOR}','${OWNER}','${WT}','${ASSET}');
 insert into public.floor_assets(id,owner_id,walkthrough_id,floor_id,kind,format) values('${ASSET}','${OWNER}','${WT}','${FLOOR}','source','pdf');
 create or replace function private.current_user_can_read_walkthrough(p_walkthrough_id uuid) returns boolean language sql security definer set search_path='' as $$ select private.current_user_can_write_walkthrough(p_walkthrough_id) or (auth.uid()='${READER}'::uuid and p_walkthrough_id='${WT}'::uuid) $$;
 `);
 for(const name of ['20260714153411_kal_351_annotation_mutation_contract.sql','20260714171157_kal_352_annotation_create_restore_contract.sql','20260714183404_kal_353_imported_pdf_annotation_edit_contract.sql','20260714233000_kal_359_imported_pdf_annotation_rpc_invoker.sql','20261017215856_walkthrough_page_display_order.sql','20261018004433_survey_page_operations.sql','20261018004702_survey_page_copy_rpc_boundary.sql','20261017015328_survey_annotation_text_and_line_style.sql','20261018004408_survey_callout_text_format.sql','20261024183200_survey_native_text_markup_validation.sql','20261024190000_survey_shape_measure_validation.sql','20261025160000_selected_annotation_commands.sql','20261025170000_selected_native_stack_order.sql','20261025180000_selected_imported_text.sql']){
 if(name==='20260714233000_kal_359_imported_pdf_annotation_rpc_invoker.sql')await db.exec(`alter function public.mutate_saved_annotations(uuid,uuid,jsonb) set schema private;alter function private.mutate_saved_annotations(uuid,uuid,jsonb) rename to mutate_saved_annotations_internal;create function public.mutate_saved_annotations(uuid,uuid,jsonb) returns jsonb language sql security invoker as 'select private.mutate_saved_annotations_internal($1,$2,$3)';revoke all on function public.mutate_saved_annotations(uuid,uuid,jsonb) from public,anon,service_role;grant execute on function public.mutate_saved_annotations(uuid,uuid,jsonb) to authenticated;`);
 await db.exec(sql('supabase/migrations/'+name));
 }
 if(apply)await db.exec(migration);
 await become(db,OWNER);return db;
}
export async function become(db:PGlite,actor:string){await db.exec(`reset role;grant usage on schema public,auth,private to authenticated;set role authenticated;select set_config('request.jwt.claim.sub','${actor}',false);`);}
export const create={type:'create',annotationId:MARK,floorId:FLOOR,pageIndex:2,kind:'pen',stroke};
export async function commit(db:PGlite,n:number,operations:unknown[],direction='commit'){return (await db.query<{result:unknown}>('select public.commit_drawing_history($1,$2::jsonb,$3) result',['native',JSON.stringify({p_walkthrough_id:WT,p_mutation_id:id(n),p_operations:operations}),direction])).rows[0]!.result;}
export async function events(db:PGlite){return (await db.query<Record<string,unknown>>('select * from public.drawing_history_events order by occurred_at')).rows;}
