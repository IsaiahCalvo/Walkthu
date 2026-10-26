import {beforeEach,expect,it,vi} from 'vitest';
import {createDrawingSyncStore} from './drawing-sync-store';
const m=vi.hoisted(()=>({page:vi.fn(),copy:vi.fn()}));
const store=createDrawingSyncStore();
vi.mock('./drawing-client-state',()=>({drawingAccountId:()=> 'actor',drawingSyncStore:store,startDrawingClientState:async()=>{},subscribeDrawingAccount:()=>()=>{}}));
vi.mock('./viewer-session-history',()=>({refreshViewerHistory:async()=>null}));
vi.mock('@/app/actions/page-order-actions',()=>({savePageOrderAction:m.page}));
vi.mock('@/app/actions/page-copy-actions',()=>({copyPageOrderAction:m.copy}));
vi.mock('@/app/actions/annotation-actions',()=>({createAnnotationAction:vi.fn(),mutateSavedAnnotationsAction:vi.fn()}));
vi.mock('@/app/actions/imported-pdf-annotation-actions',()=>({commitImportedPdfAnnotationEditsAction:vi.fn()}));
vi.mock('@/app/actions/selected-annotation-actions',()=>({commitSelectedAnnotationEditsAction:vi.fn()}));
const {savePageOrderAction,copyPageOrderAction}=await import('./drawing-actions');
const a={walkthroughId:'w',expectedRevision:4,order:[{floorId:'f',assetId:'a',pageIndex:0}]};
beforeEach(()=>{store.clear();m.page.mockReset();m.copy.mockReset();});
it('retains failed reorder A across different reorder B and copy at the same revision',async()=>{
 m.page.mockResolvedValueOnce({ok:false,reason:'A unconfirmed'}).mockResolvedValue({ok:true});m.copy.mockResolvedValue({ok:true});
 await savePageOrderAction(a);await savePageOrderAction({...a,order:[{...a.order[0]!,pageIndex:1}]});await copyPageOrderAction({...a,copies:[]});
 expect(store.open('actor','w').snapshot()).toMatchObject({state:'error',failed:1});
 // Object key order is not command identity; this is the same submitted retry.
 await savePageOrderAction({order:a.order,expectedRevision:4,walkthroughId:'w'},'commit');
 expect(store.open('actor','w').snapshot()).toMatchObject({state:'synced',failed:0});
});
it('distinguishes copy from reorder and clears only the exact copy retry',async()=>{
 m.copy.mockResolvedValueOnce({ok:false,reason:'Copy unconfirmed'}).mockResolvedValue({ok:true});m.page.mockResolvedValue({ok:true});
 await copyPageOrderAction({...a,copies:[]});await savePageOrderAction(a);
 expect(store.open('actor','w').snapshot().failed).toBe(1);
 await copyPageOrderAction({...a,copies:[]});expect(store.open('actor','w').snapshot().failed).toBe(0);
});

it('ignores client camera context but preserves persisted page transform and direction semantics',async()=>{
 m.page.mockResolvedValueOnce({ok:false,reason:'A unconfirmed'}).mockResolvedValue({ok:true});
 const cameraRequest={...a,pageView:{zoom:2,offset:10}};
 await savePageOrderAction(cameraRequest);await savePageOrderAction(a,'undo');await savePageOrderAction({...a,order:[{...a.order[0]!,rotation:90}]});
 expect(store.open('actor','w').snapshot().failed).toBe(1);
 const retry={...cameraRequest,pageView:{zoom:4,offset:30}};await savePageOrderAction(retry);expect(store.open('actor','w').snapshot().failed).toBe(0);
});
