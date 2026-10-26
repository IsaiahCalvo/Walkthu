// @vitest-environment jsdom
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {useState} from 'react';
import {LineSelectionControls} from './line-selection-controls';
import {strokeWithLine} from './line-edit-model';
import {PolySelectionControls} from './poly-selection-controls';
import {polyShapeStroke} from './shape-geometry';
import type {AnnotationStroke} from '@/app/actions/annotation-actions';
const initial=polyShapeStroke({kind:'polygon',points:[{xPct:.2,yPct:.2},{xPct:.8,yPct:.2},{xPct:.8,yPct:.8},{xPct:.2,yPct:.8}],color:'#000000',widthPx:2})!;
const save=vi.fn();
function Harness(){
 const [stroke,setStroke]=useState(initial),[preview,setPreview]=useState<AnnotationStroke|null>(null);
 const annotation={id:'poly',walkthrough_id:'walk',floor_id:'floor',updated_at:'2026-10-26T00:00:00Z',pageIndex:0,kind:'pen' as const,revision:1,stroke};
 return <svg width="1000" height="800" data-testid="surface"><PolySelectionControls annotation={annotation} stroke={preview??stroke} width={1000} height={800} inverseScale={1} enabled onPreview={setPreview} onCommit={(record,next)=>{save(record,next);setStroke(next);}} onMoveShape={()=>{}} onCancelMove={()=>{}}/></svg>;
}
afterEach(()=>{cleanup();vi.restoreAllMocks();save.mockReset();});
function setup(){vi.spyOn(Element.prototype,'getBoundingClientRect').mockReturnValue({x:0,y:0,left:0,top:0,right:1000,bottom:800,width:1000,height:800,toJSON:()=>({})});render(<Harness/>);}
it('inserts a point then drags it through one saved mutation',()=>{
 setup();const add=screen.getAllByRole('button',{name:'Add vertex'})[0]!;
 fireEvent.pointerDown(add,{pointerId:1,button:0,clientX:500,clientY:160});
 const controls=document.querySelector('[data-poly-selection]')!;
 fireEvent.pointerMove(controls,{pointerId:1,buttons:1,clientX:500,clientY:100});
 fireEvent.pointerUp(controls,{pointerId:1,button:0,clientX:500,clientY:100});
 expect(save).toHaveBeenCalledTimes(1);
 expect(save.mock.calls[0]![1].points).toHaveLength(6);
 expect(save.mock.calls[0]![1].points[1]).toEqual({xPct:.5,yPct:.125});
 expect(screen.getAllByRole('button',{name:/Move vertex/})).toHaveLength(5);
});
it('deletes one focused corner through its context menu and protects the minimum',()=>{
 setup();fireEvent.contextMenu(screen.getByRole('button',{name:'Move vertex 1'}),{clientX:200,clientY:160});
 fireEvent.click(screen.getByRole('menuitem',{name:'Delete point'}));
 expect(save).toHaveBeenCalledTimes(1);expect(save.mock.calls[0]![1].points).toHaveLength(4);
 fireEvent.contextMenu(screen.getByRole('button',{name:'Move vertex 1'}),{clientX:800,clientY:160});
 expect((screen.getByRole('menuitem',{name:'Delete point'}) as HTMLButtonElement).disabled).toBe(true);
});
it('moves only one corner and Escape cancels its live preview',()=>{
 setup();const corner=screen.getByRole('button',{name:'Move vertex 1'});
 fireEvent.pointerDown(corner,{pointerId:2,button:0,clientX:200,clientY:160});
 fireEvent.pointerMove(document.querySelector('[data-poly-selection]')!,{pointerId:2,buttons:1,clientX:100,clientY:100});
 fireEvent.keyDown(window,{key:'Escape'});
 expect(save).not.toHaveBeenCalled();
 expect(document.querySelector('[data-poly-vertex-index="0"]')?.getAttribute('cx')).toBe('200');
});
it('opens the side menu after a pen hold and inserts just one point',()=>{
 vi.useFakeTimers();
 try{
  setup();const edge=document.querySelector('[data-poly-edge-hit]')!;
  fireEvent.pointerDown(edge,{pointerId:3,pointerType:'pen',button:0,clientX:400,clientY:160});
  act(()=>vi.advanceTimersByTime(510));
  fireEvent.pointerUp(edge,{pointerId:3,pointerType:'pen',button:0,clientX:400,clientY:160});
  fireEvent.click(screen.getByRole('menuitem',{name:'Add point here'}));
  expect(save).toHaveBeenCalledTimes(1);expect(save.mock.calls[0]![1].points).toHaveLength(6);
 }finally{vi.useRealTimers();}
});
it('deletes only the focused corner when Delete is pressed',()=>{
 setup();const corner=screen.getByRole('button',{name:'Move vertex 1'});
 fireEvent.pointerDown(corner,{pointerId:4,button:0,clientX:200,clientY:160});
 fireEvent.pointerUp(document.querySelector('[data-poly-selection]')!,{pointerId:4,button:0,clientX:200,clientY:160});
 fireEvent.keyDown(window,{key:'Delete'});
 expect(save).toHaveBeenCalledTimes(1);expect(save.mock.calls[0]![1].points).toHaveLength(4);
});

