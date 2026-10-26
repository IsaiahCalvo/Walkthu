import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import type {PGlite} from '@electric-sql/pglite';
import {drawingHistoryDatabase,OWNER,WT,FLOOR,ASSET,id,events,commit,stroke} from '@/test/drawing-history-postgres-fixture';
const mocks=vi.hoisted(()=>({rpc:vi.fn(),history:vi.fn(),confirmed:vi.fn()}));
vi.mock('@/lib/auth',()=>({requireUser:async()=>({id:'11111111-1111-4111-8111-111111111111'})}));
vi.mock('@/utils/supabase/server',()=>({createClient:async()=>({rpc:mocks.rpc})}));
vi.mock('@/lib/walkthrough-action-access',()=>({authorizeWalkthroughAction:async()=>({canWrite:true})}));
vi.mock('@/components/viewer/drawing-actions',async()=>await import('./selected-annotation-actions'));
vi.mock('@/components/viewer/imported-annotation-history-bridge',()=>({publishImportedHistory:mocks.history,publishConfirmedImportedEdits:mocks.confirmed}));
vi.mock('@/lib/walkthrough-events',()=>({dispatchWalkthroughEvent:vi.fn()}));
vi.mock('@/components/viewer/page-history-bridge',()=>({pageAnnotationGate:()=>null}));
import {commitSelectedAnnotationEditsAction,type SelectedAnnotationInput} from './selected-annotation-actions';
import {runSelectedMarkCommand} from '@/components/viewer/selection/selected-mark-commands';
import type {SelectedMarkHost} from '@/components/viewer/selection/selected-mark-host';
let db:PGlite;
vi.setConfig({testTimeout:20000,hookTimeout:20000});
beforeEach(async()=>{
 db=await drawingHistoryDatabase();vi.clearAllMocks();
 mocks.rpc.mockImplementation(async(name,args)=>{
  expect(name).toBe('commit_drawing_history');
  try {const {rows}=await db.query<{result:unknown}>('select public.commit_drawing_history($1,$2::jsonb,$3) result',[args.p_writer,JSON.stringify(args.p_input),args.p_direction]);return {data:JSON.parse(JSON.stringify(rows[0]!.result)),error:null};}
  catch(error){return {data:null,error};}
 });
});
afterEach(async()=>{await db.close();});
it('confirms nested FreeText save, database reload and Undo through the real action',async()=>{
 const input:SelectedAnnotationInput={walkthroughId:WT,mutationId:id(101),operations:[],groups:[{floorId:FLOOR,assetId:ASSET,sourceAssetId:ASSET,pageIndex:0,edits:[{sourceId:'12R',expectedRevision:0,box:{leftPct:.1,topPct:.1,widthPct:.2,heightPct:.2},rotationDeg:0,hidden:false,style:{text:{value:'Saved FreeText',bold:true,color:'#123456',fontFamily:'Arial'}}}]}]};
 const result=await commitSelectedAnnotationEditsAction(input);expect(result.ok).toBe(true);if(!result.ok)throw new Error(result.reason);
 const stored=(await db.query<{style:unknown;revision:number}>('select style,revision from public.imported_pdf_annotation_edits')).rows;
 expect(stored).toEqual([{style:input.groups[0]!.edits[0]!.style,revision:1}]);
 const undo=structuredClone(input);undo.mutationId=id(102);undo.groups[0]!.edits[0]!.expectedRevision=result.groups[0]!.edits[0]!.revision;undo.groups[0]!.edits[0]!.style={text:{value:'Original',bold:false,color:'#000000'}};
 expect((await commitSelectedAnnotationEditsAction(undo,'undo')).ok).toBe(true);
 expect((await db.query('select style,revision from public.imported_pdf_annotation_edits')).rows).toEqual([{style:undo.groups[0]!.edits[0]!.style,revision:2}]);
 expect((await events(db)).map(row=>[row.actor_id,row.direction])).toEqual([[OWNER,'commit'],[OWNER,'undo']]);
});
function host():SelectedMarkHost{return {key:'imported',kind:'imported',walkthroughId:WT,pageKey:`${FLOOR}:0`,boxes:[{left:10,top:10,width:20,height:10}],locked:false,pending:false,gesture:false,clear:vi.fn(),remove:vi.fn(),more:vi.fn(),data:{width:100,height:100,imported:{scope:{walkthroughId:WT,floorId:FLOOR,assetId:ASSET,sourceAssetId:ASSET,pageIndex:0},width:100,height:100,annotations:[{id:'12R',subtype:'Highlight',label:'Highlight',contents:'Comment',left:10,top:10,width:20,height:10,rotation:0,metadata:{},originalRect:[10,10,30,20],editRevision:0,sourceBox:{left:10,top:10,width:20,height:10},sourceMarkupSize:{width:100,height:100},sourceMarkup:{kind:'highlight',text:'Real quote',overlapMode:'layered',quads:[[{xPct:.1,yPct:.1},{xPct:.3,yPct:.1},{xPct:.1,yPct:.2},{xPct:.3,yPct:.2}]]}}]}}};}
it.each([false,true])('retries a committed create after the action returns failure (intervening edit=%s)',async intervening=>{
 const selected=[host()],command={type:'markup' as const,command:{kind:'underline' as const},records:[],paint:{color:'#ff0000',opacity:100},overlapMode:'layered' as const};
 const rpc=mocks.rpc.getMockImplementation()!;
 mocks.rpc.mockImplementationOnce(async(...args)=>{await rpc(...args);return {data:null,error:{message:'Lost response after commit'}};});
 expect((await runSelectedMarkCommand(selected,command)).ok).toBe(false);expect(mocks.history).not.toHaveBeenCalled();
 const request=mocks.rpc.mock.calls[0]![1].p_input,markId=request.p_native_operations[0].annotationId;
 expect((await events(db))).toHaveLength(1);
 if(intervening)await commit(db,103,[{type:'update',annotationId:markId,expectedRevision:1,stroke}]);
 expect((await runSelectedMarkCommand(selected,command)).ok).toBe(!intervening);
 expect(mocks.rpc.mock.calls[1]![1].p_input).toEqual(request);
 await db.exec('reset role');
 expect((await db.query('select id,version from public.annotations')).rows).toEqual([{id:markId,version:intervening?2:1}]);
 expect(await events(db)).toHaveLength(intervening?2:1);expect(mocks.history).toHaveBeenCalledTimes(intervening?0:1);
});
