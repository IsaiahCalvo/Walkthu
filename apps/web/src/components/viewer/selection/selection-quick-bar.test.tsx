// @vitest-environment jsdom
import {render,screen,cleanup,fireEvent} from '@testing-library/react';
import {it,expect,vi,afterEach} from 'vitest';
vi.mock('./selected-mark-commands',()=>({runSelectedMarkCommand:vi.fn()}));
import {SelectionQuickBar} from './selection-quick-bar';
import type {SelectedMarkHost} from './selected-mark-host';
afterEach(cleanup);
it('shows a mixed border/fill swatch and no false current width for a Square plus pen',()=>{
 const common={walkthroughId:'w',boxes:[{left:20,top:20,width:40,height:40}],paint:vi.fn(),pending:false,locked:false,gesture:false};
 const hosts=[{...common,data:{native:[{kind:'pen',stroke:{color:'#ff0000',widthPx:2,opacity:1}}]}},{...common,data:{imported:{annotations:[{subtype:'Square',metadata:{color:'#0000ff',borderWidth:3},style:{fillColor:'#00ff00'}}]}}}] as unknown as SelectedMarkHost[];
 render(<SelectionQuickBar hosts={hosts} root={document.body}/>);expect(screen.getByRole('button',{name:'Border and fill colors (mixed)'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Line (Width: Mixed)'}));expect(screen.getByText('Width: Mixed')).toBeTruthy();expect(document.querySelector('.selection-quick-bar__width[aria-pressed=true]')).toBeNull();
});

import {runSelectedMarkCommand} from './selected-mark-commands';
it('does not claim keyboard commands before a viewer root is mounted',()=>{vi.mocked(runSelectedMarkCommand).mockClear();const hosts=[{walkthroughId:'w',boxes:[{left:0,top:0,width:20,height:20}],pending:false,locked:false,gesture:false}] as unknown as SelectedMarkHost[];render(<SelectionQuickBar hosts={hosts} root={null}/>);fireEvent.keyDown(window,{key:'ArrowRight'});expect(runSelectedMarkCommand).not.toHaveBeenCalled();});