it('bends and re-aims a line with Survey handles, without a resize box',()=>{
 const points=[{xPct:.2,yPct:.2},{xPct:.8,yPct:.2}];
 const stroke={points,geometry:{type:'centerline' as const,segments:[points]},color:'#000000',opacity:1,widthPx:2,shape:{kind:'line' as const}};
 const commit=vi.fn();
 vi.spyOn(Element.prototype,'getBoundingClientRect').mockReturnValue({x:0,y:0,left:0,top:0,right:1000,bottom:800,width:1000,height:800,toJSON:()=>({})});
 const annotation={id:'line',walkthrough_id:'w',floor_id:'f',pageIndex:0,kind:'pen' as const,stroke,revision:1,updated_at:''};
 const view=render(<svg><LineSelectionControls annotation={annotation} stroke={stroke} width={1000} height={800} inverseScale={1} enabled chainEnds={false} onPreview={()=>{}} onCommit={commit}/></svg>);
 expect(screen.getAllByRole('button')).toHaveLength(3);
 fireEvent.pointerDown(screen.getByRole('button',{name:'Drag to bend'}),{pointerId:7,button:0,clientX:500,clientY:160});
 fireEvent.pointerMove(document.querySelector('[data-line-selection]')!,{pointerId:7,clientX:500,clientY:320});
 fireEvent.pointerUp(document.querySelector('[data-line-selection]')!,{pointerId:7,button:0,clientX:500,clientY:320});
 expect(commit).toHaveBeenCalledTimes(1);expect(commit.mock.calls[0]![1].shape.midpoint.xPct).toBeCloseTo(.5);expect(commit.mock.calls[0]![1].shape.midpoint.yPct).toBeCloseTo(.4);
 const curved=commit.mock.calls[0]![1];
 view.rerender(<svg><LineSelectionControls annotation={{...annotation,stroke:curved}} stroke={curved} width={1000} height={800} inverseScale={1} enabled chainEnds={false} onPreview={()=>{}} onCommit={commit}/></svg>);
 fireEvent.pointerDown(screen.getByRole('button',{name:'Move line end'}),{pointerId:8,button:0,clientX:800,clientY:160});
 fireEvent.pointerUp(document.querySelector('[data-line-selection]')!,{pointerId:8,button:0,clientX:700,clientY:240});
 expect(commit.mock.calls[1]![1].points[1]).toEqual({xPct:.7,yPct:.3});
 expect(strokeWithLine(curved,{x:200,y:160},{x:200,y:160},null,1000,800)).toBeNull();
});

it('preserves the grab offset when a polygon handle is pressed off-centre',()=>{
 setup();
 fireEvent.pointerDown(screen.getByRole('button',{name:'Move vertex 1'}),{pointerId:10,button:0,clientX:209,clientY:167});
 fireEvent.pointerUp(document.querySelector('[data-poly-selection]')!,{pointerId:10,button:0,clientX:259,clientY:207});
 expect(save).toHaveBeenCalledTimes(1);
 expect(save.mock.calls[0]![1].points[0]).toEqual({xPct:expect.closeTo(.25,6),yPct:expect.closeTo(.25,6)});
});

it('lets Escape dismiss the vertex menu and reach the page selection handler',()=>{
 setup();const escape=vi.fn();window.addEventListener('keydown',escape);
 try{
  fireEvent.contextMenu(screen.getByRole('button',{name:'Move vertex 1'}),{clientX:200,clientY:160});
  fireEvent.keyDown(window,{key:'Escape'});
  expect(screen.queryByRole('menu')).toBeNull();expect(escape).toHaveBeenCalledTimes(1);
 }finally{window.removeEventListener('keydown',escape);}
});
it('drops corner focus at the triangle minimum so the next Delete reaches the whole mark',()=>{
 setup();fireEvent.contextMenu(screen.getByRole('button',{name:'Move vertex 1'}),{clientX:200,clientY:160});
 fireEvent.click(screen.getByRole('menuitem',{name:'Delete point'}));save.mockClear();
 fireEvent.pointerDown(screen.getByRole('button',{name:'Move vertex 1'}),{pointerId:12,button:0,clientX:800,clientY:160});
 fireEvent.pointerUp(document.querySelector('[data-poly-selection]')!,{pointerId:12,button:0,clientX:800,clientY:160});
 const removeMark=vi.fn();window.addEventListener('keydown',removeMark);
 try{
  fireEvent.keyDown(window,{key:'Delete'});expect(removeMark).not.toHaveBeenCalled();expect(save).not.toHaveBeenCalled();
  fireEvent.keyDown(window,{key:'Delete'});expect(removeMark).toHaveBeenCalledTimes(1);
 }finally{window.removeEventListener('keydown',removeMark);}
});
it('drops corner focus when the next press is on an edge',()=>{
 setup();
 fireEvent.pointerDown(screen.getByRole('button',{name:'Move vertex 1'}),{pointerId:13,button:0,clientX:200,clientY:160});
 fireEvent.pointerUp(document.querySelector('[data-poly-selection]')!,{pointerId:13,button:0,clientX:200,clientY:160});
 fireEvent.pointerDown(document.querySelector('[data-poly-edge-hit]')!,{pointerId:14,button:0,clientX:500,clientY:160});
 const removeMark=vi.fn();window.addEventListener('keydown',removeMark);
 try{fireEvent.keyDown(window,{key:'Delete'});expect(removeMark).toHaveBeenCalledTimes(1);expect(save).not.toHaveBeenCalled();}
 finally{window.removeEventListener('keydown',removeMark);}
});
