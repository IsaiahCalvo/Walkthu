import {beforeEach,expect,it,vi} from 'vitest';
import {createDrawingSyncStore} from './drawing-sync-store';
const m=vi.hoisted(()=>({account:'a' as string|null,ready:vi.fn(),refresh:vi.fn()}));
const sync=createDrawingSyncStore();
vi.mock('./drawing-client-state',()=>({drawingAccountId:()=>m.account,drawingSyncStore:sync,startDrawingClientState:m.ready,subscribeDrawingAccount:()=>()=>{}}));
vi.mock('./viewer-session-history',()=>({refreshViewerHistory:m.refresh}));
const {trackDrawingMutation}=await import('./use-drawing-sync');
beforeEach(()=>{sync.clear();m.account='a';m.ready.mockResolvedValue(undefined);m.refresh.mockResolvedValue(null);});
it('shows pending while session setup waits, then requires the actual result',async()=>{
 let release!:()=>void;m.ready.mockReturnValue(new Promise<void>(done=>{release=done;}));const run=vi.fn(async()=>({ok:true}));const pending=trackDrawingMutation('w','native','one',run);expect(sync.open('a','w').snapshot().state).toBe('pending');expect(run).not.toHaveBeenCalled();release();await pending;expect(run).toHaveBeenCalledOnce();expect(sync.open('a','w').snapshot().state).toBe('synced');
});
it('does not issue a queued drawing request after the account changes',async()=>{
 let release!:()=>void;m.ready.mockReturnValue(new Promise<void>(done=>{release=done;}));const run=vi.fn(async()=>({ok:true}));const pending=trackDrawingMutation('w','native','one',run);m.account='b';sync.clear();release();await expect(pending).rejects.toThrow('Drawing account changed.');expect(run).not.toHaveBeenCalled();expect(sync.open('b','w').snapshot().state).toBe('unverified');
});
