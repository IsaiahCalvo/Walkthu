import {expect,it} from 'vitest';
import {parseDrawingHistoryRow,projectDrawingHistory,resolveDrawingHistoryPages} from './drawing-history';
const scope=(floorId:string,assetId:string,pageIndex:number,markIds:string[]=[])=>({floorId,assetId,pageIndex,markIds,itemCount:1});
const row=(scopes=[scope('f','a',1002001)])=>parseDrawingHistoryRow({id:'event',occurred_at:'2026-10-25T00:00:00Z',actor_id:'actor',direction:'commit',action_type:'create',annotation_type:'page',floor_id:scopes.length===1?scopes[0]!.floorId:null,asset_id:scopes.length===1?scopes[0]!.assetId:null,page_index:scopes.length===1?scopes[0]!.pageIndex:null,item_count:scopes.length,mark_ids:scopes.flatMap(scope=>scope.markIds),scopes})!;
it('never treats an opaque page ID as an ordinal, and follows the canonical page list after reorder',()=>{
 const copied=row();expect(copied.page_number).toBeNull();
 const pages=[{floorId:'other',assetId:'b',pageIndex:0,sheetNumber:1},{floorId:'f',assetId:'a',pageIndex:0,sheetNumber:2},{floorId:'f',assetId:'a',pageIndex:1002001,sheetNumber:3}];
 expect(resolveDrawingHistoryPages([copied],pages)[0]).toMatchObject({pageIndex:1002001,page_number:3,pageUnavailable:false});
 expect(resolveDrawingHistoryPages([copied],[{...pages[2]!,sheetNumber:1},...pages.slice(0,2)])[0]).toMatchObject({pageIndex:1002001,page_number:1});
});
it('marks missing, hidden, removed and replaced asset pages unavailable instead of resolving another document',()=>{
 const copied=row();for(const pages of [[],[{floorId:'f',assetId:'replacement',pageIndex:1002001,sheetNumber:3}],[{floorId:'other',assetId:'a',pageIndex:1002001,sheetNumber:3}]])expect(resolveDrawingHistoryPages([copied],pages)[0]).toMatchObject({page_number:null,pageUnavailable:true});
});
it('projects only each PDF scopes and mark counts before assigning its own page order',()=>{
 const mixed=row([scope('f','a',1002001,['copy-mark']),scope('f','old',0,['old-mark']),scope('g','b',0,['other-mark'])]);
 const projected=projectDrawingHistory([mixed],'f','a');
 expect(resolveDrawingHistoryPages(projected,[{floorId:'f',assetId:'a',pageIndex:1002001,sheetNumber:2}])[0]).toMatchObject({page_number:2,payload:{itemCount:1,markIds:['copy-mark']}});
 expect(JSON.stringify(projected)).not.toMatch(/old-mark|other-mark/);
 expect(resolveDrawingHistoryPages(projectDrawingHistory([mixed],'g','b'),[{floorId:'g',assetId:'b',pageIndex:0,sheetNumber:1}])[0]).toMatchObject({page_number:1,payload:{itemCount:1,markIds:['other-mark']}});
});
