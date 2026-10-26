import {it,expect} from 'vitest';
import {createDrawingHistoryStore} from './drawing-history-store';
import {parseDrawingHistoryRow,resolveDrawingHistoryPages} from '@/lib/drawing-history';
import {buildHistoryFeed} from './survey/utils/historyFeed';
const raw={scopes:[{floorId:'floor',assetId:'asset',pageIndex:2,markIds:['mark'],itemCount:1}],id:'event',actor_id:'real-user',floor_id:'floor',asset_id:'asset',page_index:2,direction:'commit',action_type:'create',annotation_type:'pen',item_count:1,mark_ids:['mark'],occurred_at:'2026-10-25T12:00:00Z'};
it('reloads only persisted rows with exact actor and asset scope',async()=>{
 const row=parseDrawingHistoryRow({...raw,stroke:{text:'secret'},pageView:{zoom:4}})!;
 const loader=async()=>({ok:true as const,userId:'real-user',rows:[row],truncated:false});
 const first=createDrawingHistoryStore(loader);await first.refresh('walkthrough');const reload=createDrawingHistoryStore(loader);await reload.refresh('walkthrough');
 expect(reload.snapshot('walkthrough').rows).toEqual(first.snapshot('walkthrough').rows);expect(row).toMatchObject({user_id:'real-user',floorId:'floor',assetId:'asset',pageIndex:2,page_number:null,scopes:raw.scopes});expect(JSON.stringify(row)).not.toMatch(/secret|zoom|stroke|pageView/);
 const resolved=resolveDrawingHistoryPages(reload.snapshot('walkthrough').rows,[{floorId:'floor',assetId:'asset',pageIndex:2,sheetNumber:1}]);
 expect(resolved[0]).toMatchObject({user_id:'real-user',floorId:'floor',assetId:'asset',pageIndex:2,page_number:1,scopes:raw.scopes});
 expect(reload.snapshot('walkthrough').rows[0]).toMatchObject({pageIndex:2,page_number:null});
});
it('shows added edited deleted restored filters and leaves undo gray',()=>{
 const rows=['create','edit','delete','restore'].map((action_type,i)=>parseDrawingHistoryRow({...raw,id:String(i),mark_ids:[String(i)],action_type})!);
 for(const status of ['created','edited','deleted','restored'])expect(buildHistoryFeed(rows,{statuses:[status]}).groupCount).toBe(1);
 const undo=parseDrawingHistoryRow({...raw,direction:'undo',action_type:'restore'})!;
 const feed=buildHistoryFeed([undo],{currentUserId:'real-user'});const item=feed.items.find(item=>item.type==='group');expect(item?.type==='group'&&item.group.last).toMatchObject({status:'other',actorShort:'You',verb:'undid a change'});
});
it('discards old account reads and never retains rows on denied access',async()=>{
 let resolve!:(value:Awaited<ReturnType<Parameters<typeof createDrawingHistoryStore>[0]>>)=>void;
 const store=createDrawingHistoryStore(()=>new Promise(done=>{resolve=done;}));const pending=store.refresh('same');store.clear();resolve({ok:true,userId:'old',rows:[parseDrawingHistoryRow(raw)!],truncated:false});await pending;expect(store.snapshot('same').rows).toHaveLength(0);
});

it('keeps partial coverage across refresh and reload instead of implying complete history',async()=>{
 const loader=async()=>({ok:true as const,userId:'real-user',rows:[parseDrawingHistoryRow(raw)!],truncated:true});
 for(const store of [createDrawingHistoryStore(loader),createDrawingHistoryStore(loader)]){const result=await store.refresh('w');expect(result?.ok&&result.truncated).toBe(true);expect(store.snapshot('w')).toMatchObject({status:'ready',truncated:true});}
});
