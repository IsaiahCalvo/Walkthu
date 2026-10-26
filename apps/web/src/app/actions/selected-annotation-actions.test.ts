import {beforeEach,describe,it,expect,vi} from "vitest";
const mocks=vi.hoisted(()=>({auth:vi.fn(),client:vi.fn(),access:vi.fn(),rpc:vi.fn()}));
vi.mock("@/lib/auth",()=>({requireUser:mocks.auth}));vi.mock("@/utils/supabase/server",()=>({createClient:mocks.client}));vi.mock("@/lib/walkthrough-action-access",()=>({authorizeWalkthroughAction:mocks.access}));
import {commitSelectedAnnotationEditsAction,type SelectedAnnotationInput} from "./selected-annotation-actions";
const wid="11111111-1111-4111-8111-111111111111",fid="22222222-2222-4222-8222-222222222222",aid="33333333-3333-4333-8333-333333333333",sid="44444444-4444-4444-8444-444444444444",mid="55555555-5555-4555-8555-555555555555";
const input:SelectedAnnotationInput={walkthroughId:wid,mutationId:mid,operations:[],groups:[{floorId:fid,assetId:aid,sourceAssetId:sid,pageIndex:0,edits:[{sourceId:"12R",box:{leftPct:.1,topPct:.1,widthPct:.2,heightPct:.2},rotationDeg:0,hidden:false,expectedRevision:0,style:{color:"#ff0000",widthPx:4,fillColor:"#00ff00"}}]}]};
function response(){return {native:null,imported:[{scope:{floorId:fid,assetId:aid,sourceAssetId:sid,pageIndex:0},rows:[{status:"committed",walkthrough_id:wid,floor_id:fid,asset_id:aid,source_asset_id:sid,page_index:0,source_id:"12R",left_pct:.1,top_pct:.1,width_pct:.2,height_pct:.2,rotation_deg:0,hidden:false,revision:1,updated_at:"2026-10-25T00:00:00Z",style:{widthPx:4,fillColor:"#00ff00",color:"#ff0000"},copy_source_id:null}]}]};}
beforeEach(()=>{vi.clearAllMocks();mocks.auth.mockResolvedValue({id:wid});mocks.client.mockResolvedValue({rpc:mocks.rpc});mocks.access.mockResolvedValue({canWrite:true});mocks.rpc.mockResolvedValue({data:response(),error:null});});
describe("selected annotation action",()=>{
 it("accepts reordered JSONB style keys and confirms the exact scoped row",async()=>{const result=await commitSelectedAnnotationEditsAction(input);expect(result.ok).toBe(true);expect(mocks.rpc).toHaveBeenCalledOnce();expect(mocks.rpc.mock.calls[0]![0]).toBe("commit_drawing_history");});
 it("rejects invalid paint before auth",async()=>{const bad=structuredClone(input);bad.groups[0]!.edits[0]!.style={color:"red"};expect((await commitSelectedAnnotationEditsAction(bad)).ok).toBe(false);expect(mocks.auth).not.toHaveBeenCalled();});
 it("rejects wrong-scope and unconfirmed style rows",async()=>{const data=response();data.imported[0]!.rows[0]!.style.color="#000000";mocks.rpc.mockResolvedValue({data,error:null});expect((await commitSelectedAnnotationEditsAction(input)).ok).toBe(false);data.imported[0]!.rows[0]!.walkthrough_id=sid;expect((await commitSelectedAnnotationEditsAction(input)).ok).toBe(false);});
 it("does not call the transaction without write access",async()=>{mocks.access.mockResolvedValue(null);expect((await commitSelectedAnnotationEditsAction(input)).ok).toBe(false);expect(mocks.rpc).not.toHaveBeenCalled();});
});

it.each([false,true])("compares nested text across JSON transport (changed=%s)",async changed=>{
 const request=structuredClone(input),data=response();
 request.groups[0]!.edits[0]!.style={text:{value:'Saved note',fontFamily:'Arial',bold:true,color:'#123456'}};
 Object.assign(data.imported[0]!.rows[0]!,{style:{text:{color:'#123456',bold:!changed,fontFamily:'Arial',value:'Saved note'}}});
 mocks.rpc.mockResolvedValue({data:JSON.parse(JSON.stringify(data)),error:null});
 expect((await commitSelectedAnnotationEditsAction(request)).ok).toBe(!changed);
});
