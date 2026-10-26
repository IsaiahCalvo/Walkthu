import {beforeEach,expect,it,vi} from 'vitest';
import {drawingHistoryDatabase,WT,FLOOR,ASSET,OWNER,become} from '@/test/drawing-history-postgres-fixture';
const m=vi.hoisted(()=>({user:vi.fn(),client:vi.fn(),access:vi.fn(),rpc:vi.fn()}));
vi.mock('@/lib/auth',()=>({requireUser:m.user}));vi.mock('@/utils/supabase/server',()=>({createClient:m.client}));vi.mock('@/lib/walkthrough-action-access',()=>({authorizeWalkthroughAction:m.access}));
import {readDrawingHistoryAction} from './drawing-history-actions';
beforeEach(()=>{vi.clearAllMocks();m.user.mockResolvedValue({id:OWNER});m.access.mockResolvedValue({canRead:true});m.rpc.mockResolvedValue({data:{rows:[],truncated:false},error:null});m.client.mockResolvedValue({rpc:m.rpc});});
it('authorizes every read with the real account and exact walkthrough',async()=>{expect(await readDrawingHistoryAction(WT)).toEqual({ok:true,userId:OWNER,rows:[],truncated:false});expect(m.access).toHaveBeenCalledWith({supabase:expect.anything(),userId:OWNER,walkthroughId:WT,permission:'read'});expect(m.rpc).toHaveBeenCalledWith('read_drawing_history',{p_walkthrough_id:WT});});
it('rejects outsiders before querying history or exporting it',async()=>{m.access.mockResolvedValue(null);expect((await readDrawingHistoryAction(WT)).ok).toBe(false);expect(m.rpc).not.toHaveBeenCalled();});
it('does not turn unavailable storage into empty successful history',async()=>{m.rpc.mockResolvedValue({data:null,error:{code:'42P01'}});expect(await readDrawingHistoryAction(WT)).toEqual({ok:false,reason:'Could not load saved history.'});});
it('bounds real large-scope DB transport and parsed output while preserving partial whole events',async()=>{
 const db=await drawingHistoryDatabase();
 try{
  const scopes=Array.from({length:2000},(_,pageIndex)=>({floorId:FLOOR,assetId:ASSET,pageIndex,markIds:[],itemCount:1}));
  await db.exec('reset role');await db.query(`insert into public.drawing_history_events(walkthrough_id,actor_id,command_key,writer,direction,scopes,action_type,annotation_type,item_count,mark_ids) select $1,$2,'large:'||n,'page','commit',$3::jsonb,'edit','page',2000,'[]'::jsonb from generate_series(1,20) n`,[WT,OWNER,JSON.stringify(scopes)]);await become(db,OWNER);
  let transportBytes=0;m.rpc.mockImplementation(async()=>{const data=(await db.query<{result:unknown}>('select public.read_drawing_history($1) result',[WT])).rows[0]!.result;transportBytes=Buffer.byteLength(JSON.stringify(data));return {data:JSON.parse(JSON.stringify(data)),error:null};});
  const result=await readDrawingHistoryAction(WT);expect(transportBytes).toBeLessThanOrEqual(1048576);expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThanOrEqual(524288);expect(result.ok).toBe(true);
  if(result.ok){expect(result.truncated).toBe(true);expect(result.rows.length).toBeGreaterThan(0);expect(result.rows.every(row=>row.scopes.length===2000)).toBe(true);}
 }finally{await db.close();}
},20000);

it('returns empty partial when a valid single event cannot fit the parsed output budget',async()=>{
 const db=await drawingHistoryDatabase();try{
  const scopes=Array.from({length:4000},(_,pageIndex)=>({floorId:FLOOR,assetId:ASSET,pageIndex,markIds:[],itemCount:1}));await db.exec('reset role');await db.query(`insert into public.drawing_history_events(walkthrough_id,actor_id,command_key,writer,direction,scopes,action_type,annotation_type,item_count,mark_ids) values($1,$2,'single-large','page','commit',$3::jsonb,'edit','page',4000,'[]'::jsonb)`,[WT,OWNER,JSON.stringify(scopes)]);await become(db,OWNER);
  m.rpc.mockImplementation(async()=>({data:JSON.parse(JSON.stringify((await db.query<{result:unknown}>('select public.read_drawing_history($1) result',[WT])).rows[0]!.result)),error:null}));
  expect(await readDrawingHistoryAction(WT)).toEqual({ok:true,userId:OWNER,rows:[],truncated:true});
  expect((await db.query<{count:number}>('select count(*)::integer count from public.drawing_history_events')).rows[0]!.count).toBe(1);
 }finally{await db.close();}
},20000);
