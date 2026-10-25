// @vitest-environment jsdom
import {afterEach,describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import {TextMarkupToolbar} from './text-markup-toolbar';
import {TextMarkupLinks} from './text-markup-links';
import {TextMarkupNavigationProvider} from './text-markup-navigation';
import {textMarkupStore} from './text-markup-store';
import {ViewerActiveStateProvider} from '../viewer-active-state';
import {buildTextMarkupStroke} from './text-markup-model';
import type {SheetEntry} from '../floor-rail-model';
import type {AnnotationRecord} from '@/lib/walkthroughs';
import type {TextMarkupQuad} from '@/lib/annotation-text-markup';
const floorId='11111111-1111-4111-8111-111111111111',assetId='22222222-2222-4222-8222-222222222222';
const quads:TextMarkupQuad[]=[[{xPct:.1,yPct:.2},{xPct:.4,yPct:.2},{xPct:.1,yPct:.3},{xPct:.4,yPct:.3}]];
const target={floorId,assetId,pageIndex:1000001};
const entries=[1000001,0,1000002].map((pageIndex,index)=>({floorId,assetId,pageIndex,key:`${floorId}:${pageIndex}`,sheetNumber:index+1,assetFormat:'pdf',title:'Sheet',nodeCount:0,thumbnailHint:'PDF',signedUrl:'fixture'} satisfies SheetEntry));
function seed(saved=true){textMarkupStore.set('navigation',{error:null,selection:{pages:[{floorId,assetId,pageIndex:0,pageNumber:1,quads,text:'selected'}],text:'selected',anchor:{left:0,top:0,width:30,height:10}},records:saved?[{id:'link',floor_id:floorId,pageIndex:0,stroke:buildTextMarkupStroke({kind:'link',quads,text:'selected',pageTarget:target})} as AnnotationRecord]:[]});}
function mount(jump=vi.fn(async()=>true),pages=entries,active=true,linkHit=false){return {jump,...render(<ViewerActiveStateProvider value={{walkthroughId:'navigation',isActive:active}}><TextMarkupNavigationProvider entries={pages} jump={jump}>{linkHit?<TextMarkupLinks floorId={floorId} pageIndex={0} activeTool="pan"/>:<TextMarkupToolbar walkthroughId="navigation" activeTool="text-select"/>}</TextMarkupNavigationProvider></ViewerActiveStateProvider>)};}
afterEach(()=>{cleanup();vi.restoreAllMocks();});
describe('saved PDF page links',()=>{
 it('opens a saved copied page with no native anchor or mounted page, using owned navigation',async()=>{
  seed();window.getSelection()?.removeAllRanges();const {jump}=mount();
  fireEvent.click(screen.getByRole('button',{name:'Edit Hyperlink'}));expect((screen.getByRole('textbox',{name:'Page number'}) as HTMLInputElement).value).toBe('1');
  window.getSelection()?.removeAllRanges();expect(window.getSelection()?.anchorNode).toBeNull();expect(document.querySelector('[data-page-key]')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Open link'}));await waitFor(()=>expect(jump).toHaveBeenCalledWith(floorId,1000001));
 });
 it('resolves a current document page number to its blank-page stable identity without mounted DOM',()=>{
  seed(false);const command=vi.fn(async()=>{}),unbind=textMarkupStore.bind('navigation',command);mount();
  fireEvent.click(screen.getByRole('button',{name:'Add Hyperlink'}));fireEvent.click(screen.getByRole('button',{name:'Page in document'}));fireEvent.change(screen.getByRole('textbox',{name:'Page number'}),{target:{value:'3'}});fireEvent.click(screen.getByRole('button',{name:'Apply hyperlink'}));
  expect(command).toHaveBeenCalledWith({kind:'link',pageTarget:{floorId,assetId,pageIndex:1000002}});unbind();
 });
 it('shows an error for a removed target and never jumps to another page',()=>{
  seed();const {jump}=mount(vi.fn(async()=>true),entries.filter(e=>e.pageIndex!==1000001));fireEvent.click(screen.getByRole('button',{name:'Edit Hyperlink'}));fireEvent.click(screen.getByRole('button',{name:'Open link'}));expect(screen.getByRole('alert').textContent).toContain('removed');expect(jump).not.toHaveBeenCalled();
 });
 it('uses the same stable target for Pan link hits after reorder and hides cached viewers',async()=>{
  seed();const {jump,unmount}=mount(vi.fn(async()=>true),[entries[1],entries[2],entries[0]],true,true);fireEvent.click(screen.getByRole('button',{name:'Go to page 3'}));await waitFor(()=>expect(jump).toHaveBeenCalledWith(floorId,1000001));unmount();mount(jump,entries,false,true);expect(screen.queryByRole('button')).toBeNull();
 });
 it('shows removed-page errors from Pan links even without a text selection',()=>{
  seed();textMarkupStore.set('navigation',{selection:null});mount(vi.fn(async()=>true),entries.filter(e=>e.pageIndex!==1000001),true,true);fireEvent.click(screen.getByRole('button',{name:'Page link unavailable'}));expect(screen.getByRole('alert').textContent).toContain('removed');
 });
});
