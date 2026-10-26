// @vitest-environment jsdom
import {beforeEach,describe,it,expect,vi} from "vitest";
import {runSelectedMarkCommand} from "./selected-mark-commands";
import type {SelectedMarkHost} from "./selected-mark-host";
import type {AnnotationRecord} from "@/lib/walkthroughs";
const mocks=vi.hoisted(()=>({commit:vi.fn(),history:vi.fn(),confirmed:vi.fn()}));
vi.mock("@/app/actions/selected-annotation-actions",()=>({commitSelectedAnnotationEditsAction:mocks.commit}));
vi.mock("../imported-annotation-history-bridge",()=>({publishImportedHistory:mocks.history,publishConfirmedImportedEdits:mocks.confirmed,replayRevision:(_scope:unknown,edit:{expectedRevision:number})=>edit.expectedRevision}));
vi.mock("@/app/actions/annotation-actions",()=>({mutateSavedAnnotationsAction:vi.fn()}));
vi.mock("../page-history-bridge",()=>({pageAnnotationGate:()=>null}));
const wid="11111111-1111-4111-8111-111111111111",id="22222222-2222-4222-8222-222222222222";
function hosts():SelectedMarkHost[]{
 const common={pageKey:"floor:0",walkthroughId:wid,boxes:[{left:10,top:10,width:20,height:20}],locked:false,pending:false,gesture:false,clear:vi.fn(),remove:vi.fn(),more:vi.fn()};
 const annotation={id,walkthrough_id:wid,floor_id:"33333333-3333-4333-8333-333333333333",pageIndex:0,kind:"pen",stroke:{color:"#000000",widthPx:2,opacity:1,points:[{xPct:.1,yPct:.1},{xPct:.2,yPct:.2}],geometry:{type:"centerline",segments:[[{xPct:.1,yPct:.1},{xPct:.2,yPct:.2}]]}},revision:1,updated_at:"2026-10-25T00:00:00Z"} as AnnotationRecord;
 return [{...common,key:"native",kind:"native",data:{native:[annotation],width:100,height:100}},{...common,key:"imported",kind:"imported",data:{width:100,height:100,imported:{scope:{walkthroughId:wid,floorId:annotation.floor_id!,assetId:"44444444-4444-4444-8444-444444444444",sourceAssetId:"55555555-5555-4555-8555-555555555555",pageIndex:0},width:100,height:100,annotations:[{id:"12R",subtype:"Square",label:"Box",contents:"",left:30,top:30,width:20,height:20,rotation:0,metadata:{},originalRect:[30,30,50,50],editRevision:0}]}}}];
}
beforeEach(()=>{vi.clearAllMocks();mocks.commit.mockImplementation(async input=>({ok:true,annotations:input.operations.map((operation:{annotationId:string;stroke:unknown;type:string;expectedRevision?:number})=>({id:operation.annotationId,stroke:operation.stroke,revision:(operation.expectedRevision??0)+1,updatedAt:"2026-10-25T00:01:00Z",deletedAt:operation.type==="delete"?"2026-10-25T00:01:00Z":null})),groups:input.groups.map((group:{edits:{expectedRevision:number}[]})=>({...group,edits:group.edits.map(({expectedRevision,...edit})=>({...edit,revision:expectedRevision+1,updatedAt:"2026-10-25T00:01:00Z"}))}))}));});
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

