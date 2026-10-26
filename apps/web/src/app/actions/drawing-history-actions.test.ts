import {beforeEach,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({user:vi.fn(),client:vi.fn(),access:vi.fn(),select:vi.fn(),eq:vi.fn(),order:vi.fn(),limit:vi.fn()}));
vi.mock('@/lib/auth',()=>({requireUser:m.user}));vi.mock('@/utils/supabase/server',()=>({createClient:m.client}));vi.mock('@/lib/walkthrough-action-access',()=>({authorizeWalkthroughAction:m.access}));
import {readDrawingHistoryAction} from './drawing-history-actions';
const WT='11111111-1111-4111-8111-111111111111';
beforeEach(()=>{vi.clearAllMocks();m.user.mockResolvedValue({id:'real-user'});m.access.mockResolvedValue({canRead:true});const query={select:m.select,eq:m.eq,order:m.order,limit:m.limit};m.select.mockReturnValue(query);m.eq.mockReturnValue(query);m.order.mockReturnValue(query);m.limit.mockResolvedValue({data:[],error:null});m.client.mockResolvedValue({from:()=>query});});
it('authorizes every read with the real account and exact walkthrough',async()=>{expect(await readDrawingHistoryAction(WT)).toEqual({ok:true,userId:'real-user',rows:[],truncated:false});expect(m.access).toHaveBeenCalledWith({supabase:expect.anything(),userId:'real-user',walkthroughId:WT,permission:'read'});expect(m.eq).toHaveBeenCalledWith('walkthrough_id',WT);expect(m.limit).toHaveBeenCalledWith(501);});
it('rejects outsiders before querying history or exporting it',async()=>{m.access.mockResolvedValue(null);expect((await readDrawingHistoryAction(WT)).ok).toBe(false);expect(m.select).not.toHaveBeenCalled();});
it('does not turn unavailable storage into empty successful history',async()=>{m.limit.mockResolvedValue({data:null,error:{code:'42P01'}});expect(await readDrawingHistoryAction(WT)).toEqual({ok:false,reason:'Could not load saved history.'});});
