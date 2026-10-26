// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {useState} from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import type {AnnotationStroke} from '@/app/actions/annotation-actions';
import {resolveMidpointHandlePosition,midpointForCurveHandle} from '../survey/utils/lineDragMath';
import {editableLine,strokeWithLine} from './line-edit-model';
import {LineSelectionControls} from './line-selection-controls';

afterEach(()=>{cleanup();vi.restoreAllMocks();});
const page={width:1000,height:800};
it.each(['line','arrow'] as const)('keeps the visible bend and the other end fixed while either %s endpoint moves',kind=>{
 vi.spyOn(Element.prototype,'getBoundingClientRect').mockReturnValue({x:0,y:0,left:0,top:0,right:1000,bottom:800,...page,toJSON:()=>({})});
 const start={x:200,y:160},end={x:800,y:160},peak={x:540,y:350};
 const points=[{xPct:.2,yPct:.2},{xPct:.8,yPct:.2}];
 const straight:AnnotationStroke={points,geometry:{type:'centerline',segments:[points]},color:'#000000',opacity:1,widthPx:2,shape:{kind}};
 const initial=strokeWithLine(straight,start,end,midpointForCurveHandle(start,end,peak),page.width,page.height)!;
 const commit=vi.fn();
 function Harness(){
  const [stroke,setStroke]=useState<AnnotationStroke>(initial),[preview,setPreview]=useState<AnnotationStroke|null>(null);
  const annotation={id:'line',walkthrough_id:'w',floor_id:'f',pageIndex:0,kind:'pen' as const,stroke,revision:1,updated_at:''};
  return <svg><LineSelectionControls annotation={annotation} stroke={preview??stroke} {...page} inverseScale={1} enabled chainEnds={false} onPreview={setPreview} onCommit={(record,next)=>{commit(record,next);setStroke(next);}}/></svg>;
 }
 render(<Harness/>);
 const assertPeak=()=>{
  const handle=document.querySelector('[data-handle="midpoint"]')!;
  expect(Number(handle.getAttribute('cx'))).toBeCloseTo(peak.x,5);
  expect(Number(handle.getAttribute('cy'))).toBeCloseTo(peak.y,5);
 };
 const dragEnd=(name:string,from:{x:number;y:number},to:{x:number;y:number},pointerId:number)=>{
  fireEvent.pointerDown(screen.getByRole('button',{name}),{pointerId,button:0,clientX:from.x,clientY:from.y});
  const controls=document.querySelector('[data-line-selection]')!;
  fireEvent.pointerMove(controls,{pointerId,buttons:1,clientX:to.x,clientY:to.y});
  assertPeak();
  fireEvent.pointerUp(controls,{pointerId,button:0,clientX:to.x,clientY:to.y});
  assertPeak();
 };
 dragEnd('Move line end',end,{x:900,y:80},1);
 expect(editableLine(commit.mock.calls[0]![1],page.width,page.height)?.start).toEqual(start);
 dragEnd('Move line start',start,{x:150,y:240},2);
 const saved=editableLine(commit.mock.calls[1]![1],page.width,page.height)!;
 expect(saved.end).toEqual({x:900,y:80});
 expect(resolveMidpointHandlePosition(saved.start,saved.end,saved.midpoint)).toEqual(expect.objectContaining({x:expect.closeTo(peak.x,5),y:expect.closeTo(peak.y,5)}));
 expect(commit).toHaveBeenCalledTimes(2);
});

it.each([{name:'Shift angle lock',to:{x:850,y:190},shiftKey:true,expectedY:160},{name:'minimum line length',to:{x:200,y:160},shiftKey:false,expectedY:160}])('matches Survey $name during endpoint editing',({name,to,shiftKey,expectedY})=>{
 vi.spyOn(Element.prototype,'getBoundingClientRect').mockReturnValue({x:0,y:0,left:0,top:0,right:1000,bottom:800,...page,toJSON:()=>({})});
 const points=[{xPct:.2,yPct:.2},{xPct:.8,yPct:.2}];
 const stroke:AnnotationStroke={points,geometry:{type:'centerline',segments:[points]},color:'#000000',opacity:1,widthPx:2,shape:{kind:'line'}};
 const annotation={id:'line',walkthrough_id:'w',floor_id:'f',pageIndex:0,kind:'pen' as const,stroke,revision:1,updated_at:''};
 const commit=vi.fn();
 render(<svg><LineSelectionControls annotation={annotation} stroke={stroke} {...page} inverseScale={1} enabled chainEnds={false} onPreview={()=>{}} onCommit={commit}/></svg>);
 fireEvent.pointerDown(screen.getByRole('button',{name:'Move line end'}),{pointerId:9,button:0,clientX:800,clientY:160});
 fireEvent.pointerUp(document.querySelector('[data-line-selection]')!,{pointerId:9,button:0,clientX:to.x,clientY:to.y,shiftKey});
 expect(commit).toHaveBeenCalledTimes(1);
 const saved=editableLine(commit.mock.calls[0]![1],page.width,page.height)!;
 expect(saved.end.y).toBeCloseTo(expectedY);
 expect(saved.start).toEqual({x:200,y:160});
 if(name==='minimum line length')expect(saved.end.x-saved.start.x).toBeCloseTo(4*4/3);
 else expect(Math.hypot(saved.end.x-200,saved.end.y-160)).toBeCloseTo(Math.hypot(650,30));
});

it.each([false,true])('snaps an edited endpoint to another mark unless Alt is held (%s)',altKey=>{
 vi.spyOn(Element.prototype,'getBoundingClientRect').mockReturnValue({x:0,y:0,left:0,top:0,right:1000,bottom:800,...page,toJSON:()=>({})});
 const points=[{xPct:.2,yPct:.2},{xPct:.8,yPct:.2}];
 const stroke:AnnotationStroke={points,geometry:{type:'centerline',segments:[points]},color:'#000000',opacity:1,widthPx:2,shape:{kind:'line'}};
 const targetPoints=[{xPct:.6,yPct:.4},{xPct:.9,yPct:.5}];
 const target={id:'other',stroke:{...stroke,points:targetPoints,geometry:{type:'centerline' as const,segments:[targetPoints]}}};
 const annotation={id:'line',walkthrough_id:'w',floor_id:'f',pageIndex:0,kind:'pen' as const,stroke,revision:1,updated_at:''};
 const commit=vi.fn(),snap=vi.fn();
 render(<svg><LineSelectionControls annotation={annotation} stroke={stroke} {...page} snapAnnotations={[annotation,target]} onSnap={snap} inverseScale={1} enabled chainEnds={false} onPreview={()=>{}} onCommit={commit}/></svg>);
 fireEvent.pointerDown(screen.getByRole('button',{name:'Move line end'}),{pointerId:11,button:0,clientX:800,clientY:160});
 fireEvent.pointerUp(document.querySelector('[data-line-selection]')!,{pointerId:11,button:0,clientX:604,clientY:322,altKey});
 const saved=editableLine(commit.mock.calls[0]![1],page.width,page.height)!;
 expect(saved.end).toEqual(altKey?{x:604,y:322}:{x:600,y:320});
 if(!altKey)expect(snap).toHaveBeenCalledWith({x:600,y:320});
 expect(snap).toHaveBeenLastCalledWith(null);
});