import {renderHook,cleanup} from '@testing-library/react';
import {afterEach} from 'vitest';
import {usePageMarkRecords,planPageMarkReorder,type PageMark} from './page-mark-stack';
afterEach(cleanup);
it.each(['bringToFront','bringForward','sendBackward','sendToBack'] as const)('atomically persists %s with tied mixed neighbours and reversible prior effective ranks',async direction=>{
 const base=hosts(),a=base[0]!.data!.native![0]!,b=base[1]!.data!.imported!.annotations[0]!,c={...a,id:'66666666-6666-4666-8666-666666666666',stroke:{...a.stroke,stackOrder:1024}};
 const scope=base[1]!.data!.imported!.scope;
 const rows:PageMark[]=[{key:`native:${a.id}`,id:a.id,rank:0,kind:'native',native:a,width:100,height:100},{key:`imported:${b.id}`,id:b.id,rank:0,kind:'imported',imported:b,scope,width:100,height:100},{key:`native:${c.id}`,id:c.id,rank:1024,kind:'native',native:c,width:100,height:100}];
 renderHook(()=>usePageMarkRecords(wid,'floor:0','fixture',rows));const picked=direction.startsWith('bring')?a:c;
 expect(await runSelectedMarkCommand([{...base[0]!,data:{width:100,height:100,native:[picked]}}],{type:'arrange',direction})).toEqual({ok:true});
 const input=mocks.commit.mock.calls[0]![0],history=mocks.history.mock.calls[0]![0];
 const saved=rows.map(row=>({...row,rank:row.kind==='native'?input.operations.find((op:{annotationId:string})=>op.annotationId===row.id)?.stroke.stackOrder??row.rank:input.groups[0]?.edits.find((e:{sourceId:string})=>e.sourceId===row.id)?.style.order??row.rank})).sort((a,b)=>a.rank-b.rank||a.key.localeCompare(b.key));
 const sourceDirection=({bringToFront:'front',bringForward:'forward',sendBackward:'backward',sendToBack:'back'} as const)[direction];expect(saved.map(row=>row.key)).toEqual(planPageMarkReorder([...rows].sort((a,b)=>a.rank-b.rank||a.key.localeCompare(b.key)),new Set([`native:${picked.id}`]),sourceDirection).map(row=>row.key));expect(new Set(saved.map(row=>row.rank)).size).toBe(3);
 for(const operation of input.operations){const undo=history.undo.changes.find((change:{annotation:{id:string}})=>change.annotation.id===operation.annotationId);expect(undo.operation.stroke.stackOrder).toBe(rows.find(row=>row.id===operation.annotationId)!.rank);expect(history.redo.changes.find((change:{annotation:{id:string}})=>change.annotation.id===operation.annotationId).operation.stroke.stackOrder).toBe(operation.stroke.stackOrder);}
 expect(history.undo.selectedGroups.flatMap((g:{edits:unknown[]})=>g.edits).length).toBe(input.groups.flatMap((g:{edits:unknown[]})=>g.edits).length);
});
it('appends duplicate ranks above their source rather than persisting another tie',async()=>{const selected=hosts();await runSelectedMarkCommand(selected,{type:'duplicate'});const input=mocks.commit.mock.calls[0]![0];expect(input.operations[0].stroke.stackOrder).toBeGreaterThan(0);expect(input.groups[0].edits[0].style.order).toBeGreaterThan(input.operations[0].stroke.stackOrder);});

