"use client";
import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react';
import {createPortal} from 'react-dom';
import type {AnnotationRecord} from '@/lib/walkthroughs';
import type {AnnotationStroke} from '@/app/actions/annotation-actions';
import {HANDLE_FILL,HANDLE_RING,HANDLE_RADIUS} from '../survey/utils/handleStyle';
import {clampInverseScale} from '../survey/utils/svgTransformMath';
import {resolveHandleHitPadPageSize} from '../survey/utils/handleHitPad';
import useInputModality from '../survey/hooks/useInputModality';
import {movePolyVertexPoints} from '../survey/utils/polyDraft';
import {canRemovePolyVertex,removePolyVertex,insertPolyVertex,insertVertexOnNearestEdge,polyVertexMenuLayout,createPolyEdgePressGate,type PolyPoint} from '../survey/utils/polyVertices';
import {clientPointInSvg} from '../selection/stroke-transform-interaction';
import {editablePoly,strokeWithPolyPoints,polyCloudFrame} from './poly-edit-model';
import {annotationSnapEndpoints,snapAnnotationVertex,type VertexSnapProps} from './annotation-snapping';
import {deriveMidpointFromPointer} from '../survey/utils/lineDragMath';

type Press=ReactPointerEvent<SVGElement>;
type Menu={x:number;y:number;touch:boolean;vertexIndex?:number;edge?:{segmentIndex:number;t:number}};
type Drag={pointerId:number;annotation:AnnotationRecord;stroke:AnnotationStroke;points:PolyPoint[];index:number;start:PolyPoint;next:AnnotationStroke|null;inserted:boolean;snapEndpoints:PolyPoint[]};

