// @vitest-environment jsdom
import {render,fireEvent,cleanup,act,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {useEffect,useRef} from "react";
import {useSurveyPanTextSelection} from "./use-survey-pan-text-selection";
import {PdfImportedAnnotationOverlay} from "./pdf-imported-annotation-overlay";
import {usePdfImportedAnnotations,type PdfAnnotationPage} from "./use-pdf-imported-annotations";
import {StrokeLayer} from "./stroke-layer/stroke-layer";
import {ViewerActiveStateProvider} from "./viewer-active-state";
import type {AnnotationRecord} from "@/lib/walkthroughs";
import {usePanDrag} from "./use-pan-drag";
function Surface({onPan}:{onPan:(x:number,y:number)=>void}) {
  const ref=useRef<HTMLDivElement>(null);
  usePanDrag(ref,true,onPan);
  return <div ref={ref} data-pan-text="on"><div className="pdfjsTextLayer is-pan-text"><span>Selectable PDF text</span></div></div>;
}
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.useRealTimers();vi.unstubAllGlobals()});
it("lets native PDF text selection own a Pan press after its hover wait",()=>{
  const onPan=vi.fn();
  const {getByText}=render(<Surface onPan={onPan}/>);
  const text=getByText("Selectable PDF text");
  const down=new Event("pointerdown",{bubbles:true,cancelable:true});
  Object.assign(down,{button:0,pointerId:1,pointerType:"mouse",clientX:10,clientY:10});
  act(()=>text.dispatchEvent(down));
  const move=new Event("pointermove",{bubbles:true});
  Object.assign(move,{pointerId:1,clientX:100,clientY:100});
  fireEvent(window,move);
  expect(down.defaultPrevented).toBe(false);
  expect(onPan).not.toHaveBeenCalled();
});

function HoverSurface() {
  const ref=useRef<HTMLDivElement>(null);
  useSurveyPanTextSelection({viewportRef:ref,enabled:true});
  return <div ref={ref} data-testid="pan-surface"><div className="pdfjsTextLayer is-pan-text"><span>PDF hover text</span></div></div>;
}
it("waits for a resting mouse before switching Pan to native text selection",()=>{
  vi.useFakeTimers();
  const {getByText,getByTestId}=render(<HoverSurface/>);
  const move=new Event("pointermove",{bubbles:true});
  Object.assign(move,{buttons:0,pointerType:"mouse",clientX:10,clientY:10});
  act(()=>getByText("PDF hover text").dispatchEvent(move));
  expect(getByTestId("pan-surface").dataset.panText).toBeUndefined();
  act(()=>vi.advanceTimersByTime(200));
  expect(getByTestId("pan-surface").dataset.panText).toBe("on");
});

it("keeps Pan text selectable through the full native drag",()=>{
  vi.useFakeTimers();
  const {getByText,getByTestId}=render(<HoverSurface/>);
  const text=getByText("PDF hover text");
  const send=(type:string,buttons:number,x:number)=>{const event=new Event(type,{bubbles:true});Object.assign(event,{buttons,button:0,pointerType:"mouse",clientX:x,clientY:10});act(()=>text.dispatchEvent(event));};
  send("pointermove",0,10);act(()=>vi.advanceTimersByTime(200));
  send("pointerdown",1,10);send("pointermove",1,80);
  expect(getByTestId("pan-surface").dataset.panText).toBe("on");
  send("pointerup",0,80);
});

