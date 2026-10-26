"use client";
import {useEffect,useRef,useState,type PointerEvent as Press} from 'react';
import type {AnnotationRecord} from '@/lib/walkthroughs';
import type {AnnotationStroke} from '@/app/actions/annotation-actions';
import {HANDLE_FILL,HANDLE_RING,HANDLE_RADIUS,HANDLE_RADIUS_SECONDARY} from '../survey/utils/handleStyle';
import {clampInverseScale} from '../survey/utils/svgTransformMath';
import {resolveHandleHitPadPageSize} from '../survey/utils/handleHitPad';
import useInputModality from '../survey/hooks/useInputModality';
import {resolveMidpointHandlePosition,midpointForCurveHandle,deriveMidpointFromPointer,shouldRevertEndpointCurve} from '../survey/utils/lineDragMath';
import {shouldSnapToLinear,type LinePoint} from '../survey/utils/lineGeometry';
import {clientPointInSvg} from '../selection/stroke-transform-interaction';
import {editableLine,strokeWithLine} from './line-edit-model';

type Handle='p1'|'p2'|'midpoint';
export function LineSelectionControls({annotation,stroke,width,height,inverseScale,enabled,chainEnds,onPreview,onCommit}:{annotation:AnnotationRecord;stroke:AnnotationStroke;width:number;height:number;inverseScale:number;enabled:boolean;chainEnds:boolean;onPreview:(stroke:AnnotationStroke|null)=>void;onCommit:(annotation:AnnotationRecord,stroke:AnnotationStroke)=>void}){
 const inputKind=useInputModality(),root=useRef<SVGGElement>(null);
 const [dragging,setDragging]=useState(false);
 const drag=useRef<{pointerId:number;handle:Handle;stroke:AnnotationStroke;start:LinePoint;line:NonNullable<ReturnType<typeof editableLine>>;handlePoint:LinePoint;next:AnnotationStroke|null}|null>(null);
 useEffect(()=>{if(!dragging)return;const cancel=(event:KeyboardEvent)=>{if(event.key!=='Escape')return;event.preventDefault();event.stopImmediatePropagation();drag.current=null;setDragging(false);onPreview(null);};window.addEventListener('keydown',cancel,true);return()=>window.removeEventListener('keydown',cancel,true);},[dragging,onPreview]);
 const line=editableLine(stroke,width,height);if(!line)return null;
 const is=clampInverseScale(inverseScale),r=HANDLE_RADIUS*is,mid=resolveMidpointHandlePosition(line.start,line.end,line.midpoint);
 const size=resolveHandleHitPadPageSize({inputKind,inverseScale:is,neighbourSpacingPageUnits:Math.hypot(line.end.x-line.start.x,line.end.y-line.start.y)/2,minPadPageUnits:r*2});
 const point=(event:Press<SVGElement>)=>event.currentTarget.ownerSVGElement?clientPointInSvg(event.currentTarget.ownerSVGElement,event.clientX,event.clientY):null;
 const down=(event:Press<SVGElement>,handle:Handle)=>{
  if(chainEnds&&handle!=='midpoint'&&['pen','touch'].includes(event.pointerType))return;
  event.preventDefault();event.stopPropagation();if(!enabled||event.button!==0)return;
  const p=point(event);if(!p)return;
  drag.current={pointerId:event.pointerId,handle,stroke,start:p,line,handlePoint:handle==='midpoint'?mid:handle==='p1'?line.start:line.end,next:null};setDragging(true);
  try{root.current?.setPointerCapture(event.pointerId);}catch{}
 };
 const move=(event:Press<SVGElement>)=>{
  const session=drag.current;if(!session||session.pointerId!==event.pointerId)return;
  const p=point(event);if(!p)return;event.preventDefault();event.stopPropagation();
  if(!session.next&&Math.hypot(p.x-session.start.x,p.y-session.start.y)<.5*inverseScale)return;
  const at=deriveMidpointFromPointer(session.start,p,session.handlePoint);
  let {start,end,midpoint}=session.line;
  if(session.handle==='p1')start=at;else if(session.handle==='p2')end=at;else midpoint=midpointForCurveHandle(start,end,at);
  const threshold=10*4/3;
  if(midpoint&&(session.handle==='midpoint'?shouldSnapToLinear(midpoint,start,end,threshold):shouldRevertEndpointCurve(midpoint,start,end,threshold)))midpoint=null;
  const next=strokeWithLine(session.stroke,start,end,midpoint,width,height);if(next){session.next=next;onPreview(next);}
 };
 const end=(event:Press<SVGElement>)=>{const session=drag.current;if(!session||session.pointerId!==event.pointerId)return;move(event);event.preventDefault();event.stopPropagation();drag.current=null;setDragging(false);try{root.current?.releasePointerCapture(event.pointerId);}catch{}if(session.next)onCommit(annotation,session.next);onPreview(null);};
 const handles:[Handle,LinePoint,string][]=[['p1',line.start,'Move line start'],['p2',line.end,'Move line end'],['midpoint',mid,'Drag to bend']];
 return <g ref={root} data-line-selection={annotation.id} data-selection-gesture={dragging||undefined} data-no-pan="" onPointerMove={move} onPointerUp={end} onPointerCancel={event=>{event.stopPropagation();drag.current=null;setDragging(false);onPreview(null);}}>
  {handles.map(([id,p,label])=><g key={id}>
   <rect role="button" aria-label={label} data-handle-hit-pad={id} x={p.x-size/2} y={p.y-size/2} width={size} height={size} rx={size/4} fill="transparent" style={{cursor:'grab',pointerEvents:'auto',touchAction:'none'}} onPointerDown={event=>down(event,id)}/>
   <circle data-handle={id} cx={p.x} cy={p.y} r={(id==='midpoint'?HANDLE_RADIUS_SECONDARY:HANDLE_RADIUS)*is} fill={HANDLE_FILL} stroke={HANDLE_RING} strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{filter:`drop-shadow(0 ${is}px ${3*is}px rgba(0,0,0,.15))`,cursor:'grab',pointerEvents:'auto'}} onPointerDown={event=>down(event,id)}><title>{label}</title></circle>
  </g>)}
 </g>;
}
