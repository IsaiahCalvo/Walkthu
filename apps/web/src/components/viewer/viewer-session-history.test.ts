import {buildAuditLog} from './survey/utils/annotationBundle/auditLog';
import {describe,it,expect} from 'vitest';
import {recordViewerHistory,viewerSessionHistory,registerViewerHistoryAssets,viewerPdfSessionHistory} from './viewer-session-history';
import {buildHistoryFeed} from './survey/utils/historyFeed';
describe('confirmed session history',()=>{
 it('keeps document scopes separate and omits annotation text and geometry',()=>{
  const id=crypto.randomUUID();recordViewerHistory(id,{changes:[{annotation:{id:'one',floor_id:'floor',page_index:2,kind:'pen',stroke:{text:{value:'private note'},points:[{xPct:.1,yPct:.2}]}},operation:{type:'restore'}}]},'commit');
  const rows=viewerSessionHistory(id);expect(rows).toHaveLength(1);expect(viewerSessionHistory('another')).toHaveLength(0);expect(JSON.stringify(rows)).not.toContain('private note');expect(JSON.stringify(rows)).not.toContain('xPct');expect(rows[0]).toMatchObject({floorId:'floor',pageIndex:2,page_number:3,payload:{actionType:'create'}});expect(buildHistoryFeed(rows,{currentUserId:'session-user'}).groupCount).toBe(1);
 });
 it('records imported groups and actual undo as separate events',()=>{
  const id=crypto.randomUUID(),payload={changes:[],importedEdits:{scope:{floorId:'floor',pageIndex:1},edits:[{sourceId:"1R"},{sourceId:"2R"}]}};recordViewerHistory(id,payload,'commit');recordViewerHistory(id,payload,'undo');expect(viewerSessionHistory(id).map(row=>row.payload.itemCount)).toEqual([2,2]);expect(viewerSessionHistory(id)[1]?.event_type).toBe('annotation_undo_applied');
 });
});

it('shows imported deletes and keeps native and imported stable mark identities',()=>{
 const id=crypto.randomUUID();recordViewerHistory(id,{changes:[],importedEdits:{scope:{floorId:'f',assetId:'a',pageIndex:0},edits:[{sourceId:'7R',hidden:true},{sourceId:'8R',hidden:false}]}},'commit');const rows=viewerSessionHistory(id);expect(buildHistoryFeed(rows,{filter:'deleted',currentUserId:'session-user'}).groupCount).toBe(1);expect(rows.find(row=>row.payload.actionType==='delete')?.payload.markIds).toEqual(['a:0:7R']);expect(rows.find(row=>row.payload.actionType==='edit')?.payload.markIds).toEqual(['a:0:8R']);
});
it('scopes each PDF audit by floor and asset, including after replacement',()=>{
 const id=crypto.randomUUID();registerViewerHistoryAssets(id,[{floorId:'A',assetId:'a'},{floorId:'B',assetId:'b'}]);
 recordViewerHistory(id,{changes:['A','B'].map(floor=>({annotation:{id:floor,floor_id:floor,page_index:0,kind:'pen'},operation:{type:'restore'}}))},'commit');
 expect(viewerPdfSessionHistory(id,'A','a')).toHaveLength(1);expect(viewerPdfSessionHistory(id,'A','a')[0]?.payload.markIds).toEqual(['A']);expect(viewerPdfSessionHistory(id,'A','replacement')).toHaveLength(0);
});

it('carries every group member into the source audit reader',()=>{
 const id=crypto.randomUUID();recordViewerHistory(id,{changes:[],importedEdits:{scope:{floorId:'f',assetId:'a',pageIndex:0},edits:[{sourceId:'7R',hidden:true},{sourceId:'8R',hidden:true}]}},'commit');
 const audit=buildAuditLog({rows:viewerPdfSessionHistory(id,'f','a'),exportedAt:new Date().toISOString(),historyAvailable:false});
 expect(audit.events[0]).toMatchObject({markIds:['a:0:7R','a:0:8R']});
});
