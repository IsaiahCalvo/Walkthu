// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { PageActionsProvider } from "../page-actions-context";
import { annotationClipboardStore } from "./annotation-clipboard";
import { useAnnotationEditingCommands } from "./use-annotation-editing-commands";
const points=[{xPct:.2,yPct:.3},{xPct:.4,yPct:.5}];
const stroke: AnnotationRecord={id:"stroke",walkthrough_id:"walk",floor_id:"floor",pageIndex:0,kind:"pen",updated_at:"now",stroke:{points,geometry:{type:"centerline",segments:[points]},color:"#123456",opacity:1,widthPx:3}};
const createCopies=vi.fn<(copies:Array<{floorId:string;pageIndex:number;kind:"pen"|"highlighter";stroke:AnnotationRecord["stroke"]}>)=>Promise<AnnotationRecord[]|null>>();
const mutate=vi.fn();
const removers:Array<()=>void>=[];
beforeEach(()=>{
  vi.stubGlobal("CSS",{escape:(value:string)=>value});
  vi.stubGlobal("PointerEvent",class extends MouseEvent {});
  createCopies.mockReset(); mutate.mockReset();
  createCopies.mockResolvedValue([{...stroke,id:"copy"}]);
});
afterEach(()=>{cleanup();act(()=>annotationClipboardStore.set(null));removers.splice(0).forEach(remove=>remove());vi.unstubAllGlobals();});
function Commands({busy=false,empty=false,picked=false}:{busy?:boolean;empty?:boolean;picked?:boolean}) {
  const menu=useAnnotationEditingCommands({walkthroughId:"walk",enabled:true,busy,activeTool:"select",annotationsByPage:empty?{}:{"floor:0":[stroke,{...stroke,id:"stroke-two"}],"other:0":[{...stroke,id:"other-stroke"}]},selectedIds:new Set(picked?["stroke"]:[]),mutate,createCopies});
  return <>{menu}</>;
}
function setup(empty=false,picked=false) {
  render(<PageActionsProvider entries={[{key:"floor:0",floorId:"floor",assetId:"asset",pageIndex:0,sheetNumber:1,title:"Sheet 1",nodeCount:0,thumbnailHint:"PDF",assetFormat:"pdf",signedUrl:"/sample.pdf"}]} pending={false} enabled onAction={vi.fn(async()=>true)} onOrderChange={vi.fn(async()=>true)}>
    <div data-testid="walkthrough-viewer" data-walkthrough-id="walk" data-viewer-active="true"><div data-page-key="floor:0" data-testid="page"><svg data-stroke-layer-page="floor:0"><g data-poly-selection="poly"><circle data-testid="vertex" data-poly-vertex-index="0"/></g></svg><div data-pdf-imported-annotation-id="imported-one"/><div data-pdf-imported-annotation-id="imported-one"/></div>
    <div data-page-key="other:0"><div data-pdf-imported-annotation-id="other-imported"/></div>
    <Commands empty={empty} picked={picked}/></div>
  </PageActionsProvider>);
  const svg=document.querySelector("svg")!;
  vi.spyOn(svg,"getBoundingClientRect").mockReturnValue({left:0,top:0,right:1000,bottom:1000,width:1000,height:1000,x:0,y:0,toJSON:()=>({})});
  Object.defineProperties(svg,{clientWidth:{value:1000},clientHeight:{value:1000}});
  return screen.getByTestId("page");
}
function setClipboard(cut=false){act(()=>annotationClipboardStore.set({annotations:[stroke],width:1000,height:1000,cut}));}
describe("canvas annotation commands",()=>{
  it("keeps the annotation menu when a selected resize handle is right-clicked",()=>{
    const selected=vi.fn();
    removers.push(addWalkthroughEventListener("walkthrough.annotations.selection.changed",event=>selected(event.detail)));
    const page=setup(false,true);selected.mockClear();
    const frame=document.createElement("div");frame.setAttribute("data-selected-mark-union","");frame.setAttribute("data-stroke-selection","stroke");page.append(frame);
    fireEvent.contextMenu(frame,{clientX:200,clientY:300});
    expect(screen.queryByRole("menuitem",{name:"Select all on page"})).toBeNull();
    expect(screen.getByRole("menuitem",{name:"Copy"})).toBeTruthy();
    expect(selected).not.toHaveBeenCalled();
  });
  it("leaves Delete and Backspace to a focused polygon corner",()=>{
    setup(false,true);
    screen.getByTestId("vertex").setAttribute("data-poly-vertex-focused","true");
    fireEvent.keyDown(window,{key:"Delete"});
    fireEvent.keyDown(window,{key:"Backspace"});
    expect(mutate).not.toHaveBeenCalled();
  });
  it("leaves the vertex menu owned by the polygon controls",()=>{
    const selected=vi.fn();
    removers.push(addWalkthroughEventListener("walkthrough.annotations.selection.changed",event=>selected(event.detail)));
    setup();selected.mockClear();
    fireEvent.contextMenu(screen.getByTestId("vertex"),{clientX:200,clientY:300});
    expect(screen.queryByRole("menuitem",{name:"Select all on page"})).toBeNull();
    expect(selected).not.toHaveBeenCalled();
  });
  it("selects all strokes and unique imported PDF annotations only on the clicked page",()=>{
    const selected=vi.fn(), imported=vi.fn();
    removers.push(addWalkthroughEventListener("walkthrough.annotations.selection.changed",event=>selected(event.detail)));
    removers.push(addWalkthroughEventListener("walkthrough.pdfAnnotations.selection.changed",event=>imported(event.detail)));
    const page=setup();
    fireEvent.contextMenu(page,{clientX:800,clientY:800});
    selected.mockClear(); imported.mockClear();
    fireEvent.click(screen.getByRole("menuitem",{name:"Select all on page"}));
    expect(selected).toHaveBeenCalledWith(expect.objectContaining({walkthroughId:"walk",annotationIds:["stroke","stroke-two"]}));
    expect(imported).toHaveBeenCalledWith(expect.objectContaining({walkthroughId:"walk",pageKey:"floor:0",annotationIds:["imported-one"]}));
    expect(createCopies).not.toHaveBeenCalled();
    expect(mutate).not.toHaveBeenCalled();
  });
  it("opens the canvas menu and pastes into a page with no saved annotation bucket",async()=>{
    const page=setup(true);setClipboard();
    fireEvent.contextMenu(page,{clientX:800,clientY:800});
    expect(screen.getByRole("menuitem",{name:"Select all on page"})).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem",{name:"Paste in place"}));
    await waitFor(()=>expect(createCopies).toHaveBeenCalledOnce());
    expect(createCopies.mock.calls[0]![0][0]!.stroke.points).toEqual(points);
  });
  it("pastes at original positions through the existing create-copies command and clears a cut clipboard only on success",async()=>{
    const page=setup();setClipboard(true);
    fireEvent.contextMenu(page,{clientX:800,clientY:800});
    fireEvent.click(screen.getByRole("menuitem",{name:"Paste in place"}));
    await waitFor(()=>expect(createCopies).toHaveBeenCalledOnce());
    const copies=createCopies.mock.calls[0]![0];
    expect(copies[0]).toMatchObject({floorId:"floor",pageIndex:0,kind:"pen",stroke:{points,color:"#123456",widthPx:3}});
    expect(copies[0]!.stroke.geometry).toEqual(stroke.stroke.geometry);
    expect(copies[0]!.stroke.order).toBe(2048);
    expect(annotationClipboardStore.getSnapshot()).toBeNull();
    expect(mutate).not.toHaveBeenCalled();
  });
  it("keeps pointer Paste through the keyboard while the source canvas menu offers Paste in place",async()=>{
    const page=setup();setClipboard(true);
    createCopies.mockResolvedValueOnce(null);
    fireEvent.contextMenu(page,{clientX:800,clientY:800});
    fireEvent.click(screen.getByRole("menuitem",{name:"Paste in place"}));
    await waitFor(()=>expect(createCopies).toHaveBeenCalledOnce());
    expect(annotationClipboardStore.getSnapshot()?.cut).toBe(true);
    fireEvent.contextMenu(page,{clientX:800,clientY:800});
    fireEvent.keyDown(window,{key:"Escape"});
    fireEvent.pointerMove(page,{clientX:800,clientY:800});
    fireEvent.keyDown(window,{key:"v",ctrlKey:true});
    await waitFor(()=>expect(createCopies).toHaveBeenCalledTimes(2));
    expect(createCopies.mock.calls[1]![0][0]!.stroke.points[0]!.xPct).toBeCloseTo(.7);
    expect(createCopies.mock.calls[1]![0][0]!.stroke.points[0]!.yPct).toBeCloseTo(.7);
  });
});