vi.mock("@/app/actions/annotation-actions", () => ({ createAnnotationAction: vi.fn(), mutateSavedAnnotationsAction: vi.fn() }));
const markPoints = [{xPct:.1,yPct:.1},{xPct:.3,yPct:.1},{xPct:.3,yPct:.3},{xPct:.1,yPct:.3},{xPct:.1,yPct:.1}];
const panMark: AnnotationRecord = { id:"11111111-1111-4111-8111-111111111111", walkthrough_id:"pan-test",floor_id:"floor-1",pageIndex:0,kind:"pen",revision:1,updated_at:"2026-10-24T00:00:00Z",stroke:{points:markPoints,geometry:{type:"centerline",segments:[markPoints]},shape:{kind:"rect"},color:"#000000",opacity:1,widthPx:2} };
function MarkSurface({marks=[panMark],onPan=()=>{}}:{marks?:AnnotationRecord[];onPan?:(x:number,y:number)=>void}) {
  const ref=useRef<HTMLDivElement>(null);
  useSurveyPanTextSelection({viewportRef:ref,enabled:true});
  usePanDrag(ref,true,onPan);
  return <ViewerActiveStateProvider value={{walkthroughId:"pan-test",isActive:true}}><div ref={ref} data-testid="marked-pan-surface">
    <div data-page-key="floor-1:0"><div className="pdfjsTextLayer is-pan-text"><span>Real page text under saved mark</span></div></div>
    <StrokeLayer walkthroughId="pan-test" floors={[{id:"floor-1",name:"Floor 1",level_index:0,active_asset_id:null,floor_assets:[]}]} pageCount={{"floor-1":1}} activeTool="pan" annotationsByPage={{"floor-1:0":marks}} />
  </div></ViewerActiveStateProvider>;
}
function setupRealPageGeometry() {
  vi.spyOn(console,"log").mockImplementation(()=>{});
  vi.stubGlobal("fetch",vi.fn(()=>new Promise(()=>{})));
  vi.stubGlobal("ResizeObserver",class {observe(){} disconnect(){}});
  vi.stubGlobal("IntersectionObserver",class {
    constructor(private callback:IntersectionObserverCallback){}
    observe(target:Element){this.callback([{isIntersecting:true,target} as IntersectionObserverEntry],this as unknown as IntersectionObserver)}
    disconnect(){}
  });
  vi.stubGlobal("CSS",{escape:(value:string)=>value});
  vi.spyOn(Element.prototype,"getBoundingClientRect").mockReturnValue({left:0,top:0,right:1000,bottom:500,width:1000,height:500,x:0,y:0,toJSON:()=>({})});
}
function hoverAt(target:Element,x:number,y:number) {
  const event=new Event("pointermove",{bubbles:true});
  Object.assign(event,{buttons:0,pointerType:"mouse",clientX:x,clientY:y});
  act(()=>target.dispatchEvent(event));
}
it("keeps saved-mark interiors above PDF text for hover and Pan presses",async()=>{
  setupRealPageGeometry();
  const view=render(<MarkSurface/>);
  await waitFor(()=>expect(document.querySelector('[data-annotation-id="'+panMark.id+'"]')).not.toBeNull());
  vi.useFakeTimers();
  const text=view.getByText("Real page text under saved mark"),surface=view.getByTestId("marked-pan-surface");
  hoverAt(text,150,75);
  act(()=>vi.advanceTimersByTime(200));
  expect(surface.dataset.panText).toBeUndefined();
  hoverAt(text,450,75);
  act(()=>vi.advanceTimersByTime(199));
  expect(surface.dataset.panText).toBeUndefined();
  act(()=>vi.advanceTimersByTime(1));
  expect(surface.dataset.panText).toBe("on");
  const down=new Event("pointerdown",{bubbles:true,cancelable:true});
  Object.assign(down,{button:0,pointerId:11,pointerType:"mouse",clientX:150,clientY:75});
  act(()=>text.dispatchEvent(down));
  expect(down.defaultPrevented).toBe(true);
  expect(surface.dataset.panText).toBeUndefined();
});
it("rechecks actual saved mark geometry when the 200ms timer fires without an event target",async()=>{
  setupRealPageGeometry();
  let resolveFetch!: (value: Response) => void;
  vi.stubGlobal("fetch",vi.fn(()=>new Promise<Response>(resolve=>{resolveFetch=resolve})));
  const view=render(<MarkSurface marks={[]}/>);
  await waitFor(()=>expect(document.querySelector('[data-stroke-layer-page="floor-1:0"]')).not.toBeNull());
  vi.useFakeTimers();
  hoverAt(view.getByText("Real page text under saved mark"),150,75);
  act(()=>vi.advanceTimersByTime(100));
  await act(async()=>resolveFetch(new Response(JSON.stringify({annotations:[panMark]}),{status:200})));
  expect(document.querySelector('[data-annotation-id="'+panMark.id+'"]')).not.toBeNull();
  act(()=>vi.advanceTimersByTime(100));
  expect(view.getByTestId("marked-pan-surface").dataset.panText).toBeUndefined();
});

vi.mock("@/app/actions/imported-pdf-annotation-actions",()=>({commitImportedPdfAnnotationEditsAction:vi.fn()}));
const importedPanPage:PdfAnnotationPage={
  getAnnotations:async()=>[{id:"imported-pan-ink",subtype:"Ink",rect:[100,50,300,150],inkLists:[[100,75,300,75]],borderStyle:{width:6}}],
  getViewport:()=>({width:1000,height:500,convertToViewportRectangle:(rect:number[])=>rect,convertToViewportPoint:(x:number,y:number)=>[x,y]}),
  getOperatorList:async()=>({fnArray:[],argsArray:[]}),
  render:()=>({promise:Promise.resolve(),cancel:()=>{}}),
};
function ImportedMarkSurface() {
  const ref=useRef<HTMLDivElement>(null);
  useSurveyPanTextSelection({viewportRef:ref,enabled:true});
  usePanDrag(ref,true,()=>{});
  const imported=usePdfImportedAnnotations({floorId:"floor-1",pageIndex:0,pageKey:"floor-1:0",viewportScale:1,retainAnnotationAppearances:false});
  const {loadAnnotations}=imported;
  useEffect(()=>{void loadAnnotations(importedPanPage)},[loadAnnotations]);
  return <ViewerActiveStateProvider value={{walkthroughId:"pan-test",isActive:true}}><div ref={ref} data-testid="imported-pan-surface"><div data-page-key="floor-1:0">
    <div className="pdfjsTextLayer is-pan-text"><span>PDF text below imported markup</span></div>
    <PdfImportedAnnotationOverlay width={1000} height={500} userScale={1} pageKey="floor-1:0" activeTool="pan" annotations={imported.annotations} onAnnotationsChange={imported.setAnnotations}/>
  </div></div></ViewerActiveStateProvider>;
}
it("resolves real loaded imported PDF ink through the noninteractive overlay, without blocking ink gaps",async()=>{
  setupRealPageGeometry();
  const view=render(<ImportedMarkSurface/>);
  await waitFor(()=>expect(document.querySelector('[data-pdf-imported-annotation-id="imported-pan-ink"]')).not.toBeNull());
  vi.useFakeTimers();
  const text=view.getByText("PDF text below imported markup"),surface=view.getByTestId("imported-pan-surface");
  hoverAt(text,150,75);
  act(()=>vi.advanceTimersByTime(200));
  expect(surface.dataset.panText).toBeUndefined();
  hoverAt(text,150,130);
  act(()=>vi.advanceTimersByTime(200));
  expect(surface.dataset.panText).toBe("on");
  const down=new Event("pointerdown",{bubbles:true,cancelable:true});
  Object.assign(down,{button:0,pointerId:12,pointerType:"mouse",clientX:150,clientY:75});
  act(()=>text.dispatchEvent(down));
  expect(down.defaultPrevented).toBe(true);
  expect(surface.dataset.panText).toBeUndefined();
});
