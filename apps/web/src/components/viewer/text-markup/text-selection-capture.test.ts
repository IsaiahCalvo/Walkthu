// @vitest-environment jsdom
import {describe,it,expect,vi,afterEach} from 'vitest';
import {capturePdfTextSelection,usePdfTextSelectionCapture} from './use-pdf-text-selection';
import {renderHook,act} from '@testing-library/react';
import {createElement} from 'react';
import {ViewerActiveStateProvider} from '../viewer-active-state';
import {textMarkupStore} from './text-markup-store';
afterEach(()=>{document.body.innerHTML='';vi.restoreAllMocks();});
function fixture(){
 document.body.innerHTML='<div data-testid="viewer-viewport"><div data-pdf-asset-id="asset" data-page-key="floor:0"><div class="pdfjsTextLayer"><span>SELECT ME</span><span> LEAVE ME</span></div></div></div>';
 const viewer=document.body.firstElementChild as HTMLElement,shell=viewer.firstElementChild as HTMLDivElement,node=shell.querySelector('span')!.firstChild!;
 vi.spyOn(shell,'getBoundingClientRect').mockReturnValue({left:100,top:50,width:400,height:600,right:500,bottom:650} as DOMRect);
 const selected=document.createRange();selected.setStart(node,0);selected.setEnd(node,6);const selection=window.getSelection()!;selection.removeAllRanges();selection.addRange(selected);
 return {viewer,shell,node,selection};
}
describe('PDF DOM selection capture',()=>{
 it('reads selected text-node fragments and keeps only the selected rectangle',()=>{
  const {viewer,selection}=fixture();
  Object.defineProperty(Range.prototype,'getClientRects',{configurable:true,value:function(this:Range){return this.toString()==='SELECT'?[{left:140,right:260,top:170,bottom:194,width:120,height:24}]:[];}});
  const captured=capturePdfTextSelection(viewer,selection);expect(captured?.text).toBe('SELECT');expect(captured?.pages[0].quads).toEqual([[{xPct:.1,yPct:.2},{xPct:.4,yPct:.2},{xPct:.1,yPct:.24},{xPct:.4,yPct:.24}]]);
 });
 it('rejects selection owned by another cached viewer',()=>{
  const {selection}=fixture();const other=document.createElement('div');document.body.append(other);expect(capturePdfTextSelection(other,selection)).toBeNull();
 });
 it('maps a rotated mirrored page back to stored drawing coordinates',()=>{
  const {viewer,shell,selection}=fixture();shell.dataset.viewRotation='90';shell.dataset.mirrorH='true';
  Object.defineProperty(Range.prototype,'getClientRects',{configurable:true,value:()=>[{left:140,right:260,top:170,bottom:194}]});
  expect(capturePdfTextSelection(viewer,selection)?.pages[0].quads).toEqual([[{xPct:.2,yPct:.1},{xPct:.24,yPct:.1},{xPct:.2,yPct:.4},{xPct:.24,yPct:.4}]]);
 });
});

 it('keeps the captured range through link-form focus, then clears it on an outside press',()=>{
  const {shell,selection}=fixture();Object.defineProperty(Range.prototype,'getClientRects',{configurable:true,value:()=>[{left:140,right:260,top:170,bottom:194}]});
  textMarkupStore.set('focus-test',{selection:null});
  const {unmount}=renderHook(()=>usePdfTextSelectionCapture({current:shell},'text-select'),{wrapper:({children})=>createElement(ViewerActiveStateProvider,{value:{walkthroughId:'focus-test',isActive:true}},children)});
  act(()=>document.dispatchEvent(new Event('selectionchange')));expect(textMarkupStore.get('focus-test').selection?.text).toBe('SELECT');
  const form=document.createElement('div');form.dataset.textMarkupHost='';const input=document.createElement('input');form.append(input);document.body.append(form);
  act(()=>{input.dispatchEvent(new Event('pointerdown',{bubbles:true}));input.focus();selection.removeAllRanges();document.dispatchEvent(new Event('selectionchange'));});
  expect(textMarkupStore.get('focus-test').selection?.text).toBe('SELECT');
  act(()=>document.body.dispatchEvent(new Event('pointerdown',{bubbles:true})));expect(textMarkupStore.get('focus-test').selection).toBeNull();unmount();
 });
