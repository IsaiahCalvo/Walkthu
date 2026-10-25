// @vitest-environment jsdom
import {beforeEach,describe,it,expect,vi} from "vitest";
import {runSelectedMarkCommand} from "./selected-mark-commands";
import type {SelectedMarkHost} from "./selected-mark-host";
import type {AnnotationRecord} from "@/lib/walkthroughs";
const mocks=vi.hoisted(()=>({commit:vi.fn(),history:vi.fn(),confirmed:vi.fn()}));
vi.mock("@/app/actions/selected-annotation-actions",()=>({commitSelectedAnnotationEditsAction:mocks.commit}));
vi.mock("../imported-annotation-history-bridge",()=>({publishImportedHistory:mocks.history,publishConfirmedImportedEdits:mocks.confirmed}));
vi.mock("../page-history-bridge",()=>({pageAnnotationGate:()=>null}));
const wid="11111111-1111-4111-8111-111111111111",id="22222222-2222-4222-8222-222222222222";
function hosts():SelectedMarkHost[]{
 const common={pageKey:"floor:0",walkthroughId:wid,boxes:[{left:10,top:10,width:20,height:20}],locked:false,pending:false,gesture:false,clear:vi.fn(),remove:vi.fn(),more:vi.fn()};
 const annotation={id,walkthrough_id:wid,floor_id:"33333333-3333-4333-8333-333333333333",pageIndex:0,kind:"pen",stroke:{color:"#000000",widthPx:2,opacity:1,points:[{xPct:.1,yPct:.1},{xPct:.2,yPct:.2}],geometry:{type:"centerline",segments:[[{xPct:.1,yPct:.1},{xPct:.2,yPct:.2}]]}},revision:1,updated_at:"2026-10-25T00:00:00Z"} as AnnotationRecord;
 return [{...common,key:"native",kind:"native",data:{native:[annotation],width:100,height:100}},{...common,key:"imported",kind:"imported",data:{width:100,height:100,imported:{scope:{walkthroughId:wid,floorId:annotation.floor_id!,assetId:"44444444-4444-4444-8444-444444444444",sourceAssetId:"55555555-5555-4555-8555-555555555555",pageIndex:0},width:100,height:100,annotations:[{id:"12R",subtype:"Square",label:"Box",contents:"",left:30,top:30,width:20,height:20,rotation:0,metadata:{},originalRect:[30,30,50,50],editRevision:0}]}}}];
}
beforeEach(()=>{vi.clearAllMocks();mocks.commit.mockImplementation(async input=>({ok:true,annotations:input.operations.map((operation:{annotationId:string;stroke:unknown;type:string})=>({id:operation.annotationId,stroke:operation.stroke,revision:2,updatedAt:"2026-10-25T00:01:00Z",deletedAt:operation.type==="delete"?"2026-10-25T00:01:00Z":null})),groups:input.groups.map((group:{edits:{expectedRevision:number}[]})=>({...group,edits:group.edits.map(({expectedRevision,...edit})=>({...edit,revision:expectedRevision+1,updatedAt:"2026-10-25T00:01:00Z"}))}))}));});
describe("shared selected mark commands",()=>{
 it("submits mixed paint once and creates one combined Undo command",async()=>{
  expect(await runSelectedMarkCommand(hosts(),{type:"paint",patch:{color:"#ff0000",widthPx:4}})).toEqual({ok:true});
  expect(mocks.commit).toHaveBeenCalledTimes(1);
  const input=mocks.commit.mock.calls[0]![0];expect(input.operations[0].stroke.color).toBe("#ff0000");expect(input.groups[0].edits[0].style).toEqual({color:"#ff0000",widthPx:4});
  const history=mocks.history.mock.calls[0]![0];expect(history.undo.changes).toHaveLength(1);expect(history.undo.selectedGroups[0].edits[0].style).toBeUndefined();expect(history.redo.selectedGroups[0].edits[0].style.color).toBe("#ff0000");
 });
 it("deletes all selected imported and native members in one transaction",async()=>{await runSelectedMarkCommand(hosts(),{type:"delete"});const input=mocks.commit.mock.calls[0]![0];expect(input.operations[0].type).toBe("delete");expect(input.groups[0].edits[0].hidden).toBe(true);});
 it("rejects an entire group containing locked or pending members",async()=>{const selected=hosts();selected[1]!.locked=true;expect((await runSelectedMarkCommand(selected,{type:"paint",patch:{color:"#ff0000"}})).ok).toBe(false);selected[1]!.locked=false;selected[1]!.pending=true;expect((await runSelectedMarkCommand(selected,{type:"delete"})).ok).toBe(false);expect(mocks.commit).not.toHaveBeenCalled();});
 it("rejects a stale host after its viewer or selection loses ownership",async()=>{const selected=hosts();selected[0]!.registered=true;expect((await runSelectedMarkCommand(selected,{type:"delete"})).ok).toBe(false);expect(mocks.commit).not.toHaveBeenCalled();});
 it("does not publish saved history when the server rejects the transaction",async()=>{mocks.commit.mockResolvedValue({ok:false,reason:"changed"});expect(await runSelectedMarkCommand(hosts(),{type:"delete"})).toEqual({ok:false,reason:"changed"});expect(mocks.history).not.toHaveBeenCalled();expect(mocks.confirmed).not.toHaveBeenCalled();});
});
