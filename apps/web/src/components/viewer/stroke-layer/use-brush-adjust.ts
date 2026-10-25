"use client";
import {useEffect, useLayoutEffect, useRef, type RefObject} from 'react';
import type {ToolId} from '../viewer-toolbar';
import {canvasLengthToPoints,pointsToCanvasLength} from '../viewer-zoom-units';
import {registerBrushAdjustSource} from '../survey/utils/brushAdjustGesture';
import {getStrokeStyleStore} from './stroke-style-store';

export function useBrushAdjust({containerRef,activeTool,enabled}:{containerRef:RefObject<SVGSVGElement|null>;activeTool:ToolId;enabled:boolean}) {
 const current=useRef({activeTool,enabled});
 useLayoutEffect(()=>{current.current={activeTool,enabled};},[activeTool,enabled]);
 useEffect(()=>registerBrushAdjustSource(()=>{
  const {activeTool:tool,enabled:allowed}=current.current;
  const state=getStrokeStyleStore().getState();
  const eraser=tool==='eraser';
  const style=tool==='highlighter'?state.highlighter:state.pen;
  return {enabled:allowed,container:containerRef.current?.closest('[data-page-key]')??null,
   tool:tool.startsWith('shape-')?tool.slice(6):tool,
   width:canvasLengthToPoints(eraser?state.eraser.radiusPx*2:style.widthPx),
   opacity:eraser?100:style.opacity*100,color:style.color,minWidth:1,maxWidth:eraser?100:50,decimals:1,
   pageUnitsPerPoint:pointsToCanvasLength(1),
   onCommit:({width,opacity})=>{
    if(!current.current.enabled || current.current.activeTool!==tool)return;
    if(eraser){if(width!==null)getStrokeStyleStore().setEraserSettings({radiusPx:pointsToCanvasLength(width)/2});return;}
    const patch={...(width!==null?{widthPx:pointsToCanvasLength(width)}:{}),...(opacity!==null?{opacity:opacity/100}:{})};
    if(tool==='highlighter')getStrokeStyleStore().setHighlighterStyle(patch);else getStrokeStyleStore().setPenStyle(patch);
   }};
 }),[containerRef]);
}
