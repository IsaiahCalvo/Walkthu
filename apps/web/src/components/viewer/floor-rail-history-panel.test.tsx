// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
const state=vi.hoisted(()=>({rows:[] as import('@/lib/drawing-history').ViewerHistoryRow[],userId:'actor',status:'ready',error:null,truncated:true}));
vi.mock('./viewer-session-history',()=>({useViewerHistoryState:()=>state,refreshViewerHistory:vi.fn()}));
import {parseDrawingHistoryRow} from '@/lib/drawing-history';
import {deriveSheetEntries} from './floor-rail-model';
import type {FloorRecord} from '@/lib/walkthroughs';
beforeEach(()=>{state.rows=[];});
import {HistoryPanel} from './floor-rail-history-panel';
afterEach(cleanup);
it('does not call empty partial history an absence of saved changes',()=>{
 render(<HistoryPanel walkthroughId="w" onJump={()=>{}}/>);
 expect(screen.getByText('Partial saved history: size or 500-entry limit reached.')).toBeTruthy();expect(screen.getByText('No entries fit this partial history view. Saved changes may still exist.')).toBeTruthy();expect(screen.queryByText('No saved changes match these filters.')).toBeNull();
});

it('labels and jumps to a copied logical page through reorder, then refuses removed and replaced asset targets',()=>{
 const floor:FloorRecord={id:'f',name:'Floor',level_index:0,active_asset_id:'a',floor_assets:[{id:'a',kind:'floor_plan',format:'pdf',storage_path:'fixture',original_filename:'fixture.pdf',width:100,height:100}]};
 const copied={floorId:'f',assetId:'a',pageIndex:1002001,sourcePageIndex:0},first={floorId:'f',assetId:'a',pageIndex:0},second={...first,pageIndex:1};
 state.rows=[parseDrawingHistoryRow({id:'copy-event',occurred_at:'2026-10-25T00:00:00Z',actor_id:'actor',direction:'commit',action_type:'create',annotation_type:'page',floor_id:'f',asset_id:'a',page_index:1002001,item_count:1,mark_ids:[],scopes:[{...copied,itemCount:1,markIds:[]}]})!];
 const jump=vi.fn(),entries=(order:import('@/lib/page-order').PageOrderReference[])=>deriveSheetEntries([floor],[],{f:2},order);
 const view=render(<HistoryPanel walkthroughId="w" entries={entries([first,second,copied])} onJump={jump}/>);
 expect(screen.getByText(/ · Page 3/)).toBeTruthy();fireEvent.click(screen.getByRole('option'));expect(jump).toHaveBeenLastCalledWith('f',1002001);
 view.rerender(<HistoryPanel walkthroughId="w" entries={entries([copied,first,second])} onJump={jump}/>);expect(screen.getByText(/ · Page 1/)).toBeTruthy();fireEvent.click(screen.getByRole('option'));expect(jump).toHaveBeenCalledTimes(2);
 for(const unavailable of [entries([first,second,{...copied,hidden:true}]),entries([first,second]),entries([copied,first,second]).map(page=>({...page,assetId:'replacement'}))]){
  view.rerender(<HistoryPanel walkthroughId="w" entries={unavailable} onJump={jump}/>);expect(screen.getByText(/Page unavailable/)).toBeTruthy();fireEvent.click(screen.getByRole('option'));fireEvent.keyDown(screen.getByRole('listbox'),{key:'Enter'});expect(jump).toHaveBeenCalledTimes(2);
 }
});
