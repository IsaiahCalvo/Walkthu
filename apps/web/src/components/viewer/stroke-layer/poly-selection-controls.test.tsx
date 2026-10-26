// @vitest-environment jsdom
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {useState} from 'react';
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
