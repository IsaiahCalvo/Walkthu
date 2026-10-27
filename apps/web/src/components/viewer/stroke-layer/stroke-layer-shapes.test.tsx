// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { StrokeLayer } from "./stroke-layer";

const createAnnotationAction = vi.fn();
const mutateSavedAnnotationsAction = vi.fn();
vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: (...args: unknown[]) => createAnnotationAction(...args),
  mutateSavedAnnotationsAction: (...args: unknown[]) => mutateSavedAnnotationsAction(...args),
}));

describe("StrokeLayer shapes", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private callback: IntersectionObserverCallback) {}
        observe(target: Element) {
          this.callback(
            [{ isIntersecting: true, target } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
        }
        disconnect() {}
      },
    );
    vi.stubGlobal("CSS", { escape: (value: string) => value });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 1_000,
      bottom: 500,
      width: 1_000,
      height: 500,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    createAnnotationAction.mockResolvedValue({
      ok: true,
      annotation: {
        id: "11111111-1111-4111-8111-111111111111",
        walkthroughId: "walkthrough-1",
        floorId: "floor-1",
        pageIndex: 0,
        kind: "pen",
        stroke: {
          points: [
            { xPct: 0.1, yPct: 0.2 },
            { xPct: 0.8, yPct: 0.7 },
          ],
          geometry: {
            type: "centerline",
            segments: [[
              { xPct: 0.1, yPct: 0.2 },
              { xPct: 0.8, yPct: 0.7 },
            ]],
          },
          color: "#000000",
          opacity: 1,
          widthPx: 2,
        },
        revision: 1,
        updatedAt: "2026-07-14T00:00:00.000Z",
      },
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(["text-select", "select"] as const)("keeps a saved word-mark hit surface out of native text drags under %s", async activeTool => {
    render(<ViewerActiveStateProvider value={{walkthroughId:"walkthrough-1",isActive:true}}><div data-testid="viewer-viewport"><div data-page-key="floor-1:0"/><StrokeLayer walkthroughId="walkthrough-1" floors={[{id:"floor-1",name:"Floor 1",level_index:0,active_asset_id:null,floor_assets:[]}]} pageCount={{"floor-1":1}} activeTool={activeTool} annotationsByPage={{"floor-1:0":[{id:"word-mark",walkthrough_id:"walkthrough-1",floor_id:"floor-1",pageIndex:0,updated_at:"",kind:"pen",stroke:{points:[{xPct:.1,yPct:.2},{xPct:.4,yPct:.25}],color:"#ff0000",opacity:1,widthPx:2,textMarkup:{kind:"strikeout",text:"Sample",quads:[[{xPct:.1,yPct:.2},{xPct:.4,yPct:.2},{xPct:.1,yPct:.25},{xPct:.4,yPct:.25}]]}},revision:1}]}}/></div></ViewerActiveStateProvider>);
    await waitFor(()=>expect(document.querySelector('[data-annotation-id="word-mark"]')).toBeTruthy());
    expect(Boolean(document.querySelector('[data-stroke-hit-segment="word-mark:0"]'))).toBe(activeTool!=="text-select");
  });

  it("previews and persists a canonical arrow from the exact active viewer", async () => {
    render(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walkthrough-1", isActive: true }}
      >
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[
              {
                id: "floor-1",
                name: "Floor 1",
                level_index: 0,
                active_asset_id: null,
                floor_assets: [],
              },
            ]}
            pageCount={{ "floor-1": 1 }}
            activeTool="shape-arrow"
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>,
    );

    const svg = await waitFor(() => {
      const element = document.querySelector<SVGSVGElement>(
        '[data-stroke-layer-page="floor-1:0"]',
      );
      expect(element).not.toBeNull();
      return element!;
    });
    fireEvent.pointerDown(svg, { pointerId: 4, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(svg, { pointerId: 4, clientX: 800, clientY: 350 });
    expect(document.querySelector('[data-live-shape="shape-arrow"]')).not.toBeNull();
    fireEvent.pointerUp(svg, { pointerId: 4, clientX: 800, clientY: 350 });

    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const input = createAnnotationAction.mock.calls[0]![0];
    expect(input.kind).toBe("pen");
    expect(input.stroke.shape).toEqual({ kind: "arrow", arrowheadStyle:"solidTriangle",startArrowheadStyle:"none" });
    expect(input.stroke.geometry.type).toBe("centerline");
    expect(input.stroke.geometry.segments).toHaveLength(1);
    expect(input.stroke.points).toEqual(input.stroke.geometry.segments[0]);
  });

  it("keeps a new shape visible and saves it after pending Undo finishes",async()=>{
    createAnnotationAction.mockImplementation(async input=>({ok:true,annotation:{...input,id:crypto.randomUUID(),revision:1,updatedAt:'2026-10-26T00:00:00Z'}}));
    let finishUndo!:(value:unknown)=>void;
    mutateSavedAnnotationsAction.mockImplementation(()=>new Promise(resolve=>{finishUndo=resolve;}));
    render(<ViewerActiveStateProvider value={{walkthroughId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',isActive:true}}><div data-testid="viewer-viewport"><div data-page-key="floor-1:0"/><StrokeLayer walkthroughId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" floors={[{id:'floor-1',name:'Floor',level_index:0,active_asset_id:null,floor_assets:[]}]} pageCount={{'floor-1':1}} activeTool="shape-rect" annotationsByPage={{}}/></div></ViewerActiveStateProvider>);
    const svg=await waitFor(()=>{const node=document.querySelector('[data-stroke-layer-page]');expect(node).toBeTruthy();return node!;});
    fireEvent.pointerDown(svg,{pointerId:21,button:0,clientX:100,clientY:100});fireEvent.pointerUp(svg,{pointerId:21,button:0,clientX:300,clientY:200});
    await waitFor(()=>expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    await waitFor(()=>expect(document.querySelector('[data-annotation-id]')).toBeTruthy());
    fireEvent.keyDown(window,{key:'z',ctrlKey:true});
    await waitFor(()=>expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    fireEvent.pointerDown(svg,{pointerId:22,button:0,clientX:500,clientY:250});fireEvent.pointerUp(svg,{pointerId:22,button:0,clientX:700,clientY:350});
    expect(document.querySelector('[data-annotation-id^="optimistic-"]')).toBeTruthy();
    expect(createAnnotationAction).toHaveBeenCalledTimes(1);
    const op=mutateSavedAnnotationsAction.mock.calls[0]![0].operations[0];
    finishUndo({ok:true,annotations:[{id:op.annotationId,revision:2,deletedAt:'2026-10-26T00:00:00Z',updatedAt:'2026-10-26T00:00:00Z'}]});
    await waitFor(()=>expect(createAnnotationAction).toHaveBeenCalledTimes(2));
    await waitFor(()=>expect(document.querySelector('[data-annotation-id^="optimistic-"]')).toBeNull());
  });

  it('frames cloud crowns outside the raw box and keeps all eight resize handles',async()=>{
    const points=[{xPct:.2,yPct:.2},{xPct:.4,yPct:.2},{xPct:.4,yPct:.25},{xPct:.2,yPct:.25},{xPct:.2,yPct:.2}];
    const id='11111111-1111-4111-8111-111111111111';
    render(<ViewerActiveStateProvider value={{walkthroughId:'walkthrough-1',isActive:true}}><div data-testid="viewer-viewport"><div data-page-key="floor-1:0"/><StrokeLayer walkthroughId="walkthrough-1" floors={[{id:'floor-1',name:'Floor',level_index:0,active_asset_id:null,floor_assets:[]}]} pageCount={{'floor-1':1}} activeTool="select" annotationsByPage={{'floor-1:0':[{id,walkthrough_id:'walkthrough-1',floor_id:'floor-1',pageIndex:0,kind:'pen',revision:1,updated_at:'',stroke:{points,geometry:{type:'centerline',segments:[points]},color:'#000000',widthPx:3,opacity:1,lineStyle:'cloud',shape:{kind:'rect'}}}]}}/></div></ViewerActiveStateProvider>);
    const hit=await waitFor(()=>{const node=document.querySelector(`[data-stroke-hit-segment="${id}:0"]`);expect(node).toBeTruthy();return node!;});
    fireEvent.pointerDown(hit,{pointerId:6,button:0,clientX:200,clientY:100});fireEvent.pointerUp(hit,{pointerId:6,button:0,clientX:200,clientY:100});
    const overlay=document.querySelector('[data-selected-mark-union] .svg-selection-overlay')!;
    const handles=Array.from(overlay.querySelectorAll('[data-handle-hit-pad]')).map(e=>e.getAttribute('data-handle-hit-pad')).filter(id=>id!=='mtr');
    expect(handles).toHaveLength(8);
    const box=overlay.querySelector('[data-selection-frame]')??overlay.querySelector('rect[stroke-dasharray]');
    expect(Number(box?.getAttribute('x'))).toBeLessThan(200);
  });

  it("fails closed when the mounted viewer is not exact-active", async () => {
    render(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walkthrough-2", isActive: true }}
      >
        <div data-page-key="floor-1:0" />
        <StrokeLayer
          walkthroughId="walkthrough-1"
          floors={[
            {
              id: "floor-1",
              name: "Floor 1",
              level_index: 0,
              active_asset_id: null,
              floor_assets: [],
            },
          ]}
          pageCount={{ "floor-1": 1 }}
          activeTool="shape-rect"
          annotationsByPage={{}}
        />
      </ViewerActiveStateProvider>,
    );
    const svg = await waitFor(() =>
      document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]'),
    );
    fireEvent.pointerDown(svg!, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(svg!, { pointerId: 1, clientX: 300, clientY: 200 });
    expect(createAnnotationAction).not.toHaveBeenCalled();
  });

  it("creates typed text from the page and sends its box to storage", async () => {
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ "floor-1": 1 }}
            activeTool="text"
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>,
    );
    const svg = await waitFor(() =>
      document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]'),
    );
    fireEvent.pointerDown(svg!, { pointerId: 9, clientX: 180, clientY: 120 });
    fireEvent.pointerUp(svg!, { pointerId: 9, clientX: 180, clientY: 120 });
    const input = await screen.findByRole("textbox", { name: "Text annotation" });
    fireEvent.change(input, { target: { value: "Room 201" } });
    fireEvent.blur(input);

    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const payload = createAnnotationAction.mock.calls[0]![0].stroke;
    expect(payload.text).toEqual({ kind: "text", value: "Room 201", fontSizePx: 16 });
    expect(payload.geometry.segments[0]).toHaveLength(5);
  });

  it("deletes an existing text box when its contents are cleared", async () => {
    mutateSavedAnnotationsAction.mockImplementation(async input => ({ ok: true, mutationId: input.mutationId, annotations: input.operations.map((operation: { annotationId: string }) => ({ id: operation.annotationId, revision: 2, deletedAt: "2026-10-17T00:00:00Z", updatedAt: "2026-10-17T00:00:00Z" })) }));
    const points = [{ xPct: 0.1, yPct: 0.2 }, { xPct: 0.4, yPct: 0.2 }, { xPct: 0.4, yPct: 0.4 }, { xPct: 0.1, yPct: 0.4 }, { xPct: 0.1, yPct: 0.2 }];
    const id = "12121212-1212-4212-8212-121212121212";
    render(<ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
      <div data-testid="viewer-viewport"><div data-page-key="floor-1:0" />
        <StrokeLayer walkthroughId="walkthrough-1" floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]} pageCount={{ "floor-1": 1 }} activeTool="select"
          annotationsByPage={{ "floor-1:0": [{ id, walkthrough_id: "walkthrough-1", floor_id: "floor-1", pageIndex: 0, kind: "pen", revision: 1, updated_at: "2026-10-17T00:00:00Z", stroke: { points, geometry: { type: "centerline", segments: [points] }, color: "#000000", opacity: 1, widthPx: 1, text: { kind: "text", value: "Old label", fontSizePx: 16 } } }] }} />
      </div></ViewerActiveStateProvider>);
    const hit = await waitFor(() => { const node = document.querySelector(`[data-stroke-hit-segment="${id}:0"]`); expect(node).not.toBeNull(); return node!; });
    fireEvent.doubleClick(hit);
    expect(screen.queryByRole("textbox", { name: "Text annotation" })).toBeNull();
    const pickedAt=Date.now();vi.spyOn(Date,"now").mockReturnValue(pickedAt+700);
    fireEvent.doubleClick(hit);
    const input = await screen.findByRole("textbox", { name: "Text annotation" });
    expect(input.style.outline).toBe("none");
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    expect(mutateSavedAnnotationsAction.mock.calls[0]![0].operations).toEqual([{ type: "delete", annotationId: id, expectedRevision: 1 }]);
  });

  it("does not persist a degenerate shape drag", async () => {
    render(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walkthrough-1", isActive: true }}
      >
        <div data-testid="viewer-viewport">
          <div data-page-key="floor-1:0" />
          <StrokeLayer
            walkthroughId="walkthrough-1"
            floors={[
              {
                id: "floor-1",
                name: "Floor 1",
                level_index: 0,
                active_asset_id: null,
                floor_assets: [],
              },
            ]}
            pageCount={{ "floor-1": 1 }}
            activeTool="shape-ellipse"
            annotationsByPage={{}}
          />
        </div>
      </ViewerActiveStateProvider>,
    );
    const svg = await waitFor(() =>
      document.querySelector<SVGSVGElement>('[data-stroke-layer-page="floor-1:0"]'),
    );
    fireEvent.pointerDown(svg!, { pointerId: 7, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(svg!, { pointerId: 7, clientX: 800, clientY: 100 });
    expect(createAnnotationAction).not.toHaveBeenCalled();
  });
  it("shows Survey vertex controls on a selected polygon and bbox controls only on double-click", async () => {
    const points = [{xPct:.2,yPct:.2},{xPct:.6,yPct:.2},{xPct:.7,yPct:.7},{xPct:.2,yPct:.7},{xPct:.2,yPct:.2}];
    const annotation = {id:"poly-qa",walkthrough_id:"walkthrough-1",floor_id:"floor-1",updated_at:"2026-10-26T00:00:00Z",pageIndex:0,kind:"pen" as const,revision:1,stroke:{points,geometry:{type:"centerline" as const,segments:[points]},color:"#000000",widthPx:2,opacity:1,shape:{kind:"polygon" as const}}};
    render(<ViewerActiveStateProvider value={{walkthroughId:"walkthrough-1",isActive:true}}><div data-testid="viewer-viewport"><div data-page-key="floor-1:0"/><StrokeLayer walkthroughId="walkthrough-1" floors={[{id:"floor-1",name:"Floor 1",level_index:0,active_asset_id:null,floor_assets:[]}]} pageCount={{"floor-1":1}} activeTool="select" annotationsByPage={{"floor-1:0":[annotation]}}/></div></ViewerActiveStateProvider>);
    const hit=await waitFor(()=>{const el=document.querySelector('[data-stroke-hit-segment="poly-qa:0"]');expect(el).toBeTruthy();return el!;});
    fireEvent.pointerDown(hit,{pointerId:1,button:0,clientX:200,clientY:100});
    fireEvent.pointerUp(hit,{pointerId:1,button:0,clientX:200,clientY:100});
    await waitFor(()=>expect(screen.getAllByRole("button",{name:"Add vertex"})).toHaveLength(4));
    expect(document.querySelector('[data-poly-vertex-index="0"]')).toBeTruthy();
    expect(document.querySelector('[data-selection-handle]')).toBeNull();
    fireEvent.doubleClick(hit);
    await waitFor(()=>expect(document.querySelector('[data-selection-handle]')).toBeTruthy());
    expect(screen.queryAllByRole("button",{name:"Add vertex"})).toHaveLength(0);
  });

  it("accepts another selected-line drag while the first drag is still saving", async () => {
    const id='11111111-1111-4111-8111-111111111111';
    const points=[{xPct:.2,yPct:.2},{xPct:.8,yPct:.2}];
    const annotation={id,walkthrough_id:'walkthrough-1',floor_id:'floor-1',pageIndex:0,kind:'pen' as const,revision:1,updated_at:'',stroke:{points,geometry:{type:'centerline' as const,segments:[points]},color:'#000000',widthPx:2,opacity:1,shape:{kind:'line' as const}}};
    let finish!: (value:unknown)=>void;
    mutateSavedAnnotationsAction.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    mutateSavedAnnotationsAction.mockImplementationOnce(async input=>({ok:true,annotations:[{id,revision:3,updatedAt:'second',deletedAt:null,stroke:input.operations[0].stroke}]}));
    for(const revision of [4,5])mutateSavedAnnotationsAction.mockImplementationOnce(async input=>({ok:true,annotations:[{id,revision,updatedAt:'undo',deletedAt:null,stroke:input.operations[0].stroke}]}));
    render(<ViewerActiveStateProvider value={{walkthroughId:'walkthrough-1',isActive:true}}><div data-testid="viewer-viewport"><div data-page-key="floor-1:0"/><StrokeLayer walkthroughId="walkthrough-1" floors={[{id:'floor-1',name:'Floor',level_index:0,active_asset_id:null,floor_assets:[]}]} pageCount={{'floor-1':1}} activeTool="select" annotationsByPage={{'floor-1:0':[annotation]}}/></div></ViewerActiveStateProvider>);
    const hit=await waitFor(()=>{const el=document.querySelector('[data-stroke-hit-segment]');expect(el).toBeTruthy();return el!;});
    fireEvent.pointerDown(hit,{pointerId:30,button:0,clientX:500,clientY:100});
    fireEvent.pointerUp(hit,{pointerId:30,button:0,clientX:500,clientY:100});
    const bend=await screen.findByRole('button',{name:'Drag to bend'});
    fireEvent.pointerDown(bend,{pointerId:31,button:0,clientX:500,clientY:100});
    fireEvent.pointerUp(document.querySelector('[data-line-selection]')!,{pointerId:31,button:0,clientX:500,clientY:250});
    await waitFor(()=>expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1));
    const firstStroke=mutateSavedAnnotationsAction.mock.calls[0]![0].operations[0].stroke;
    fireEvent.pointerDown(screen.getByRole('button',{name:'Move line end'}),{pointerId:32,button:0,clientX:800,clientY:100});
    fireEvent.pointerUp(document.querySelector('[data-line-selection]')!,{pointerId:32,button:0,clientX:900,clientY:150});
    expect(document.querySelector('[data-handle="p2"]')?.getAttribute('cx')).toBe('900');
    expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(1);
    finish({ok:true,annotations:[{id,revision:2,updatedAt:'first',deletedAt:null,stroke:firstStroke}]});
    await waitFor(()=>expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(2));
    expect(mutateSavedAnnotationsAction.mock.calls[1]![0].operations[0]).toMatchObject({expectedRevision:2,stroke:{points:[{xPct:.2,yPct:.2},{xPct:.9,yPct:.3}]}});
    await waitFor(()=>expect(document.querySelector('[data-handle="p2"]')?.getAttribute('cx')).toBe('900'));
    await act(async()=>{await Promise.resolve();});
    fireEvent.keyDown(window,{key:'z',ctrlKey:true});
    await waitFor(()=>expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(3));
    expect(mutateSavedAnnotationsAction.mock.calls[2]![0].operations[0]).toMatchObject({expectedRevision:3,stroke:firstStroke});
    await waitFor(()=>expect(document.querySelector('[data-handle="p2"]')?.getAttribute('cx')).toBe('800'));
    await act(async()=>{await Promise.resolve();});
    fireEvent.keyDown(window,{key:'z',ctrlKey:true});
    await waitFor(()=>expect(mutateSavedAnnotationsAction).toHaveBeenCalledTimes(4));
    expect(mutateSavedAnnotationsAction.mock.calls[3]![0].operations[0].stroke.shape.midpoint).toBeUndefined();

  });

});
