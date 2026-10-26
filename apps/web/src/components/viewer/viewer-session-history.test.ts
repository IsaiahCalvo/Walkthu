import {beforeEach,it,expect,vi} from 'vitest';
const mocks=vi.hoisted(()=>({read:vi.fn()}));
vi.mock('@/app/actions/drawing-history-actions',()=>({readDrawingHistoryAction:mocks.read}));
import {parseDrawingHistoryRow} from '@/lib/drawing-history';
import {drawingHistoryStore} from './drawing-client-state';
import {refreshViewerHistory,viewerSessionHistory,viewerPdfSessionHistory,recordViewerHistory} from './viewer-session-history';
import {buildAuditLog} from './survey/utils/annotationBundle/auditLog';
const row=parseDrawingHistoryRow({id:'event',actor_id:'actor',floor_id:null,asset_id:null,page_index:null,direction:'commit',action_type:'edit',annotation_type:'mark',item_count:3,mark_ids:['A1','A2','B1'],scopes:[{floorId:'A',assetId:'a',pageIndex:0,markIds:['A1','A2'],itemCount:2},{floorId:'B',assetId:'b',pageIndex:1,markIds:['B1'],itemCount:1}],occurred_at:'2026-10-25T00:00:00Z'})!;
beforeEach(()=>{drawingHistoryStore.clear();mocks.read.mockResolvedValue({ok:true,userId:'actor',rows:[row],truncated:false});});
it('keeps exports scoped to matching asset IDs, pages and counts',async()=>{
 await refreshViewerHistory('walkthrough');const projected=viewerPdfSessionHistory('walkthrough','A','a');expect(projected).toHaveLength(1);expect(projected[0]).toMatchObject({floorId:'A',assetId:'a',pageIndex:0,payload:{itemCount:2,markIds:['A1','A2']}});expect(JSON.stringify(projected)).not.toContain('B1');expect(viewerPdfSessionHistory('walkthrough','A','replacement')).toEqual([]);expect(viewerSessionHistory('other')).toEqual([]);
 const audit=buildAuditLog({rows:projected,exportedAt:new Date().toISOString(),historyAvailable:true});expect(audit.events[0]).toMatchObject({markIds:['A1','A2']});
});
it('uses the old record API only to refresh confirmed server rows',async()=>{
 recordViewerHistory('walkthrough',{user_id:'fake',changes:[{annotation:{stroke:{text:'private'}}}]},'commit');await vi.waitFor(()=>expect(viewerSessionHistory('walkthrough')).toHaveLength(1));expect(viewerSessionHistory('walkthrough')[0]?.user_id).toBe('actor');expect(JSON.stringify(viewerSessionHistory('walkthrough'))).not.toMatch(/fake|private/);
});
it('clears history when current access cannot be confirmed',async()=>{
 await refreshViewerHistory('walkthrough');mocks.read.mockResolvedValue({ok:false,reason:'Drawing unavailable.'});await refreshViewerHistory('walkthrough');expect(viewerSessionHistory('walkthrough')).toEqual([]);
});