// Vertex artwork, hit pads, edge insertion and menus follow Survey's
// SVGAnnotationLayer. Geometry is stored in Walkthru's page coordinates.
export function PolySelectionControls({annotation,stroke,width,height,inverseScale,enabled,onPreview,onCommit,onMoveShape,onCancelMove,snapAnnotations=[],onSnap}:{
 annotation:AnnotationRecord;stroke:AnnotationStroke;width:number;height:number;inverseScale:number;enabled:boolean;
 onPreview:(stroke:AnnotationStroke|null)=>void;onCommit:(annotation:AnnotationRecord,stroke:AnnotationStroke)=>void;
 onMoveShape:(event:Press)=>void;onCancelMove:()=>void;
}&VertexSnapProps) {
 const inputKind=useInputModality();
 const [pressGate]=useState(createPolyEdgePressGate);
 const [focused,setFocused]=useState<number|null>(null),[menu,setMenu]=useState<Menu|null>(null),[dragging,setDragging]=useState(false);
 const drag=useRef<Drag|null>(null),held=useRef<{timer:ReturnType<typeof setTimeout>;start:PolyPoint}|null>(null);
 const root=useRef<SVGGElement>(null),menuRef=useRef<HTMLDivElement>(null);
 const callbacks=useRef({onPreview,onCommit,onCancelMove,onSnap});
 useEffect(()=>{callbacks.current={onPreview,onCommit,onCancelMove,onSnap};});
 const obj=editablePoly(stroke,width,height);
 const clearHold=()=>{if(held.current)clearTimeout(held.current.timer);held.current=null;pressGate.end();};
 const cancel=()=>{clearHold();drag.current=null;setDragging(false);callbacks.current.onCancelMove();callbacks.current.onPreview(null);onSnap?.(null);};
 useEffect(()=>()=>{if(held.current)clearTimeout(held.current.timer);callbacks.current.onPreview(null);callbacks.current.onSnap?.(null);},[]);
 const eraseVertex=(index:number)=>{
  if(!enabled||!obj)return;
  const next=removePolyVertex(obj,index),changed=next&&strokeWithPolyPoints(stroke,next.points,width,height);
  if(changed)onCommit(annotation,changed);setFocused(null);setMenu(null);
 };
 useEffect(()=>{
  if(!enabled)return;
  const key=(event:KeyboardEvent)=>{
   if(event.target instanceof Element&&event.target.closest('input,textarea,[contenteditable="true"]'))return;
   if(event.key==='Escape'&&drag.current){event.preventDefault();event.stopImmediatePropagation();setMenu(null);cancel();return;}
   if(event.key==='Escape'&&menu){setMenu(null);setFocused(null);return;}
   if(focused!==null&&(event.key==='Delete'||event.key==='Backspace')){event.preventDefault();event.stopImmediatePropagation();eraseVertex(focused);}
  };
  window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);
 });
 useEffect(()=>{
  if(focused===null)return;
  const outside=(event:PointerEvent)=>{if(!(event.target instanceof Element)||!event.target.closest('[data-poly-vertex-index],[data-poly-vertex-menu]'))setFocused(null);};
  window.addEventListener('pointerdown',outside,true);return()=>window.removeEventListener('pointerdown',outside,true);
 },[focused]);
 useEffect(()=>{
  if(!menu)return;
  const outside=(event:PointerEvent)=>{if(!menuRef.current?.contains(event.target as Node))setMenu(null);};
  const key=(event:KeyboardEvent)=>{if(event.key==='Escape')setMenu(null);};
  document.addEventListener('pointerdown',outside,true);window.addEventListener('keydown',key,true);
  return()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('keydown',key,true);};
 },[menu]);
 if(!obj)return null;
 const cloudFrame=polyCloudFrame(stroke,width,height);
 const worldPoints=obj.points,vHandleIs=clampInverseScale(inverseScale),vHandleR=HANDLE_RADIUS*vHandleIs;
 const neighbourSpacing=worldPoints.reduce((best,p,i)=>{const previous=worldPoints[(i+worldPoints.length-1)%worldPoints.length]!;const gap=Math.hypot(p.x-previous.x,p.y-previous.y);return gap>0?Math.min(best,gap):best;},Infinity);
 const hitRadius=resolveHandleHitPadPageSize({inputKind,inverseScale:vHandleIs,neighbourSpacingPageUnits:neighbourSpacing,minPadPageUnits:vHandleR*2})/2;
 const point=(event:Press)=>{const svg=event.currentTarget.ownerSVGElement;return svg?clientPointInSvg(svg,event.clientX,event.clientY):null;};
 const start=(event:Press,index:number,insert=false)=>{
  event.preventDefault();event.stopPropagation();if(!enabled||event.button!==0)return;
  setMenu(null);clearHold();
  if(event.ctrlKey||event.metaKey){onMoveShape(event);return;}
  if(!insert&&event.altKey&&event.pointerType!=='touch'&&event.pointerType!=='pen'){eraseVertex(index);return;}
  const startPoint=point(event);if(!startPoint)return;
  const next=insert?insertPolyVertex(obj,index,.5):obj;if(!next)return;
  const vertex=insert?index+1:index;
  drag.current={pointerId:event.pointerId,annotation,stroke,points:next.points,index:vertex,start:startPoint,next:insert?strokeWithPolyPoints(stroke,next.points,width,height):null,inserted:insert,snapEndpoints:[...annotationSnapEndpoints(snapAnnotations.filter(mark=>mark.id!==annotation.id),width,height),...next.points.filter((_,i)=>i!==vertex)]};
  setFocused(vertex);setDragging(true);
  if(insert)onPreview(drag.current.next);
  try{root.current?.setPointerCapture(event.pointerId);}catch{}
  if(!insert)startHold(event,{vertexIndex:index});
 };
 const move=(event:Press)=>{
  if(held.current&&Math.hypot(event.clientX-held.current.start.x,event.clientY-held.current.start.y)>8)clearHold();
  const session=drag.current;if(!session||session.pointerId!==event.pointerId)return;
  event.preventDefault();event.stopPropagation();
  const p=point(event);if(!p)return;
  if(!session.inserted&&Math.hypot(p.x-session.start.x,p.y-session.start.y)<.5*inverseScale)return;
  const original=session.points[session.index]!,at=deriveMidpointFromPointer(session.start,p,original);
  const neighbour=session.index>0?session.points[session.index-1]:session.points[obj.type==='polygon'?session.points.length-1:1];
  const snapped=snapAnnotationVertex(neighbour??null,at,session.snapEndpoints,inverseScale,event);onSnap?.(snapped.endpoint);
  const points=movePolyVertexPoints(session.points,session.index,snapped.point),next=strokeWithPolyPoints(session.stroke,points,width,height);
  if(next){session.next=next;onPreview(next);}
 };
 const end=(event:Press)=>{
  clearHold();const session=drag.current;if(!session||session.pointerId!==event.pointerId)return;
  move(event);event.preventDefault();event.stopPropagation();drag.current=null;setDragging(false);
  try{root.current?.releasePointerCapture(event.pointerId);}catch{}
  if(session.next)onCommit(session.annotation,session.next);onPreview(null);onSnap?.(null);
 };
 const edge=(event:ReactPointerEvent<SVGElement>|React.MouseEvent<SVGElement>)=>{
  const svg=event.currentTarget.ownerSVGElement,p=svg?clientPointInSvg(svg,event.clientX,event.clientY):null;
  return p?insertVertexOnNearestEdge(worldPoints,p,(hitRadius||vHandleR*2),{closed:obj.type==='polygon'}):null;
 };
 const startHold=(event:Press,target:Pick<Menu,'vertexIndex'|'edge'>)=>{
  if(event.pointerType!=='pen'&&event.pointerType!=='touch')return;
  const at={x:event.clientX,y:event.clientY},token=pressGate.arm(at.x,at.y);
  if(!token)return;
  if(held.current)clearTimeout(held.current.timer);
  held.current={start:at,timer:setTimeout(()=>{
   held.current=null;
   if(!pressGate.fire(token))return;
   drag.current=null;setDragging(false);onCancelMove();onPreview(null);
   setMenu({...at,...target,touch:true});
  },500)};
 };
 const commitInsert=(segmentIndex:number,t:number)=>{
  if(!enabled)return;const next=insertPolyVertex(obj,segmentIndex,t),changed=next&&strokeWithPolyPoints(stroke,next.points,width,height);
  if(changed){onCommit(annotation,changed);setFocused(segmentIndex+1);}setMenu(null);
 };
 const menuLayout=menu?polyVertexMenuLayout({...menu,viewportWidth:window.innerWidth,viewportHeight:window.innerHeight}):null;
 return <>
  <g ref={root} data-poly-selection={annotation.id} data-no-pan="" onPointerMove={move} onPointerUp={end} onPointerCancel={event=>{event.stopPropagation();cancel();}}>
   {cloudFrame&&<rect data-cloud-frame="true" x={cloudFrame.left} y={cloudFrame.top} width={cloudFrame.width} height={cloudFrame.height} fill="none" stroke={HANDLE_RING} strokeWidth={2} strokeDasharray="4,4" vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
   {!dragging&&<polyline data-poly-edge-hit="true" points={[...worldPoints,...(obj.type==='polygon'?[worldPoints[0]!]:[])].map(p=>`${p.x},${p.y}`).join(' ')} fill="none" stroke="transparent" strokeWidth={(hitRadius||vHandleR*2)*2} style={{pointerEvents:'stroke',cursor:'copy',touchAction:'none'}} onPointerDown={event=>{if(!enabled||event.button!==0)return;const hit=edge(event);onMoveShape(event);if(hit)startHold(event,{edge:hit});}} onDoubleClick={event=>{event.preventDefault();event.stopPropagation();const hit=edge(event);if(hit)commitInsert(hit.segmentIndex,hit.t);}} onContextMenu={event=>{event.preventDefault();event.stopPropagation();const hit=edge(event);if(hit&&!pressGate.pressLive())setMenu({x:event.clientX,y:event.clientY,touch:false,edge:hit});}}/>}
   {!dragging&&worldPoints.slice(0,obj.type==='polygon'?worldPoints.length:-1).map((p,i)=>{
    const next=worldPoints[(i+1)%worldPoints.length]!;if(Math.hypot(next.x-p.x,next.y-p.y)<vHandleR*6)return null;
    const x=(p.x+next.x)/2,y=(p.y+next.y)/2;
    return <g key={`insert-vertex-${i}`} role="button" aria-label="Add vertex" aria-disabled={!enabled} data-add-vertex={i} onPointerDown={event=>start(event,i,true)} style={{cursor:'crosshair',pointerEvents:'auto'}}>
     <circle cx={x} cy={y} r={hitRadius||vHandleR*2} fill="transparent"/>
     <circle cx={x} cy={y} r={vHandleR*.75} fill={HANDLE_FILL} stroke={HANDLE_RING} strokeWidth={vHandleIs}/>
     <path d={`M ${x-vHandleR*.35} ${y} H ${x+vHandleR*.35} M ${x} ${y-vHandleR*.35} V ${y+vHandleR*.35}`} stroke={HANDLE_RING} strokeWidth={vHandleIs} pointerEvents="none"/>
    </g>;
   })}
   {worldPoints.map((p,i)=><g key={`vertex-${i}`}>
    <circle role="button" aria-label={`Move vertex ${i+1}`} aria-disabled={!enabled} data-resize-handle={`vertex-${i}`} data-handle-hit-pad={`vertex-${i}`} data-poly-vertex-index={i} cx={p.x} cy={p.y} r={hitRadius} fill="transparent" style={{pointerEvents:'auto',cursor:'grab'}} onPointerDown={event=>start(event,i)} onContextMenu={event=>{event.preventDefault();event.stopPropagation();setFocused(i);setMenu({x:event.clientX,y:event.clientY,touch:false,vertexIndex:i});}}/>
    <circle data-resize-handle={`vertex-${i}`} data-poly-vertex-index={i} data-poly-vertex-focused={focused===i?'true':undefined} cx={p.x} cy={p.y} r={vHandleR} fill={focused===i?HANDLE_RING:HANDLE_FILL} stroke={HANDLE_RING} strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{filter:`drop-shadow(0 ${vHandleIs}px ${3*vHandleIs}px rgba(0,0,0,.15))`,cursor:'grab',pointerEvents:'none'}}/>
   </g>)}
  </g>
  {menu&&menuLayout&&createPortal(<div ref={menuRef} data-poly-vertex-menu="true" role="menu" onContextMenu={e=>e.preventDefault()} style={{position:'fixed',left:menuLayout.left,top:menuLayout.top,zIndex:10000,boxSizing:'border-box',background:'var(--bg-elev-1)',color:'var(--text-primary)',border:'1px solid var(--border-2)',borderRadius:8,boxShadow:'0 6px 20px rgba(0,0,0,.18)',padding:4,minWidth:menuLayout.width,font:'13px system-ui,sans-serif'}}><button type="button" role="menuitem" disabled={!enabled||(!menu.edge&&!canRemovePolyVertex(obj))} onClick={()=>{if(!pressGate.consume(menu))return;if(menu.edge)commitInsert(menu.edge.segmentIndex,menu.edge.t);else if(menu.vertexIndex!==undefined)eraseVertex(menu.vertexIndex);}} style={{display:'block',width:'100%',textAlign:'left',padding:'8px 12px',minHeight:menuLayout.rowHeight,boxSizing:'border-box',border:0,borderRadius:6,background:'transparent',color:'inherit',font:'inherit',cursor:'pointer'}}>{menu.edge?'Add point here':'Delete point'}</button></div>,document.body)}
 </>;
}