import {act} from '@testing-library/react';
import {useAnnotationHistoryActions} from '../stroke-layer/use-annotation-history-actions';
it('replays every mixed rebalance neighbour in one Undo and Redo and keeps prior native ranks explicit',async()=>{
 const base=hosts(),a=base[0]!.data!.native![0]!,b=base[1]!.data!.imported!.annotations[0]!,c={...a,id:'77777777-7777-4777-8777-777777777777',stroke:{...a.stroke,stackOrder:1024}},scope=base[1]!.data!.imported!.scope;
 const rows:PageMark[]=[{key:`native:${a.id}`,id:a.id,rank:0,kind:'native',native:a,width:100,height:100},{key:`imported:${b.id}`,id:b.id,rank:0,kind:'imported',imported:b,scope,width:100,height:100},{key:`native:${c.id}`,id:c.id,rank:1024,kind:'native',native:c,width:100,height:100}];
 renderHook(()=>usePageMarkRecords(wid,'floor:0','fixture',rows));await runSelectedMarkCommand([{...base[0]!,data:{width:100,height:100,native:[c]}}],{type:'arrange',direction:'sendBackward'});
 const history=mocks.history.mock.calls[0]![0],saved=mocks.commit.mock.calls[0]![0];const replay=renderHook(()=>useAnnotationHistoryActions({walkthroughId:wid,setAnnotationPatch:vi.fn(),markAnnotationDeleted:vi.fn(),restoreAnnotationDeleted:vi.fn()}));
 const undone=await act(()=>replay.result.current('undo',history));expect(undone.ok).toBe(true);const undo=mocks.commit.mock.calls[1]![0];expect(undo.operations).toHaveLength(saved.operations.length);expect(undo.groups[0].edits).toHaveLength(saved.groups[0].edits.length);
 expect(undo.operations.find((op:{annotationId:string})=>op.annotationId===a.id).stroke.stackOrder).toBe(0);
 if(!undone.ok||!undone.command)throw new Error('Undo failed');await act(()=>replay.result.current('redo',undone.command!));const redo=mocks.commit.mock.calls[2]![0];expect(redo.operations.map((op:{stroke:unknown})=>op.stroke)).toEqual(saved.operations.map((op:{stroke:unknown})=>op.stroke));expect(redo.groups[0].edits.map((edit:{style:unknown})=>edit.style)).toEqual(saved.groups[0].edits.map((edit:{style:unknown})=>edit.style));expect(redo.operations.every((op:{expectedRevision:number})=>op.expectedRevision===3)).toBe(true);
});
it('refuses a tied rebalance that would edit a locked neighbour',async()=>{
 const base=hosts(),a={...base[0]!.data!.native![0]!,stroke:{...base[0]!.data!.native![0]!.stroke,locked:true}},b=base[1]!.data!.imported!.annotations[0]!,c={...a,id:'88888888-8888-4888-8888-888888888888',stroke:{...a.stroke,locked:false,stackOrder:1024}},scope=base[1]!.data!.imported!.scope;
 const rows:PageMark[]=[{key:`native:${a.id}`,id:a.id,rank:0,kind:'native',native:a,width:100,height:100},{key:`imported:${b.id}`,id:b.id,rank:0,kind:'imported',imported:b,scope,width:100,height:100},{key:`native:${c.id}`,id:c.id,rank:1024,kind:'native',native:c,width:100,height:100}];renderHook(()=>usePageMarkRecords(wid,'floor:0','fixture',rows));expect((await runSelectedMarkCommand([{...base[0]!,data:{width:100,height:100,native:[c]}}],{type:'arrange',direction:'sendToBack'})).ok).toBe(false);expect(mocks.commit).not.toHaveBeenCalled();
});

