// @vitest-environment jsdom
import {useRef} from 'react';
import {render,screen,fireEvent,act,cleanup} from '@testing-library/react';
import {afterEach,it,expect,vi} from 'vitest';
import {ViewerActiveStateProvider} from '../viewer-active-state';
import {usePdfTextSelectionCapture} from './use-pdf-text-selection';
import {TextMarkupToolbar} from './text-markup-toolbar';
import {textMarkupStore} from './text-markup-store';
function Page(){const ref=useRef<HTMLDivElement>(null);usePdfTextSelectionCapture(ref,'text-select');return <><div data-testid="viewer-viewport"><div ref={ref} data-pdf-asset-id="asset" data-page-key="floor:0"><div className="pdfjsTextLayer"><span>Selected PDF text</span></div></div></div><TextMarkupToolbar walkthroughId="dismiss-test" activeTool="text-select"/></>;}
afterEach(()=>{cleanup();window.getSelection()?.removeAllRanges();vi.restoreAllMocks();});
it.each(['link','color'] as const)('closes the %s popup on first Escape and clears the actual PDF selection on the second',async popup=>{
 vi.spyOn(Element.prototype,'getBoundingClientRect').mockReturnValue({x:0,y:0,left:0,top:0,width:600,height:800,right:600,bottom:800,toJSON(){}});
 Object.defineProperty(Range.prototype,'getClientRects',{configurable:true,value:()=>[{left:10,right:180,top:20,bottom:40,width:170,height:20}]});
 render(<ViewerActiveStateProvider value={{walkthroughId:'dismiss-test',isActive:true}}><Page/></ViewerActiveStateProvider>);
 const node=screen.getByText('Selected PDF text').firstChild!,range=document.createRange();range.selectNodeContents(node);
 act(()=>{window.getSelection()!.addRange(range);document.dispatchEvent(new Event('selectionchange'));});
 expect(textMarkupStore.get('dismiss-test').selection?.text).toBe('Selected PDF text');
 const trigger=screen.getByRole('button',{name:popup==='link'?'Add Hyperlink':'Set Highlight color'});fireEvent.pointerDown(trigger);fireEvent.click(trigger);
 const input=screen.getByRole('textbox',{name:popup==='link'?'Web address':'Hex color'});input.focus();if(popup==='link')fireEvent.change(input,{target:{value:'https://example.com'}});
 fireEvent.keyDown(input,{key:'Escape'});
 expect(screen.queryByRole('textbox',{name:popup==='link'?'Web address':'Hex color'})).toBeNull();
 expect(screen.getByRole('toolbar',{name:'Text markup toolbar'})).toBeTruthy();expect(textMarkupStore.get('dismiss-test').selection?.text).toBe('Selected PDF text');
 fireEvent.keyDown(document.body,{key:'Escape'});expect(textMarkupStore.get('dismiss-test').selection).toBeNull();expect(window.getSelection()?.rangeCount).toBe(0);expect(screen.queryByRole('toolbar',{name:'Text markup toolbar'})).toBeNull();
});
