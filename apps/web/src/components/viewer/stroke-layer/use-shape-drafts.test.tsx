// @vitest-environment jsdom
import {useState} from 'react';
import AnnotationDropdown from '../survey/components/AnnotationDropdown';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {pageScaleStroke} from './shape-measurement';
import {useShapeDrafts} from './use-shape-drafts';
import type {AnnotationRecord} from '@/lib/walkthroughs';
import {dispatchWalkthroughEvent} from '@/lib/walkthrough-events';
const create=vi.fn(),mutate=vi.fn();
function Host({tool='shape-polygon',canMutate=true,annotations=[]}:{tool?:string;canMutate?:boolean;annotations?:AnnotationRecord[]}){
 const [menu,setMenu]=useState(false),[lineStyle,setLineStyle]=useState<'solid'|'dashed'>('solid');
 const d=useShapeDrafts({walkthroughId:'w',floorId:'f',pageIndex:0,pageKey:'f:0',activeTool:tool,canMutate,width:1000,height:1000,inverseScale:1,style:{color:'#123456',widthPx:2,opacity:.7,lineStyle},annotations,point:e=>({xPct:e.clientX/1000,yPct:e.clientY/1000}),create,mutate});
 return <><AnnotationDropdown label="Style" value={lineStyle} open={menu} onOpenChange={setMenu} options={[{value:"solid",label:"Solid"},{value:"dashed",label:"Dashed"}]} onSelect={value=>setLineStyle(value as "solid"|"dashed")}/><input aria-label="Bump" data-draft-yields-keys="true"/><input aria-label="Search"/><svg data-testid="canvas" onPointerDown={d.down} onPointerMove={d.move} onPointerUp={d.up} onDoubleClick={()=>d.finish()}>{d.preview}</svg>{d.dialog}</>;
}
afterEach(()=>{cleanup();vi.clearAllMocks();});
const click=(x:number,y:number)=>fireEvent.pointerDown(screen.getByTestId('canvas'),{clientX:x,clientY:y,button:0,pointerId:1});
describe('source polygon draft and page scale host',()=>{
 it('keeps too-short drafts, closes polygon with Enter and cancels Escape before viewer hotkeys',async()=>{
  render(<Host/>);await act(async()=>{});
  click(100,100);click(500,100);fireEvent.keyDown(window,{key:'Enter'});expect(create).not.toHaveBeenCalled();
  click(500,500);fireEvent.keyDown(window,{key:'Enter'});expect(create).toHaveBeenCalledTimes(1);
  expect(create.mock.calls[0]![0].shapeStroke.points).toEqual([{xPct:.1,yPct:.1},{xPct:.5,yPct:.1},{xPct:.5,yPct:.5},{xPct:.1,yPct:.1}]);
  click(100,100);const event=new KeyboardEvent('keydown',{key:'Escape',cancelable:true,bubbles:true});act(()=>window.dispatchEvent(event));expect(event.defaultPrevented).toBe(true);expect(document.querySelector('[data-poly-draft]')).toBeNull();
 });
 it('yields Enter to an open source style dropdown and Escape closes the popup before cancelling the draft',async()=>{
  render(<Host/>);await act(async()=>{});click(100,100);click(500,100);click(500,500);
  fireEvent.click(screen.getByRole('button',{name:'Style'}));const option=screen.getByRole('option',{name:'Dashed'});option.focus();
  const enter=new KeyboardEvent('keydown',{key:'Enter',cancelable:true,bubbles:true});act(()=>option.dispatchEvent(enter));
  expect(screen.getByRole('button',{name:'Style'}).textContent).toContain('Dashed');expect(create).not.toHaveBeenCalled();expect(document.querySelector('[data-poly-draft]')).toBeTruthy();
  expect(screen.queryByRole('listbox')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Style'}));fireEvent.keyDown(screen.getByRole('option',{name:'Dashed'}),{key:'Escape'});
  expect(screen.queryByRole('listbox')).toBeNull();expect(document.querySelector('[data-poly-draft]')).toBeTruthy();expect(create).not.toHaveBeenCalled();
  fireEvent.keyDown(window,{key:'Escape'});expect(document.querySelector('[data-poly-draft]')).toBeNull();
 });
 it('blurs opt-in numeric fields before finishing but leaves real text input keys alone',async()=>{
  render(<Host/>);await act(async()=>{});click(100,100);click(500,100);click(500,500);
  const search=screen.getByRole('textbox',{name:'Search'});search.focus();fireEvent.keyDown(search,{key:'Enter'});expect(create).not.toHaveBeenCalled();
  const bump=screen.getByRole('textbox',{name:'Bump'});bump.focus();fireEvent.keyDown(bump,{key:'Enter'});expect(create).toHaveBeenCalledTimes(1);expect(document.activeElement).not.toBe(bump);
 });
 it('finishes an open polyline on double click, with pixel-space Shift angles',async()=>{
  render(<Host tool="shape-polyline"/>);await act(async()=>{});click(100,100);
  fireEvent.pointerDown(screen.getByTestId('canvas'),{clientX:500,clientY:140,button:0,pointerId:1,shiftKey:true});
  fireEvent.doubleClick(screen.getByTestId('canvas'));
  const stroke=create.mock.calls[0]![0].shapeStroke;expect(stroke.shape.kind).toBe('polyline');expect(stroke.points).toHaveLength(2);expect(stroke.points[1].yPct).toBeCloseTo(.1);
 });
 it('opens the real scale dialog on empty pages and persists the preset through native create',async()=>{
  render(<Host tool="pan"/>);await act(async()=>{});
  act(()=>dispatchWalkthroughEvent('walkthrough.measure.scale.requested',{walkthroughId:'w',floorId:'f',pageIndex:0}));
  expect(screen.getByRole('dialog',{name:'Set page scale'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Apply'}));
  expect(create.mock.calls[0]![0].shapeStroke).toMatchObject({locked:true,opacity:0,pageScale:{ptPerUnit:18,unit:'ft'}});
 });
 it('calibrates an actual drawn distance without creating an unscaled measurement',async()=>{
  render(<Host tool="pan"/>);await act(async()=>{});
  act(()=>dispatchWalkthroughEvent('walkthrough.measure.scale.requested',{walkthroughId:'w',floorId:'f',pageIndex:0}));fireEvent.click(screen.getByRole('button',{name:/Calibrate:/}));
  click(100,100);fireEvent.pointerUp(screen.getByTestId('canvas'),{clientX:500,clientY:100,pointerId:1});
  expect(create).not.toHaveBeenCalled();fireEvent.change(document.querySelector('[data-measure-real-length]')!,{target:{value:'10'}});fireEvent.click(screen.getByRole('button',{name:'Apply'}));
  expect(create.mock.calls[0]![0].shapeStroke.pageScale).toMatchObject({ptPerUnit:30,unit:'ft',label:'10 ft (calibrated)'});
 });
 it('rejects foreign and readonly page commands and drafts',async()=>{
  render(<Host canMutate={false}/>);await act(async()=>{});click(100,100);click(500,100);click(500,500);fireEvent.keyDown(window,{key:'Enter'});
  act(()=>dispatchWalkthroughEvent('walkthrough.measure.scale.requested',{walkthroughId:'w',floorId:'f',pageIndex:0}));expect(screen.queryByRole('dialog')).toBeNull();expect(create).not.toHaveBeenCalled();
 });
 it('creates one page scale for more than 50 measurements instead of restamping each row',async()=>{
  const scale={ptPerUnit:1,unit:'in' as const,label:'1:1'},points=[{xPct:.1,yPct:.1},{xPct:.5,yPct:.1}];
  const base={id:'a',walkthrough_id:'w',floor_id:'f',pageIndex:0,kind:'pen' as const,updated_at:'now',stroke:{points,geometry:{type:'centerline' as const,segments:[points]},color:'#123456',widthPx:2,opacity:1,shape:{kind:'line' as const},measure:{kind:'length' as const,scale}}};
  render(<Host annotations={Array.from({length:51},(_,i)=>({...base,id:String(i)}))}/>);await act(async()=>{});act(()=>dispatchWalkthroughEvent('walkthrough.measure.scale.requested',{walkthroughId:'w',floorId:'f',pageIndex:0}));fireEvent.click(screen.getByRole('button',{name:'Apply'}));
  expect(mutate).not.toHaveBeenCalled();expect(create.mock.calls[0]![0].shapeStroke.pageScale.ptPerUnit).toBe(18);
 });
 it('keeps page scale after the last measurement is deleted and updates one record on recalibration',async()=>{
  const scale={ptPerUnit:18,unit:'ft' as const,label:'quarter inch'},marker={id:'scale',walkthrough_id:'w',floor_id:'f',pageIndex:0,kind:'pen' as const,updated_at:'now',stroke:pageScaleStroke(scale)};
  const {rerender}=render(<Host tool="measure-length" annotations={[marker]}/>);await act(async()=>{});click(100,100);fireEvent.pointerUp(screen.getByTestId('canvas'),{clientX:500,clientY:100,pointerId:1});expect(create.mock.calls[0]![0].shapeStroke.measure.scale).toEqual(scale);
  rerender(<Host tool="pan" annotations={[marker]}/>);await act(async()=>{});act(()=>dispatchWalkthroughEvent('walkthrough.measure.scale.requested',{walkthroughId:'w',floorId:'f',pageIndex:0}));fireEvent.click(screen.getByRole('button',{name:'Apply'}));await waitFor(()=>expect(mutate).toHaveBeenCalledTimes(1));expect(mutate.mock.calls[0]![0]).toHaveLength(1);expect(mutate.mock.calls[0]![0][0].annotation.id).toBe('scale');
 });

});
