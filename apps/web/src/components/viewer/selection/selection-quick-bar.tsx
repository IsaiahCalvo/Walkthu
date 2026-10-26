"use client";
import {importedMarkupKind} from "../imported-text-markup";
import {polyVertexOwnsDelete} from "./poly-vertex-key-owner";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {addWalkthroughEventListener} from "@/lib/walkthrough-events";
import {shouldIgnoreViewerHotkeyTarget} from "../viewer-hotkeys";
import {copySelectedMarks,pasteSelectedMarks} from "./selected-mark-menu";
import {selectedMarkStyle,selectedMarksUsePaintSwatch} from "./selected-mark-style";
import {SurveyColorControl} from "../survey/survey-color-control";
import {SurveyIcon} from "../survey/SurveyIcon";
import {runSelectedMarkCommand} from "./selected-mark-commands";
import {createPortal} from "react-dom";
import {computeSelectionQuickBarPosition,selectionKeepOut,QUICK_BAR_WIDTHS} from "../survey/utils/selectionQuickBar";
import {selectionCapabilities,selectionUnion,type SelectedMarkHost} from "./selected-mark-host";
import "../survey/SelectionQuickBar.css";

// Survey SelectionQuickBar's placement and command groups use the mounted page's host.
export function SelectionQuickBar({hosts,root}:{hosts:SelectedMarkHost[];root:HTMLElement|null}){
 const bar=useRef<HTMLDivElement>(null),[lineOpen,setLineOpen]=useState(false),[error,setError]=useState<string|null>(null);
 useEffect(()=>addWalkthroughEventListener("walkthrough.selection.mutation.failed",({detail})=>{if(detail.walkthroughId===hosts[0]?.walkthroughId)setError(detail.reason);}),[hosts]);
 const selection=selectionUnion(hosts.flatMap(h=>h.boxes));
 const canMutate=selectionCapabilities(hosts).mutate;
 const gesture=hosts.some(h=>h.gesture);
 useLayoutEffect(()=>{
  const owner=root?.closest('[data-testid="walkthrough-viewer"]');
  const chrome=Array.from(owner?.querySelectorAll<HTMLElement>('[data-testid="viewer-toolbar"], [data-testid="viewer-tool-subrow-slot"]')??[]);
  const place=()=>{
   const node=bar.current,rect=root?.getBoundingClientRect();if(!node||!selection||!rect)return;
   const bounds={left:Math.max(0,rect.left),right:Math.min(innerWidth,rect.right),top:Math.max(0,rect.top),bottom:Math.min(innerHeight,rect.bottom)};
   for(const row of chrome){const rowRect=row.getBoundingClientRect();if(rowRect.height>0&&rowRect.width>0)bounds.top=Math.max(bounds.top,rowRect.bottom);}
   const handles=Array.from(root?.querySelectorAll<SVGGraphicsElement>('[data-selected-mark-union] [data-rotation-handle="mtr"]')??[]).map(handle=>{const rect=handle.getBoundingClientRect(),matrix=handle.getScreenCTM(),x=Number(handle.dataset.turnCx),y=Number(handle.dataset.turnCy);return {rect,pill:true,centre:matrix?{x:matrix.a*x+matrix.c*y+matrix.e,y:matrix.b*x+matrix.d*y+matrix.f}:null};});
   const keep=selectionKeepOut({handles});
   const frames=Array.from(root?.querySelectorAll<SVGGraphicsElement>('[data-selected-mark-union] .svg-selection-overlay')??[]).map(frame=>frame.getBoundingClientRect()).filter(rect=>rect.width>0&&rect.height>0);
   const liveFrame=selectionUnion(frames.length?frames:[selection])!;
   const position=computeSelectionQuickBarPosition({selectionRect:{...liveFrame,right:liveFrame.left+liveFrame.width,bottom:liveFrame.top+liveFrame.height},bounds,barWidth:node.offsetWidth,barHeight:node.offsetHeight,preferBelow:keep.preferBelow,keepOut:keep.keepOut});
   node.dataset.visible=position&&!gesture?"true":"false";
   if(position){node.style.left=`${position.left}px`;node.style.top=`${position.top}px`;}
  };
  place();window.addEventListener("scroll",place,true);window.addEventListener("resize",place);
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(place);
  if(root)observer?.observe(root);for(const row of chrome)observer?.observe(row);
  return()=>{observer?.disconnect();window.removeEventListener("scroll",place,true);window.removeEventListener("resize",place);};
 },[root,selection,gesture]);
 useEffect(()=>{
  if(!lineOpen)return;
  const dismiss=(event:KeyboardEvent|PointerEvent)=>{
   if(event instanceof KeyboardEvent){if(event.key!=="Escape")return;event.preventDefault();event.stopImmediatePropagation();}
   else if(event.target instanceof Node&&bar.current?.contains(event.target))return;
   setLineOpen(false);
  };
  window.addEventListener("keydown",dismiss,true);window.addEventListener("pointerdown",dismiss,true);
  return()=>{window.removeEventListener("keydown",dismiss,true);window.removeEventListener("pointerdown",dismiss,true);};
 },[lineOpen]);
 useEffect(()=>{
  if(!hosts.length||!root)return;
  const key=(event:KeyboardEvent)=>{
   if(event.defaultPrevented||shouldIgnoreViewerHotkeyTarget(event.target)||hosts.some(host=>host.pending))return;
   if(polyVertexOwnsDelete(root,event.key))return;
   const step=event.shiftKey?10:1;
   if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key)){
    event.preventDefault();event.stopImmediatePropagation();void runSelectedMarkCommand(hosts,{type:"transform",transform:{kind:"move",dx:event.key==="ArrowLeft"?-step:event.key==="ArrowRight"?step:0,dy:event.key==="ArrowUp"?-step:event.key==="ArrowDown"?step:0}});return;
   }
   if(event.key==="Delete"||event.key==="Backspace"){event.preventDefault();event.stopImmediatePropagation();void runSelectedMarkCommand(hosts,{type:"delete"});return;}
   if(!(event.metaKey||event.ctrlKey)||event.altKey)return;
   const key=event.key.toLowerCase();if(!["d","c","x","v"].includes(key))return;
   event.preventDefault();event.stopImmediatePropagation();
   if(key==="c"||key==="x")copySelectedMarks(hosts);
   if(key==="x")void runSelectedMarkCommand(hosts,{type:"delete"});
   if(key==="d")void runSelectedMarkCommand(hosts,{type:"duplicate"});
   if(key==="v")void pasteSelectedMarks(hosts);
  };
  window.addEventListener("keydown",key,true);return()=>window.removeEventListener("keydown",key,true);
 },[hosts,root]);
 if(!selection||!hosts.length)return null;
 const sharedStyle=selectedMarkStyle(hosts,'box'),swatch=selectedMarksUsePaintSwatch(hosts);
 const paint=hosts.every(h=>h.paint),duplicate=hosts.every(h=>h.duplicate);
 const run=(command:"remove"|"duplicate")=>{if(!canMutate&&command!=="duplicate")return;if(hosts.some(host=>host.pending))return;void runSelectedMarkCommand(hosts,{type:command==="remove"?"delete":"duplicate"}).then(result=>setError(result.ok?null:result.reason??"Could not save selection."));};
 const patch=(value:Parameters<NonNullable<SelectedMarkHost["paint"]>>[0])=>{if(canMutate)void runSelectedMarkCommand(hosts,{type:"paint",paintRole:"box",patch:value}).then(result=>setError(result.ok?null:result.reason??"Could not save selection."));};
 return createPortal(<div ref={bar} role="toolbar" aria-label="Selection actions" data-selection-quick-bar data-visible="false" className="survey-controls selection-quick-bar" style={{position:"fixed",zIndex:5700}} onPointerDown={e=>e.stopPropagation()}>
 {paint&&!hosts.some(host=>host.locked)?<><span className="selection-quick-bar__group" data-annotation-color-trigger><SurveyColorControl color={sharedStyle?.color??"#111827"} mixed={sharedStyle?.mixed?.color} opacity={sharedStyle?.opacity??1} label={swatch?"Border and fill colors":"Selection color"} quick paint={swatch?{mixed:Boolean(sharedStyle?.mixed?.color||sharedStyle?.mixed?.fillColor||sharedStyle?.mixed?.opacity||sharedStyle?.mixed?.fillOpacity),fill:sharedStyle?.shapeStyle?.fillColor==="none"?"transparent":sharedStyle?.shapeStyle?.fillColor??"transparent",fillOpacity:sharedStyle?.shapeStyle?.fillOpacity??1,border:sharedStyle?.color??"#111827",onFillChange:(fillColor,fillOpacity,meta)=>{if(meta?.phase!=="preview")patch({fillColor:fillColor==="transparent"?"none":fillColor,fillOpacity});}}:undefined} onChange={(color,opacity,meta)=>{if(meta?.phase!=="preview")patch({color,opacity});}}/></span><span className="selection-quick-bar__divider"/></>:null}
 {paint&&!hosts.some(host=>host.data?.native?.some(annotation=>annotation.stroke.textMarkup)||host.data?.imported?.annotations.some(annotation=>importedMarkupKind(annotation.subtype)))&&!hosts.some(host=>host.locked)?<><span className="selection-quick-bar__group" data-selection-quick-line><button type="button" aria-label={sharedStyle?.mixed?.width?"Line (Width: Mixed)":"Line"} aria-haspopup="dialog" aria-expanded={lineOpen} className={`selection-quick-bar__button${lineOpen?" is-open":""}`} onClick={()=>setLineOpen(!lineOpen)}><SurveyIcon name="lineSampleSolid" size={20}/></button></span><span className="selection-quick-bar__divider"/>{lineOpen?<div data-selection-quick-bar-popover data-side="below" role="dialog" aria-label="Line" className="selection-quick-bar__popover"><div className="selection-quick-bar__widths" role="group" aria-label="Line width">{sharedStyle?.mixed?.width?<span>Width: Mixed</span>:null}{QUICK_BAR_WIDTHS.map(width=><button key={width} type="button" className="selection-quick-bar__width" aria-label={`Width ${width} pt`} aria-pressed={!sharedStyle?.mixed?.width&&sharedStyle?.widthPx===width*4/3} onClick={()=>patch({widthPx:width*4/3})}><span className="selection-quick-bar__width-line" style={{height:Math.min(6,width)}}/><span className="selection-quick-bar__width-label">{width}</span></button>)}</div><div className="selection-quick-bar__styles" role="group" aria-label="Line style">{(["solid","dashed","dotted","cloud"] as const).map(lineStyle=><button key={lineStyle} type="button" className="selection-quick-bar__style" aria-pressed={!sharedStyle?.mixed?.lineStyle&&(sharedStyle?.lineStyle??"solid")===lineStyle} onClick={()=>patch({lineStyle})}><SurveyIcon name={`lineSample${lineStyle[0]!.toUpperCase()+lineStyle.slice(1)}`} size={24}/><span>{lineStyle[0]!.toUpperCase()+lineStyle.slice(1)}</span></button>)}</div></div>:null}</>:null}
 {duplicate?<button type="button" aria-label="Duplicate" disabled={hosts.some(host=>host.pending)} className="selection-quick-bar__button" onClick={()=>run("duplicate")}><SurveyIcon name="duplicate" size={18}/></button>:null}
 {!hosts.some(host=>host.locked)?<button type="button" aria-label="Delete" disabled={!canMutate} className="selection-quick-bar__button" onClick={()=>run("remove")}><SurveyIcon name="trash" size={18}/></button>:null}
 <span className="selection-quick-bar__divider" aria-hidden="true"/>
 <button type="button" aria-label="More" disabled={hosts.some(h=>h.pending)} className="selection-quick-bar__button" onClick={e=>{const rect=e.currentTarget.getBoundingClientRect();
 const page=Array.from(root?.querySelectorAll<HTMLElement>("[data-page-key]")??[]).find(node=>node.dataset.pageKey===hosts[0]?.pageKey);
 const pageRect=page?.getBoundingClientRect(),viewerRect=root?.getBoundingClientRect();
 const roomBelow=Math.min(pageRect?.bottom??Infinity,viewerRect?.bottom??innerHeight,innerHeight)-rect.bottom;
 hosts[0]?.more(roomBelow>=320?{x:rect.left,y:rect.bottom+4}:{x:rect.right+4,y:rect.top});}}><SurveyIcon name="more" size={18}/></button>
 {error?<span role="status">{error}</span>:null}
 </div>,document.body);
}