import {parsePersistedImportedPdfAnnotationEdit} from '@/lib/imported-pdf-annotation-edit-contract';
import {applyImportedPdfAnnotationEdits} from '../pdf-imported-annotation-edits';
import {selectedMarkStyle} from './selected-mark-style';
it('copies original fill and opacity into strict reload-compatible readback without extending origin metadata',async()=>{
 const selected=hosts()[1]!,annotation=selected.data!.imported!.annotations[0]!;annotation.sourceOpacity=.6;annotation.metadata.fillColor='#cce6ff';await runSelectedMarkCommand([selected],{type:'duplicate'});const proposal=mocks.commit.mock.calls[0]![0].groups[0].edits[0];expect(proposal.style.opacity).toBe(.6);expect(proposal.copyOrigin.annotation.metadata.fillColor).toBe('#cce6ff');expect(proposal.copyOrigin.annotation.metadata).not.toHaveProperty('sourceOpacity');
 const persisted=parsePersistedImportedPdfAnnotationEdit({...proposal,revision:1,updatedAt:'2026-10-25T00:00:00Z'});expect(persisted).not.toBeNull();const reloaded=applyImportedPdfAnnotationEdits([], [persisted!],100,100);expect(selectedMarkStyle([{...selected,data:{...selected.data!,imported:{...selected.data!.imported!,annotations:reloaded}}}])).toMatchObject({opacity:.6,shapeStyle:{fillColor:'#cce6ff'}});
});
it('does not convert an untouched default-opacity copy into a paint override',async()=>{await runSelectedMarkCommand([hosts()[1]!],{type:'duplicate'});expect(mocks.commit.mock.calls[0]![0].groups[0].edits[0].style).not.toHaveProperty('opacity');});
it('persists selected imported font fields separately from border paint and restores original AP style on Undo',async()=>{
 const selected=hosts()[1]!,mark=selected.data!.imported!.annotations[0]!;Object.assign(mark,{subtype:'FreeText',contents:'Two lines\nSecond',sourceText:{value:'Two lines\nSecond',fontSizePx:16,fontFamily:'Helvetica',color:'#102030'},width:80,height:60});
 expect(await runSelectedMarkCommand([selected],{type:'text',patch:{fontSizePx:24,format:{fontFamily:'Times New Roman',bold:true,underline:true}}})).toEqual({ok:true});
 const edit=mocks.commit.mock.calls[0]![0].groups[0].edits[0];expect(edit.style.text).toEqual({fontSizePx:24,fontFamily:'Times New Roman',bold:true,underline:true});expect(edit.style.widthPx).toBeUndefined();
 expect(mocks.history.mock.calls[0]![0].undo.selectedGroups[0].edits[0].style).toBeUndefined();
});
it('leaves selected text markup fixed while moving another selected mark in one command',async()=>{
 const selected=hosts(),native=selected[0]!.data!.native![0]!;native.stroke=buildTextMarkupStroke({kind:'highlight',text:'Selected',quads:[[{xPct:.1,yPct:.1},{xPct:.3,yPct:.1},{xPct:.1,yPct:.2},{xPct:.3,yPct:.2}]]});
 expect(await runSelectedMarkCommand(selected,{type:'transform',transform:{kind:'move',dx:5,dy:6}})).toEqual({ok:true});expect(mocks.commit.mock.calls[0]![0].operations).toEqual([]);expect(mocks.commit.mock.calls[0]![0].groups[0].edits[0].box.leftPct).toBe(.35);
});
import {textBoxPoints} from '../stroke-layer/text-box-geometry';
import {buildTextMarkupStroke} from '../text-markup/text-markup-model';
it('applies floating box paint to matching roles in native and imported text with one reversible save',async()=>{
 const selected=hosts(),native=selected[0]!.data!.native![0]!,imported=selected[1]!.data!.imported!.annotations[0]!;
 const points=textBoxPoints({x:10,y:10,width:70,height:50,angle:0},100,100);native.stroke.points=points;native.stroke.geometry={type:'centerline',segments:[points]};
 native.stroke.text={kind:'text',value:'Native text',fontSizePx:24,format:{borderColor:'#0000ff',borderWidth:2,fillColor:'transparent'}};
 imported.subtype='FreeText';imported.contents='Imported text';imported.sourceText={value:'Imported text',fontSizePx:24,color:'#000000'};
 const patch={color:'#ff0000',widthPx:8,opacity:.3,fillColor:'#00ff00',fillOpacity:.4};
 expect(await runSelectedMarkCommand(selected,{type:'paint',patch,...{paintRole:'box' as const}})).toEqual({ok:true});
 const input=mocks.commit.mock.calls[0]![0],stroke=input.operations[0].stroke,style=input.groups[0].edits[0].style;
 expect(mocks.commit).toHaveBeenCalledTimes(1);expect(stroke.color).toBe('#000000');expect(stroke.opacity).toBe(1);expect(stroke.text.fontSizePx).toBe(24);expect(stroke.text.format).toMatchObject({borderColor:'#ff0000',borderWidth:8,borderOpacity:.3,fillColor:'#00ff00',fillOpacity:.4});
 expect(style).toMatchObject({color:'#ff0000',widthPx:8,borderOpacity:.3,fillColor:'#00ff00',fillOpacity:.4});expect(style.opacity).toBeUndefined();expect(style.text).toBeUndefined();
 const history=mocks.history.mock.calls[0]![0];expect(history.undo.changes[0].operation.stroke.text.format.borderColor).toBe('#0000ff');expect(history.undo.selectedGroups[0].edits[0].style).toBeUndefined();
});
it('keeps the rotated text origin when imported text height reflows',async()=>{
 const selected=hosts()[1]!,mark=selected.data!.imported!.annotations[0]!;Object.assign(mark,{subtype:'FreeText',contents:'Text',sourceText:{value:'Text',fontSizePx:16},left:300,top:300,width:120,height:40,rotation:90});
 selected.data!.width=1000;selected.data!.height=1000;selected.data!.imported!.width=1000;selected.data!.imported!.height=1000;
 expect(await runSelectedMarkCommand([selected],{type:'text',patch:{value:'First\nSecond\nThird'}})).toEqual({ok:true});
 const box=mocks.commit.mock.calls[0]![0].groups[0].edits[0].box,dh=box.heightPct*1000-40;
 expect(box.leftPct*1000).toBeCloseTo(300-dh/2);expect(box.topPct*1000).toBeCloseTo(300-dh/2);
 expect(mocks.history.mock.calls[0]![0].undo.selectedGroups[0].edits[0].box).toMatchObject({leftPct:.3,topPct:.3,heightPct:.04});
});

