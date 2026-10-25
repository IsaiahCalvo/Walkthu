// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,describe,expect,it} from 'vitest';
import {ShortcutHelp} from './shortcut-help';
import {useViewerToolState} from './use-viewer-tool-state';
import {resetShortcut} from './survey/utils/customKeyboardShortcuts';
function Harness({active=true}:{active?:boolean}) {const {activeTool}=useViewerToolState({initialTool:'select',readonly:false,isActive:active});return <><button>Canvas focus</button><output>{activeTool}</output><input aria-label="PDF form"/><ShortcutHelp isActive={active} supportedChords={['mod+1']}/></>;}
afterEach(()=>{cleanup();resetShortcut('p');});
describe('Survey shortcut help in a cached viewer',()=>{
 it('lists real source tools, omits excluded source tools, and remaps a tool without leaking into inputs',async()=>{
  render(<Harness/>);fireEvent.keyDown(window,{key:'?'});
  expect(screen.getByRole('dialog')).toBeTruthy();expect(screen.getByText('Pan')).toBeTruthy();expect(screen.queryByText('Counter')).toBeNull();expect(screen.queryByText('Print')).toBeNull();expect(screen.getByText('Fit width')).toBeTruthy();
  const field=screen.getByLabelText('Shortcut for Pen');fireEvent.focus(field);fireEvent.keyDown(field,{key:'b'});
  fireEvent.click(screen.getByRole('button',{name:'Close keyboard shortcuts'}));
  await waitFor(()=>expect(document.querySelector('[data-keyboard-shortcuts-modal]')).toBeNull());
  fireEvent.keyDown(window,{key:'p'});expect(screen.getByRole('status').textContent).toBe('select');
  fireEvent.keyDown(screen.getByLabelText('PDF form'),{key:'b'});expect(screen.getByRole('status').textContent).toBe('select');
  fireEvent.keyDown(window,{key:'b'});expect(screen.getByRole('status').textContent).toBe('pen');
 });
 it('keeps one active viewer and leaves PDF form typing alone',()=>{
  const result=render(<Harness active={false}/>);fireEvent.keyDown(window,{key:'?'});expect(screen.queryByRole('dialog')).toBeNull();
  result.rerender(<Harness/>);fireEvent.keyDown(screen.getByLabelText('PDF form'),{key:'?'});expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.keyDown(window,{key:'m'});expect(screen.getByRole('status').textContent).toBe('pan');
 });
 it('conflict checks prevent stealing Node from its N shortcut',()=>{
  render(<Harness/>);fireEvent.keyDown(window,{key:'?'});const field=screen.getByLabelText('Shortcut for Pen');fireEvent.focus(field);fireEvent.keyDown(field,{key:'n'});expect(screen.getByRole('alert').textContent).toContain('already used');
 });
});
