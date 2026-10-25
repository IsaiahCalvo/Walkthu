import {it,expect,vi} from 'vitest';
vi.mock('@/app/actions/selected-annotation-actions',()=>({commitSelectedAnnotationEditsAction:vi.fn()}));
import {copySelectedMarks,hasSelectedMarkClipboard,translatePastedStroke} from './selected-mark-clipboard';
import type {SelectedMarkHost} from './selected-mark-host';
it('snapshots only clipboard data when a live imported scope carries save callbacks',()=>{
 const scope={walkthroughId:'w',floorId:'f',assetId:'a',sourceAssetId:'s',pageIndex:0,recordAuthoritativeEdits:()=>{}};
 const host={walkthroughId:'w',data:{width:200,height:400,imported:{scope,width:200,height:400,annotations:[]}}} as unknown as SelectedMarkHost;
 expect(()=>copySelectedMarks([host])).not.toThrow();expect(hasSelectedMarkClipboard('w')).toBe(true);expect(hasSelectedMarkClipboard('other')).toBe(false);
});
it('preserves physical native point sizes between page dimensions',()=>{const next=translatePastedStroke({points:[{xPct:.1,yPct:.1},{xPct:.2,yPct:.2}],color:'#000',widthPx:2,opacity:1},200,400,400,200,10,20);expect(next.points).toEqual([{xPct:.075,yPct:.3},{xPct:.125,yPct:.5}]);});
