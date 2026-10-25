'use client';
import {useEffect,type RefObject,type MutableRefObject} from 'react';
import {shouldIgnoreViewerHotkeyTarget} from './viewer-hotkeys';
import {clampViewerTransform} from './viewer-side-room';
import type {ViewerTransform} from './viewer-transform';
// Survey PDFViewer's view commands use the current viewport and preserve zoom.
export function useViewerCommandShortcuts({isActive,viewportRef,transformRef,layerNaturalRef,applyLiveTransform,onFitWidth,onFitHeight,onStopFit,notifyViewerInteraction}:{isActive:boolean;viewportRef:RefObject<HTMLElement|null>;transformRef:MutableRefObject<ViewerTransform>;layerNaturalRef:MutableRefObject<{w:number;h:number}>;applyLiveTransform:(next:ViewerTransform)=>void;onFitWidth:()=>void;onFitHeight:()=>void;onStopFit:()=>void;notifyViewerInteraction:()=>void}){
 useEffect(()=>{
  if(!isActive)return;
  const keydown=(event:KeyboardEvent)=>{
   if(event.defaultPrevented||event.altKey||shouldIgnoreViewerHotkeyTarget(event.target))return;
   const mod=event.metaKey||event.ctrlKey,key=event.key.toLowerCase();
   if(mod&&!event.shiftKey&&(key==='1'||key==='2'||key==='m')){event.preventDefault();if(key==='1')onFitWidth();else if(key==='2')onFitHeight();else onStopFit();return;}
   if(mod||event.shiftKey||(key!=='pageup'&&key!=='pagedown'))return;
   const viewport=viewportRef.current;if(!viewport)return;
   event.preventDefault();onStopFit();notifyViewerInteraction();
   const next={...transformRef.current,ty:transformRef.current.ty+(key==='pageup'?1:-1)*viewport.clientHeight*.9};
   applyLiveTransform(clampViewerTransform(next,viewport,layerNaturalRef.current));
  };
  window.addEventListener('keydown',keydown);return()=>window.removeEventListener('keydown',keydown);
 },[isActive,viewportRef,transformRef,layerNaturalRef,applyLiveTransform,onFitWidth,onFitHeight,onStopFit,notifyViewerInteraction]);
}
