// @vitest-environment jsdom
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {TextMarkupToolbar} from './text-markup-toolbar';
import {buildTextMarkupStroke} from './text-markup-model';
import type {AnnotationRecord} from '@/lib/walkthroughs';
import {textMarkupStore} from './text-markup-store';
import {ViewerActiveStateProvider} from '../viewer-active-state';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
function mount(readOnly=false){return render(<ViewerActiveStateProvider value={{walkthroughId:'test',isActive:true}}><TextMarkupToolbar walkthroughId="test" activeTool="text-select" readOnly={readOnly}/></ViewerActiveStateProvider>);}
describe('text markup source controls',()=>{
 it('keeps source Color and Blend controls without a native range',()=>{
  textMarkupStore.set('test',{selection:null});mount();
  expect(screen.getByRole('button',{name:'Blend'})).toBeTruthy();expect(screen.queryByRole('toolbar',{name:'Text markup toolbar'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Blend'}));fireEvent.click(screen.getByText('Solid'));expect(textMarkupStore.get('test').overlapMode).toBe('uniform');
 });
 it('hides paint mutations in readonly viewers',()=>{
  textMarkupStore.set('test',{selection:null});mount(true);expect(screen.queryByRole('button',{name:'Blend'})).toBeNull();
 });
});

 it('uses reloaded selected paint in the action swatch and picker, including opacity-only edits',()=>{
 const quads=[[{xPct:.1,yPct:.2},{xPct:.4,yPct:.2},{xPct:.1,yPct:.3},{xPct:.4,yPct:.3}]] as import('@/lib/annotation-text-markup').TextMarkupQuad[];
 textMarkupStore.set('test',{selection:{pages:[{floorId:'floor',pageIndex:0,pageNumber:1,quads,text:'selected'}],text:'selected',anchor:{left:0,top:0,width:30,height:10}},records:[{id:'saved',floor_id:'floor',pageIndex:0,stroke:buildTextMarkupStroke({kind:'highlight',quads,text:'selected'},{color:'#123456',opacity:67})} as AnnotationRecord]});
 const run=vi.fn(async()=>{}),unbind=textMarkupStore.bind('test',run);mount();
 const swatch=screen.getByRole('button',{name:'Set Highlight color'});expect((swatch.firstChild as HTMLElement).style.background).toBe('rgb(18, 52, 86)');
 fireEvent.click(swatch);expect((screen.getByRole('textbox',{name:'Hex color'}) as HTMLInputElement).value.toLowerCase()).toContain('123456');
 const opacity=screen.getByRole('textbox',{name:'Opacity percentage'});expect((opacity as HTMLInputElement).value).toBe('67');fireEvent.change(opacity,{target:{value:'52'}});fireEvent.blur(opacity);
 expect(run).toHaveBeenCalledWith(expect.objectContaining({kind:'highlight',paint:{color:'#123456',opacity:52}}));unbind();
 });
