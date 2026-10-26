// @vitest-environment jsdom
import {render,screen,cleanup,fireEvent} from '@testing-library/react';
import {it,expect,vi,afterEach} from 'vitest';
vi.mock('./selected-mark-commands',()=>({runSelectedMarkCommand:vi.fn()}));
import {SelectionQuickBar} from './selection-quick-bar';
import type {SelectedMarkHost} from './selected-mark-host';
afterEach(cleanup);
it('separates the action group from More like Survey',()=>{
 const hosts=[{walkthroughId:'w',boxes:[{left:20,top:20,width:40,height:40}],duplicate:vi.fn(),pending:false,locked:false,gesture:false}] as unknown as SelectedMarkHost[];
 render(<SelectionQuickBar hosts={hosts} root={document.body}/>);
 expect(screen.getByRole('button',{name:'More'}).previousElementSibling?.className).toBe('selection-quick-bar__divider');
});
it.each([{bottom:650,want:{x:240,y:252}},{bottom:500,want:{x:272,y:220}}])('opens More below when page room allows, otherwise beside: $bottom',({bottom,want})=>{
 const root=document.createElement('div'),page=document.createElement('div');page.dataset.pageKey='floor:0';root.append(page);document.body.append(root);
 const rect=(left:number,top:number,width:number,height:number)=>DOMRect.fromRect({x:left,y:top,width,height});
 root.getBoundingClientRect=()=>rect(0,0,1000,700);page.getBoundingClientRect=()=>rect(0,0,1000,bottom);
 const more=vi.fn();const hosts=[{key:'m',pageKey:'floor:0',walkthroughId:'w',kind:'imported',boxes:[{left:200,top:150,width:40,height:40}],pending:false,locked:false,gesture:false,more}] as unknown as SelectedMarkHost[];
 const view=render(<SelectionQuickBar hosts={hosts} root={root}/>);
 const button=screen.getByRole('button',{name:'More'});button.getBoundingClientRect=()=>rect(240,220,28,28);fireEvent.click(button);
 expect(more).toHaveBeenCalledWith(want);view.unmount();root.remove();
});
it('shows a mixed border/fill swatch and no false current width for a Square plus pen',()=>{
 const common={walkthroughId:'w',boxes:[{left:20,top:20,width:40,height:40}],paint:vi.fn(),pending:false,locked:false,gesture:false};
 const hosts=[{...common,data:{native:[{kind:'pen',stroke:{color:'#ff0000',widthPx:2,opacity:1}}]}},{...common,data:{imported:{annotations:[{subtype:'Square',metadata:{color:'#0000ff',borderWidth:3},style:{fillColor:'#00ff00'}}]}}}] as unknown as SelectedMarkHost[];
 render(<SelectionQuickBar hosts={hosts} root={document.body}/>);expect(screen.getByRole('button',{name:'Border and fill colors (mixed)'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Line (Width: Mixed)'}));expect(screen.getByText('Width: Mixed')).toBeTruthy();expect(document.querySelector('.selection-quick-bar__width[aria-pressed=true]')).toBeNull();
});

import {runSelectedMarkCommand} from './selected-mark-commands';
it('does not claim keyboard commands before a viewer root is mounted',()=>{vi.mocked(runSelectedMarkCommand).mockClear();const hosts=[{walkthroughId:'w',boxes:[{left:0,top:0,width:20,height:20}],pending:false,locked:false,gesture:false}] as unknown as SelectedMarkHost[];render(<SelectionQuickBar hosts={hosts} root={null}/>);fireEvent.keyDown(window,{key:'ArrowRight'});expect(runSelectedMarkCommand).not.toHaveBeenCalled();});
it('places the floating bar below a top-page selection when the full markup subrow occupies the space above',()=>{
 const owner=document.createElement('div');owner.dataset.testid='walkthrough-viewer';
 const root=document.createElement('div'),strip=document.createElement('div');strip.dataset.testid='viewer-tool-subrow-slot';owner.append(root,strip);document.body.append(owner);
 const rect=(left:number,top:number,width:number,height:number)=>({left,top,right:left+width,bottom:top+height,x:left,y:top,width,height,toJSON:()=>({})});
 vi.spyOn(root,'getBoundingClientRect').mockReturnValue(rect(0,70,1000,630));vi.spyOn(strip,'getBoundingClientRect').mockReturnValue(rect(0,70,1000,96));
 const height=vi.spyOn(HTMLElement.prototype,'offsetHeight','get').mockReturnValue(36),width=vi.spyOn(HTMLElement.prototype,'offsetWidth','get').mockReturnValue(180);
 const hosts=[{walkthroughId:'w',boxes:[{left:400,top:180,width:180,height:18}],pending:false,locked:false,gesture:false}] as unknown as SelectedMarkHost[];
 const view=render(<SelectionQuickBar hosts={hosts} root={root}/>);const bar=screen.getByRole('toolbar',{name:'Selection actions'});
 expect(Number.parseFloat(bar.style.top)).toBeGreaterThanOrEqual(198);
 view.unmount();owner.remove();height.mockRestore();width.mockRestore();
});
it('leaves Delete and Backspace to a focused polygon vertex',()=>{
 vi.mocked(runSelectedMarkCommand).mockClear();
 const root=document.createElement('div');root.innerHTML='<svg><g data-poly-selection="polygon"><circle data-poly-vertex-focused="true"/></g></svg>';document.body.append(root);
 const hosts=[{walkthroughId:'w',boxes:[{left:0,top:0,width:20,height:20}],pending:false,locked:false,gesture:false}] as unknown as SelectedMarkHost[];
 const view=render(<SelectionQuickBar hosts={hosts} root={root}/>);
 fireEvent.keyDown(window,{key:'Delete'});fireEvent.keyDown(window,{key:'Backspace'});
 expect(runSelectedMarkCommand).not.toHaveBeenCalled();view.unmount();root.remove();
});
