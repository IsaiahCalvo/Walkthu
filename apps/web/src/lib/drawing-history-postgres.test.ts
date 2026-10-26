import {parseDrawingHistoryRow,resolveDrawingHistoryPages} from './drawing-history';
import {deriveSheetEntries} from '@/components/viewer/floor-rail-model';
import {buildTextMarkupStroke} from '@/components/viewer/text-markup/text-markup-model';
import {afterEach,describe,expect,it,vi} from 'vitest';
import type {PGlite} from '@electric-sql/pglite';
import {drawingHistoryDatabase,OWNER,READER,OUTSIDER,WT,FLOOR,ASSET,MARK,id,stroke,create,commit,events,become,migration} from '@/test/drawing-history-postgres-fixture';
const dbs:PGlite[]=[];vi.setConfig({testTimeout:20000});afterEach(async()=>{await Promise.all(dbs.splice(0).map(db=>db.close()));});
async function database(){const db=await drawingHistoryDatabase(process.env.TASK6_HISTORY_BASELINE!=='1');dbs.push(db);return db;}
describe('transactional drawing history',()=>{
 it('persists actor/page/asset and one stable event across retry/direction changes',async()=>{
  const db=await database();const saved=await commit(db,1,[create]);expect(await commit(db,1,[create],'undo')).toEqual(saved);
  const rows=await events(db);expect(rows).toHaveLength(1);expect(rows[0]).toMatchObject({actor_id:OWNER,floor_id:FLOOR,asset_id:ASSET,page_index:2,action_type:'create',direction:'commit',item_count:1,mark_ids:[MARK]});expect(JSON.stringify(rows)).not.toMatch(/xPct|points|color/);
 });
 it('keeps failed CAS, no-op and untracked receipts out of history',async()=>{
  const db=await database();await commit(db,1,[create]);await expect(commit(db,2,[{type:'delete',annotationId:MARK,expectedRevision:8}])).rejects.toMatchObject({code:'40001'});
  await commit(db,3,[{type:'update',annotationId:MARK,expectedRevision:1,stroke}]);expect(await events(db)).toHaveLength(1);
  await db.query('select public.mutate_saved_annotations($1,$2,$3::jsonb)',[WT,id(4),JSON.stringify([{type:'delete',annotationId:MARK,expectedRevision:2}])]);
  await commit(db,4,[{type:'delete',annotationId:MARK,expectedRevision:2}]);expect(await events(db)).toHaveLength(1);
 });
 it('preserves undo semantics while deriving the actual restored/deleted action',async()=>{
  const db=await database();await commit(db,1,[create]);await commit(db,2,[{type:'delete',annotationId:MARK,expectedRevision:1}],'undo');await commit(db,3,[{type:'restore',annotationId:MARK,expectedRevision:2}],'redo');expect((await events(db)).map(row=>[row.direction,row.action_type])).toEqual([['commit','create'],['undo','delete'],['redo','restore']]);
 });
 it('allows reader access but rejects reader writes, outsiders and direct inserts',async()=>{
  const db=await database();await commit(db,1,[create]);await become(db,READER);expect(await events(db)).toHaveLength(1);await expect(commit(db,2,[create])).rejects.toMatchObject({code:'42501'});
  await expect(db.exec(`insert into public.drawing_history_events(walkthrough_id) values('${WT}')`)).rejects.toMatchObject({code:'42501'});
  await become(db,OUTSIDER);expect(await events(db)).toHaveLength(0);await expect(commit(db,2,[create])).rejects.toMatchObject({code:'42501'});
 });
 it('rolls back both the mutation and history if the history insert fails',async()=>{
  const db=await database();await db.exec(`reset role;alter table public.drawing_history_events add constraint reject_test check(false);`);await become(db,OWNER);await expect(commit(db,1,[create])).rejects.toMatchObject({code:'23514'});await db.exec('reset role');expect((await db.query('select * from public.annotations')).rows).toHaveLength(0);expect((await db.query('select * from private.annotation_mutation_receipts')).rows).toHaveLength(0);
 });
 it('records nested native and imported selection once and preserves its cached retry',async()=>{
  const db=await database();const input={p_walkthrough_id:WT,p_mutation_id:id(10),p_native_operations:[create],p_imported_groups:[{floorId:FLOOR,assetId:ASSET,sourceAssetId:ASSET,pageIndex:2,edits:[{sourceId:'12R',expectedRevision:0,leftPct:.1,topPct:.1,widthPct:.2,heightPct:.2,rotationDeg:0,hidden:true,style:{},copySourceId:null,copyOrigin:null}]}]};
  const run=()=>db.query('select public.commit_drawing_history($1,$2::jsonb) result',['selected',JSON.stringify(input)]);
  const first=await run();expect(await events(db)).toHaveLength(1);expect((await events(db))[0]).toMatchObject({writer:'selected',action_type:'edit',item_count:2});expect(await run()).toEqual(first);expect(await events(db)).toHaveLength(1);
  await commit(db,20,[{type:'update',annotationId:MARK,expectedRevision:1,stroke:{...stroke,color:'#ff0000'}}]);await expect(run()).rejects.toMatchObject({code:'40001'});expect(await events(db)).toHaveLength(2);
 });
 it('records imported delete and restore but no conflict or repeated receipt',async()=>{
  const db=await database();const input={p_actor_id:OWNER,p_walkthrough_id:WT,p_floor_id:FLOOR,p_asset_id:ASSET,p_source_asset_id:ASSET,p_page_index:2,p_mutation_id:id(11),p_edits:[{sourceId:'12R',expectedRevision:0,leftPct:.1,topPct:.1,widthPct:.2,heightPct:.2,rotationDeg:0,hidden:true}]};
  const run=(value:unknown)=>db.query('select public.commit_drawing_history($1,$2::jsonb) result',['imported',JSON.stringify(value)]);
  await run(input);await run(input);await run({...input,p_mutation_id:id(12)});expect(await events(db)).toHaveLength(1);
  await run({...input,p_mutation_id:id(13),p_edits:[{...input.p_edits[0],expectedRevision:1,hidden:false}]});expect((await events(db)).map(row=>row.action_type)).toEqual(['delete','restore']);
 });
 it('can roll back the additive surface and reapply without changing old RPCs',async()=>{
  const db=await database();await db.exec('reset role');const before=(await db.query("select pg_get_functiondef('public.mutate_saved_annotations(uuid,uuid,jsonb)'::regprocedure) definition")).rows;
  await db.exec('drop function public.read_drawing_history(uuid);drop function public.commit_drawing_history(text,jsonb,text);drop function private.commit_drawing_history(text,jsonb,text);drop table public.drawing_history_events;');
  await db.exec(migration);expect((await db.query("select pg_get_functiondef('public.mutate_saved_annotations(uuid,uuid,jsonb)'::regprocedure) definition")).rows).toEqual(before);
 });

 it('groups validated same-page imported text replacement as one edit with all identities',async()=>{
  const db=await database();const markup=buildTextMarkupStroke({kind:'highlight',text:'private quote',quads:[[{xPct:.1,yPct:.1},{xPct:.3,yPct:.1},{xPct:.1,yPct:.2},{xPct:.3,yPct:.2}]]});
  await db.query('select public.commit_drawing_history($1,$2::jsonb)', ['selected',JSON.stringify({p_walkthrough_id:WT,p_mutation_id:id(21),p_native_operations:[{...create,stroke:markup}],p_imported_groups:[{floorId:FLOOR,assetId:ASSET,sourceAssetId:ASSET,pageIndex:2,edits:[{sourceId:'12R',expectedRevision:0,leftPct:.1,topPct:.1,widthPct:.2,heightPct:.1,rotationDeg:0,hidden:true,style:{},copySourceId:null,copyOrigin:null}]}]})]);
  const rows=await events(db);expect(rows).toHaveLength(1);expect(rows[0]).toMatchObject({action_type:'edit',item_count:1,mark_ids:[MARK,`${ASSET}:2:12R`],scopes:[{itemCount:1,markIds:[MARK,`${ASSET}:2:12R`]}]});expect(JSON.stringify(rows)).not.toContain('private quote');
 });
 it('records page copy once, skips its annotation side effects and rejects conflict/no-op',async()=>{
  const db=await database();await commit(db,1,[create]);
  const page=(pageIndex:number)=>({floorId:FLOOR,assetId:ASSET,pageIndex});
  const base=[page(2)];const order=[...base,{...page(1000001),sourcePageIndex:2}];
  await db.query('select public.commit_drawing_history($1,$2::jsonb)', ['page',JSON.stringify({p_walkthrough_id:WT,p_expected_revision:0,p_order:base})]);
  const request={p_walkthrough_id:WT,p_expected_revision:1,p_order:order,p_copies:[{floorId:FLOOR,sourcePageIndex:2,pageIndex:1000001,nodeMap:{},mediaMap:{},blobMap:{}}]};
  await db.query('select public.commit_drawing_history($1,$2::jsonb)', ['copy',JSON.stringify(request)]);await db.query('select public.commit_drawing_history($1,$2::jsonb)', ['copy',JSON.stringify(request)]);
  const rows=await events(db);expect(rows).toHaveLength(3);expect(rows[2]).toMatchObject({writer:'copy',action_type:'create',annotation_type:'page',page_index:1000001,item_count:1,mark_ids:[]});
  await db.query('select public.commit_drawing_history($1,$2::jsonb)', ['page',JSON.stringify({p_walkthrough_id:WT,p_expected_revision:0,p_order:base})]);expect(await events(db)).toHaveLength(3);
  const copiedHistory=parseDrawingHistoryRow(JSON.parse(JSON.stringify(rows[2])))!;
  const floor={id:FLOOR,name:'Floor',level_index:0,active_asset_id:ASSET,floor_assets:[{id:ASSET,kind:'floor_plan',format:'pdf',storage_path:'fixture',original_filename:'fixture.pdf',width:100,height:100}]};
  const entries=deriveSheetEntries([floor],[],{[FLOOR]:3},order);
  expect(resolveDrawingHistoryPages([copiedHistory],entries)[0]).toMatchObject({pageIndex:1000001,page_number:2,pageUnavailable:false});
  const reordered=[order[1]!,...base];
  await db.query('select public.commit_drawing_history($1,$2::jsonb)', ['page',JSON.stringify({p_walkthrough_id:WT,p_expected_revision:2,p_order:reordered})]);
  expect(resolveDrawingHistoryPages([copiedHistory],deriveSheetEntries([floor],[],{[FLOOR]:3},reordered))[0]).toMatchObject({pageIndex:1000001,page_number:1});
  await db.exec('reset role');expect((await db.query('select * from public.annotations')).rows).toHaveLength(2);
 });
 it('uses only authenticated invoker access and denies the wrong actor or writer',async()=>{
  const db=await database();const rows=(await db.query(`select n.nspname schema,p.prosecdef definer,has_function_privilege('anon',p.oid,'execute') anon,has_function_privilege('service_role',p.oid,'execute') service from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname='commit_drawing_history' order by n.nspname`)).rows;expect(rows).toEqual([{schema:'private',definer:true,anon:false,service:false},{schema:'public',definer:false,anon:false,service:false}]);
  await expect(db.query('select public.commit_drawing_history($1,$2::jsonb)',['unbounded',JSON.stringify({p_walkthrough_id:WT})])).rejects.toMatchObject({code:'22023'});
  await expect(db.query('select public.commit_drawing_history($1,$2::jsonb)',['imported',JSON.stringify({p_actor_id:OUTSIDER,p_walkthrough_id:WT,p_mutation_id:id(25),p_floor_id:FLOOR,p_asset_id:ASSET,p_source_asset_id:ASSET,p_page_index:2,p_edits:[]})])).rejects.toMatchObject({code:'42501'});
 });

 it('keeps large valid page orders and records reset-to-default without camera data',async()=>{
  const db=await database();const order=Array.from({length:501},(_,pageIndex)=>({floorId:FLOOR,assetId:ASSET,pageIndex}));
  const run=(revision:number,order:unknown)=>db.query('select public.commit_drawing_history($1,$2::jsonb)',['page',JSON.stringify({p_walkthrough_id:WT,p_expected_revision:revision,p_order:order})]);
  await run(0,order);expect((await events(db))[0]).toMatchObject({item_count:501,floor_id:null,page_index:null});await run(1,[]);const rows=await events(db);expect(rows).toHaveLength(2);expect(rows[1]).toMatchObject({action_type:'edit',item_count:501});expect(JSON.stringify(rows)).not.toMatch(/zoom|offset|camera|pageView/);
 });

 it('fails closed after receipt expiry instead of applying a reused command without an event',async()=>{
  const db=await database();await commit(db,1,[create]);await db.exec('reset role;delete from private.annotation_mutation_receipts;');await become(db,OWNER);
  await expect(commit(db,1,[{type:'delete',annotationId:MARK,expectedRevision:1}])).rejects.toMatchObject({code:'40001'});expect(await events(db)).toHaveLength(1);await db.exec('reset role');expect((await db.query('select version,deleted_at from public.annotations')).rows).toEqual([{version:1,deleted_at:null}]);
 });

 it('rolls back the real native half when the selected imported half fails',async()=>{
  const db=await database();await expect(db.query('select public.commit_drawing_history($1,$2::jsonb)',['selected',JSON.stringify({p_walkthrough_id:WT,p_mutation_id:id(40),p_native_operations:[create],p_imported_groups:[{floorId:FLOOR,assetId:ASSET,sourceAssetId:ASSET,pageIndex:2,edits:[{sourceId:'12R',expectedRevision:99,leftPct:.1,topPct:.1,widthPct:.2,heightPct:.2,rotationDeg:0,hidden:true,style:{},copySourceId:null,copyOrigin:null}]}]})])).rejects.toMatchObject({code:'40001'});
  expect(await events(db)).toHaveLength(0);await db.exec('reset role');expect((await db.query('select * from public.annotations')).rows).toHaveLength(0);expect((await db.query('select * from private.annotation_mutation_receipts')).rows).toHaveLength(0);
 });

 it('records the actual organization editor rather than the walkthrough owner',async()=>{
  const db=await database(),editor='99999999-9999-4999-8999-999999999999',org='88888888-8888-4888-8888-888888888888';
  await db.exec(`reset role;insert into auth.users values('${editor}');insert into public.organizations(id,created_by) values('${org}','${OWNER}');insert into public.organization_members(organization_id,user_id,role,status) values('${org}','${editor}','member','active');update public.walkthroughs set organization_id='${org}' where id='${WT}';`);
  await become(db,editor);await commit(db,50,[create]);expect((await db.query<{result:{rows:unknown[]}}>('select public.read_drawing_history($1) result',[WT])).rows[0]!.result.rows).toHaveLength(1);expect((await events(db))[0]).toMatchObject({actor_id:editor,walkthrough_id:WT});
  await db.exec(`reset role;update public.organization_members set status='removed' where user_id='${editor}';`);await become(db,editor);expect(await events(db)).toHaveLength(0);await expect(db.query('select public.read_drawing_history($1)',[WT])).rejects.toMatchObject({code:'42501'});await expect(commit(db,51,[{type:'delete',annotationId:MARK,expectedRevision:1}])).rejects.toMatchObject({code:'42501'});
 });

 it('bounds whole large-scope history before DB transport and reports partial results',async()=>{
  const db=await database();await commit(db,70,[create]);
  const scopes=Array.from({length:4000},(_,pageIndex)=>({floorId:FLOOR,assetId:ASSET,pageIndex,markIds:[],itemCount:1}));
  await db.exec('reset role');
  await db.query(`insert into public.drawing_history_events(walkthrough_id,actor_id,command_key,writer,direction,scopes,action_type,annotation_type,item_count,mark_ids) select $1,$2,'large:'||n,'page','commit',$3::jsonb,'edit','page',4000,'[]'::jsonb from generate_series(1,20) n`,[WT,OWNER,JSON.stringify(scopes)]);
  await become(db,READER);
  const result=(await db.query<{result:{rows:Record<string,unknown>[];truncated:boolean}}>('select public.read_drawing_history($1) result',[WT])).rows[0]!.result;
  expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThanOrEqual(1048576);expect(result.truncated).toBe(true);expect(result.rows.length).toBeGreaterThan(0);expect(result.rows.length).toBeLessThan(20);
  expect(result.rows.every(row=>Array.isArray(row.scopes)&&row.scopes.length===4000)).toBe(true);
  expect((await db.query('select count(*)::integer count from public.drawing_history_events')).rows).toEqual([{count:21}]);
  await become(db,OUTSIDER);await expect(db.query('select public.read_drawing_history($1)',[WT])).rejects.toMatchObject({code:'42501'});
 });

});
