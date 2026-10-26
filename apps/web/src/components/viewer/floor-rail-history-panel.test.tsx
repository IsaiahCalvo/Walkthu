// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
vi.mock('./viewer-session-history',()=>({useViewerHistoryState:()=>({rows:[],userId:'actor',status:'ready',error:null,truncated:true}),refreshViewerHistory:vi.fn()}));
import {HistoryPanel} from './floor-rail-history-panel';
afterEach(cleanup);
it('does not call empty partial history an absence of saved changes',()=>{
 render(<HistoryPanel walkthroughId="w" onJump={()=>{}}/>);
 expect(screen.getByText('Partial saved history: size or 500-entry limit reached.')).toBeTruthy();expect(screen.getByText('No entries fit this partial history view. Saved changes may still exist.')).toBeTruthy();expect(screen.queryByText('No saved changes match these filters.')).toBeNull();
});
