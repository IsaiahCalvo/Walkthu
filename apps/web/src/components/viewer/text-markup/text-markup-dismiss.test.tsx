// @vitest-environment jsdom
import {useRef} from 'react';
import {render,screen,fireEvent,act,cleanup} from '@testing-library/react';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {ViewerActiveStateProvider} from '../viewer-active-state';
import {usePdfTextSelectionCapture} from './use-pdf-text-selection';
import {TextMarkupToolbar} from './text-markup-toolbar';
import {textMarkupStore} from './text-markup-store';
function Page(){const ref=useRef<HTMLDivElement>(null);usePdfTextSelectionCapture(ref,'text-select');return <><div data-testid="viewer-viewport"><div ref={ref} data-pdf-asset-id="asset" data-page-key="floor:0"><div className="pdfjsTextLayer"><span>Selected PDF text</span></div></div></div><TextMarkupToolbar walkthroughId="dismiss-test" activeTool="text-select"/></>;}
beforeEach(()=>{vi.spyOn(Element.prototype,'getClientRects').mockImplementation(function(this:Element){return [this.getBoundingClientRect()] as unknown as DOMRectList;});});
afterEach(()=>{cleanup();window.getSelection()?.removeAllRanges();vi.restoreAllMocks();vi.useRealTimers();});
it('closes the color popup on first Escape and clears the actual PDF selection on the second',()=>{
 vi.spyOn(Element.prototype,'getBoundingClientRect').mockReturnValue({x:0,y:0,left:0,top:0,width:600,height:800,right:600,bottom:800,toJSON(){}});
 Object.defineProperty(Range.prototype,'getClientRects',{configurable:true,value:()=>[{left:10,right:180,top:20,bottom:40,width:170,height:20}]});
 render(<ViewerActiveStateProvider value={{walkthroughId:'dismiss-test',isActive:true}}><Page/></ViewerActiveStateProvider>);
 const node=screen.getByText('Selected PDF text').firstChild!,range=document.createRange();range.selectNodeContents(node);
 act(()=>{window.getSelection()!.addRange(range);document.dispatchEvent(new Event('selectionchange'));});
 expect(textMarkupStore.get('dismiss-test').selection?.text).toBe('Selected PDF text');
 const trigger=screen.getByRole('button',{name:'Set Highlight color'});fireEvent.pointerDown(trigger);fireEvent.click(trigger);
 const input=screen.getByRole('textbox',{name:'Hex color'});input.focus();window.getSelection()?.removeAllRanges();
 fireEvent.keyDown(input,{key:'Escape'});
 expect(screen.queryByRole('textbox',{name:'Hex color'})).toBeNull();
 expect(window.getSelection()?.toString()).toBe('Selected PDF text');expect(screen.getByRole('toolbar',{name:'Text markup toolbar'})).toBeTruthy();expect(textMarkupStore.get('dismiss-test').selection?.text).toBe('Selected PDF text');
 fireEvent.keyDown(document.body,{key:'Escape'});expect(textMarkupStore.get('dismiss-test').selection).toBeNull();expect(window.getSelection()?.rangeCount).toBe(0);expect(screen.queryByRole('toolbar',{name:'Text markup toolbar'})).toBeNull();
});

it('clears the native range on Escape from the focused hyperlink editor',()=>{
 vi.spyOn(Element.prototype,'getBoundingClientRect').mockReturnValue({x:0,y:0,left:0,top:0,width:600,height:800,right:600,bottom:800,toJSON(){}});
 Object.defineProperty(Range.prototype,'getClientRects',{configurable:true,value:()=>[{left:10,right:180,top:20,bottom:40,width:170,height:20}]});
 render(<ViewerActiveStateProvider value={{walkthroughId:'dismiss-test',isActive:true}}><Page/></ViewerActiveStateProvider>);
 const range=document.createRange();range.selectNodeContents(screen.getByText('Selected PDF text').firstChild!);
 act(()=>{window.getSelection()!.addRange(range);document.dispatchEvent(new Event('selectionchange'));});
 fireEvent.click(screen.getByRole('button',{name:'Add Hyperlink'}));
 fireEvent.keyDown(screen.getByRole('textbox',{name:'Web address'}),{key:'Escape'});
 expect(textMarkupStore.get('dismiss-test').selection).toBeNull();
 expect(window.getSelection()?.rangeCount).toBe(0);
 expect(screen.queryByRole('toolbar',{name:'Text markup toolbar'})).toBeNull();
 expect(screen.getByRole('button',{name:'Blend'})).toBeTruthy();
});
it('returns the floating actions after Cancel while retaining the selected range',async()=>{
 vi.useFakeTimers();
 vi.spyOn(Element.prototype,'getBoundingClientRect').mockReturnValue({x:0,y:0,left:0,top:0,width:600,height:800,right:600,bottom:800,toJSON(){}});
 Object.defineProperty(Range.prototype,'getClientRects',{configurable:true,value:()=>[{left:10,right:180,top:20,bottom:40,width:170,height:20}]});
 render(<ViewerActiveStateProvider value={{walkthroughId:'dismiss-test',isActive:true}}><Page/></ViewerActiveStateProvider>);
 const range=document.createRange();range.selectNodeContents(screen.getByText('Selected PDF text').firstChild!);
 act(()=>{window.getSelection()!.addRange(range);document.dispatchEvent(new Event('selectionchange'));});
 act(()=>vi.advanceTimersByTime(150));
 const trigger=screen.getByRole('button',{name:'Add Hyperlink'});fireEvent.pointerDown(trigger);fireEvent.pointerUp(trigger);fireEvent.click(trigger);
 act(()=>{vi.advanceTimersByTime(150);window.getSelection()?.removeAllRanges();});
 fireEvent.click(screen.getByRole('button',{name:'Cancel hyperlink'}));
 act(()=>vi.advanceTimersByTime(150));
 expect(document.querySelector('[data-text-selection-quick-menu]')?.getAttribute('data-visible')).toBe('true');
 expect(textMarkupStore.get('dismiss-test').selection?.text).toBe('Selected PDF text');
 expect(window.getSelection()?.toString()).toBe('Selected PDF text');
 vi.useRealTimers();
});
