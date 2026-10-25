'use client';
import {useEffect,type RefObject} from 'react';
import {pageViewFromElement} from '@/lib/page-view-transform';
import type {TextMarkupQuad} from '@/lib/annotation-text-markup';
import {useViewerActiveState} from '../viewer-active-state';
import {clientRectToNormalizedQuad} from './text-markup-model';
import {textMarkupStore,type TextSelection} from './text-markup-store';
import {mergeLineQuads} from '../survey/utils/pdfTextMarkup';
/** Capture only actual selected text-node rectangles, not their parent span boxes. */
export function capturePdfTextSelection(viewer:HTMLElement,selection:Selection):TextSelection|null {
 if(selection.isCollapsed||!selection.rangeCount||!selection.anchorNode||!viewer.contains(selection.anchorNode)||!selection.focusNode||!viewer.contains(selection.focusNode))return null;
 const range=selection.getRangeAt(0),pages:TextSelection['pages']=[],rectangles:DOMRect[]=[];
 for(const shell of viewer.querySelectorAll<HTMLElement>('[data-pdf-asset-id][data-page-key]')){
  const layer=shell.querySelector<HTMLElement>('.pdfjsTextLayer');if(!layer)continue;
  const pageRect=shell.getBoundingClientRect();if(!pageRect.width||!pageRect.height)continue;
  const view=pageViewFromElement(shell),quads:TextMarkupQuad[]=[],texts:string[]=[];
  const walker=document.createTreeWalker(layer,NodeFilter.SHOW_TEXT);
  for(let node=walker.nextNode();node;node=walker.nextNode()){
   if(!range.intersectsNode(node)||!node.textContent)continue;
   const partial=document.createRange();partial.selectNodeContents(node);
   if(range.startContainer===node)partial.setStart(node,range.startOffset);
   if(range.endContainer===node)partial.setEnd(node,range.endOffset);
   if(partial.collapsed)continue;
   texts.push(partial.toString());
   for(const rect of Array.from(partial.getClientRects())){
    const quad=clientRectToNormalizedQuad(rect,pageRect,view);if(quad){quads.push(quad);rectangles.push(rect);}
   }
  }
  // Survey merges touching glyph rectangles on the same line. Use normalized
  // tolerance scaled to the page so zoom cannot change the saved geometry.
  const merged=mergeLineQuads(quads.map(q=>({x1:q[0].xPct,y1:q[0].yPct,x2:q[1].xPct,y2:q[1].yPct,x3:q[2].xPct,y3:q[2].yPct,x4:q[3].xPct,y4:q[3].yPct})),.0005).map(q=>[{xPct:q.x1,yPct:q.y1},{xPct:q.x2,yPct:q.y2},{xPct:q.x3,yPct:q.y3},{xPct:q.x4,yPct:q.y4}] as TextMarkupQuad);
  if(merged.length){const key=shell.dataset.pageKey!,colon=key.lastIndexOf(':');pages.push({assetId:shell.dataset.pdfAssetId,floorId:key.slice(0,colon),pageIndex:Number(key.slice(colon+1)),pageNumber:Number(key.slice(colon+1))+1,quads:merged,text:texts.join('')});}
 }
 if(!pages.length)return null;
 const left=Math.min(...rectangles.map(r=>r.left)),top=Math.min(...rectangles.map(r=>r.top));
 return {pages,text:pages.map(p=>p.text).join('\n'),anchor:{left,top,width:Math.max(...rectangles.map(r=>r.right))-left,height:Math.max(...rectangles.map(r=>r.bottom))-top}};
}
export function usePdfTextSelectionCapture(ref:RefObject<HTMLDivElement|null>,activeTool:string){
 const active=useViewerActiveState();
 useEffect(()=>{
  if(!active.isActive||!active.walkthroughId||!['text-select','pan'].includes(activeTool))return;
  const id=active.walkthroughId;
  let preservingMarkup = false;
  const onPointerDown=(event:PointerEvent)=>{const target=event.target instanceof Element?event.target:null;preservingMarkup=Boolean(target?.closest('[data-text-markup-host], [data-text-selection-quick-menu], [data-rich-text-toolbar]'));if(!preservingMarkup&&!target?.closest('.pdfjsTextLayer'))textMarkupStore.set(id,{selection:null});};
  const onKeyDown=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!event.defaultPrevented){preservingMarkup=false;textMarkupStore.set(id,{selection:null});window.getSelection()?.removeAllRanges();}};
  const capture=()=>{
   const shell=ref.current,selection=window.getSelection();if(!shell||!selection)return;
   const anchor=selection.anchorNode;
   if(!anchor||selection.isCollapsed){if(!preservingMarkup&&!document.activeElement?.closest('[data-text-markup-host]'))textMarkupStore.set(id,{selection:null});return;}
   // Exactly the page containing the anchor publishes a multi-page snapshot.
   if(!shell.contains(anchor))return;
   const viewer=shell.closest<HTMLElement>('[data-testid="viewer-viewport"]');if(!viewer)return;
   const result=capturePdfTextSelection(viewer,selection);textMarkupStore.set(id,{selection:result,error:null});
  };
  document.addEventListener('selectionchange',capture);document.addEventListener('pointerup',capture);document.addEventListener('pointerdown',onPointerDown,true);document.addEventListener('keydown',onKeyDown);
  return ()=>{document.removeEventListener('selectionchange',capture);document.removeEventListener('pointerup',capture);document.removeEventListener('pointerdown',onPointerDown,true);document.removeEventListener('keydown',onKeyDown);textMarkupStore.set(id,{selection:null});};
 },[active.isActive,active.walkthroughId,activeTool,ref]);
}