import {copySelectedMarks,pasteSelectedMarks} from './selected-mark-clipboard';
import {usePageMarkDestination} from './page-mark-stack';
it('keeps intrinsic rotation out of duplicate, cross-page paste, and Undo/Redo payloads',async()=>{
 const host=hosts()[1]!,mark=host.data!.imported!.annotations[0]!;Object.assign(mark,{subtype:'FreeText',rotation:120,sourceTextFrame:{rotation:90,width:20,height:20,paintBounds:{left:0,top:0,width:1,height:1}}});
 expect(await runSelectedMarkCommand([host],{type:'duplicate'})).toEqual({ok:true});let edit=mocks.commit.mock.calls.at(-1)![0].groups[0].edits[0];expect(edit.rotationDeg).toBe(30);expect(edit.copyOrigin.annotation).not.toHaveProperty('sourceTextFrame');
 const history=mocks.history.mock.calls.at(-1)![0];expect(history.undo.selectedGroups[0].edits[0].rotationDeg).toBe(30);expect(history.redo.selectedGroups[0].edits[0].rotationDeg).toBe(30);
 const replay=renderHook(()=>useAnnotationHistoryActions({walkthroughId:wid,setAnnotationPatch:vi.fn(),markAnnotationDeleted:vi.fn(),restoreAnnotationDeleted:vi.fn()}));const undone=await act(()=>replay.result.current('undo',history));expect(undone.ok).toBe(true);expect(mocks.commit.mock.calls.at(-1)![0].groups[0].edits[0].rotationDeg).toBe(30);if(!undone.ok||!undone.command)throw new Error('Undo failed');await act(()=>replay.result.current('redo',undone.command!));expect(mocks.commit.mock.calls.at(-1)![0].groups[0].edits[0].rotationDeg).toBe(30);
 const scope={...host.data!.imported!.scope,pageIndex:1};renderHook(()=>usePageMarkDestination(wid,'floor:1',{width:200,height:160,scope}));copySelectedMarks([host]);
 vi.stubGlobal('CSS',{escape:(value:string)=>value});expect(await pasteSelectedMarks({walkthroughId:wid,pageKey:'floor:1',inPlace:true})).toEqual({ok:true});vi.unstubAllGlobals();edit=mocks.commit.mock.calls.at(-1)![0].groups[0].edits[0];expect(edit.rotationDeg).toBe(30);expect(edit.copyOrigin.sourcePageIndex).toBe(0);expect(edit.box.widthPct*200).toBeCloseTo(20);
});
function importedMarkupHost(){const host=hosts()[1]!,mark=host.data!.imported!.annotations[0]!;Object.assign(mark,{subtype:'Highlight',contents:'Comment never quote',sourceBox:{left:30,top:30,width:20,height:20},sourceMarkupSize:{width:100,height:100},sourceOpacity:.35,sourceMarkup:{kind:'highlight',text:'Real quote',overlapMode:'layered',quads:[[{xPct:.3,yPct:.3},{xPct:.5,yPct:.3},{xPct:.3,yPct:.5},{xPct:.5,yPct:.5}]]}});return host;}
it('retains the imported mark when adding another markup type and makes one reversible native create',async()=>{
 const host=importedMarkupHost();expect(await runSelectedMarkCommand([host],{type:'markup',command:{kind:'underline'},records:[],paint:{color:'#ff0000',opacity:100},overlapMode:'layered'})).toEqual({ok:true});
 const input=mocks.commit.mock.calls[0]![0];expect(input.groups).toEqual([]);expect(input.operations).toHaveLength(1);expect(input.operations[0].stroke.textMarkup).toMatchObject({kind:'underline',text:'Real quote'});expect(mocks.history.mock.calls[0]![0].undo.changes[0].operation).toMatchObject({type:'delete',annotationId:input.operations[0].annotationId});
});
it('converts imported paint/blend atomically and one Undo restores the AP id while deleting the counterpart',async()=>{
 const host=importedMarkupHost();await runSelectedMarkCommand([host],{type:'markup',command:{kind:'highlight',overlapMode:'uniform'},records:[],paint:{color:'#ffff00',opacity:100},overlapMode:'layered'});
 const input=mocks.commit.mock.calls[0]![0],history=mocks.history.mock.calls[0]![0];expect(input.operations).toHaveLength(1);expect(input.operations[0].stroke).toMatchObject({opacity:.35,textMarkup:{kind:'highlight',overlapMode:'uniform',text:'Real quote'}});expect(input.groups[0].edits[0]).toMatchObject({sourceId:'12R',hidden:true,expectedRevision:0});expect(history.undo.selectedGroups[0].edits[0]).toMatchObject({sourceId:'12R',hidden:false,expectedRevision:1});expect(history.undo.changes[0].operation).toMatchObject({type:'delete',annotationId:input.operations[0].annotationId});expect(history.redo.changes[0].operation).toMatchObject({type:'restore',annotationId:input.operations[0].annotationId});
});
it('removes only the requested imported type while preserving another native type at the same quads',async()=>{
 const host=importedMarkupHost(),native={...hosts()[0]!.data!.native![0]!,stroke:buildTextMarkupStroke({...host.data!.imported!.annotations[0]!.sourceMarkup!,text:'Real quote',kind:'underline'})};
 await runSelectedMarkCommand([host],{type:'markup',command:{kind:'highlight'},records:[native],paint:{color:'#ffff00',opacity:35},overlapMode:'layered'});const input=mocks.commit.mock.calls[0]![0];expect(input.operations).toEqual([]);expect(input.groups[0].edits[0].hidden).toBe(true);
});
it('does not publish an imported-to-native conversion when CAS rejects it',async()=>{mocks.commit.mockResolvedValue({ok:false,reason:'Revision changed'});expect(await runSelectedMarkCommand([importedMarkupHost()],{type:'markup',command:{kind:'highlight',paint:{color:'#ff0000',opacity:50}},records:[],paint:{color:'#ffff00',opacity:35},overlapMode:'layered'})).toEqual({ok:false,reason:'Revision changed'});expect(mocks.history).not.toHaveBeenCalled();expect(mocks.confirmed).not.toHaveBeenCalled();});
it.each(['reject','return'])('retries an uncertain imported markup create with the same transaction and native id (%s)',async mode=>{
 const selected=[importedMarkupHost()],command={type:'markup' as const,command:{kind:'underline' as const},records:[],paint:{color:'#ff0000',opacity:100},overlapMode:'layered' as const};if(mode==='reject')mocks.commit.mockRejectedValueOnce(new Error('Lost response'));else mocks.commit.mockResolvedValueOnce({ok:false,reason:'Could not save selection. Try again.'});
 expect((await runSelectedMarkCommand(selected,command)).ok).toBe(false);expect((await runSelectedMarkCommand(selected,command)).ok).toBe(true);
 expect(mocks.commit.mock.calls[0]![0]).toEqual(mocks.commit.mock.calls[1]![0]);expect(mocks.history).toHaveBeenCalledTimes(1);
});
it('holds imported markup geometry fixed in a mixed transform and still permits duplicate placement',async()=>{
 const host=importedMarkupHost(),native=hosts()[0]!;await runSelectedMarkCommand([native,host],{type:'transform',transform:{kind:'move',dx:4,dy:6}});expect(mocks.commit.mock.calls[0]![0].groups).toEqual([]);expect(mocks.commit.mock.calls[0]![0].operations).toHaveLength(1);
 expect((await runSelectedMarkCommand([host],{type:'transform',transform:{kind:'move',dx:4,dy:6}})).ok).toBe(false);await runSelectedMarkCommand([host],{type:'duplicate'});expect(mocks.commit.mock.calls[1]![0].groups).toEqual([]);expect(mocks.commit.mock.calls[1]![0].operations[0].stroke.textMarkup.quads[0][0].xPct).toBe(.46);expect(mocks.commit.mock.calls[1]![0].operations[0].stroke.textMarkup.text).toBe('Real quote');
});
import {PDFDocument,PDFArray,PDFDict,PDFName} from 'pdf-lib';
import {mapSourceAnnotation} from '@/lib/pdf-export/annotation-mapping';
import {bakeAnnotationsIntoPdf} from '@/lib/pdf-export/bake-annotations';
it.each(['highlight','link'] as const)('pastes imported %s across page sizes as one native copy and exports its authoritative quads',async kind=>{
 const host=importedMarkupHost(),source=host.data!.imported!.annotations[0]!,scope={...host.data!.imported!.scope,pageIndex:1};source.subtype=kind==='link'?'Link':'Highlight';source.sourceMarkup={...source.sourceMarkup!,kind,...(kind==='link'?{url:'https://example.com/source'}:{})};
 renderHook(()=>usePageMarkDestination(wid,'floor:1',{scope,width:200,height:100}));vi.stubGlobal('CSS',{escape:(s:string)=>s});
 try{copySelectedMarks([host]);expect(await pasteSelectedMarks({walkthroughId:wid,pageKey:'floor:1',inPlace:true})).toEqual({ok:true});const input=mocks.commit.mock.calls[0]![0],operation=input.operations[0];expect(input.groups).toEqual([]);expect(input.operations).toHaveLength(1);expect(operation.pageIndex).toBe(1);expect(operation.stroke.textMarkup).toMatchObject({kind,text:'Real quote',quads:[[{xPct:.15,yPct:.3},{xPct:.25,yPct:.3},{xPct:.15,yPct:.5},{xPct:.25,yPct:.5}]]});expect(operation.stroke.opacity).toBe(.35);expect(source.hidden).toBeUndefined();expect(source.id).toBe('12R');
 const doc=await PDFDocument.create();doc.addPage([100,100]);doc.addPage([200,100]);const bytes=await bakeAnnotationsIntoPdf(await doc.save(),{2:mapSourceAnnotation({id:operation.annotationId,kind:'pen',stroke:operation.stroke})}) as Uint8Array,reopened=await PDFDocument.load(bytes),annotation=reopened.context.lookup((reopened.getPage(1).node.lookup(PDFName.of('Annots')) as PDFArray).get(0)) as PDFDict;expect(annotation.lookup(PDFName.of('Subtype'))?.toString()).toBe(kind==='link'?'/Link':'/Highlight');expect(annotation.lookup(PDFName.of('QuadPoints'))?.toString()).toBe('[ 30 70 50 70 30 50 50 50 ]');expect(mocks.history.mock.calls[0]![0].undo.changes[0].operation.annotationId).toBe(operation.annotationId);
 }finally{vi.unstubAllGlobals();}
});
