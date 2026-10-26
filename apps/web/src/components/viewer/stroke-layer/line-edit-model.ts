import type {AnnotationStroke} from '@/app/actions/annotation-actions';
import {normalizeAnnotationStroke} from '@/lib/annotation-mutation';
import {getPointOnCurve} from '../survey/utils/lineGeometry';
import type {LinePoint} from '../survey/utils/lineGeometry';

export function editableLine(stroke:AnnotationStroke,width:number,height:number){
 if(!['line','arrow'].includes(stroke.shape?.kind??'')||stroke.geometry?.type!=='centerline')return null;
 const points=stroke.geometry.segments[0];if(points?.length!==2)return null;
 const at=(p:{xPct:number;yPct:number})=>({x:p.xPct*width,y:p.yPct*height});
 return {start:at(points[0]!),end:at(points[1]!),midpoint:stroke.shape?.midpoint?at(stroke.shape.midpoint):null};
}
export function strokeWithLine(stroke:AnnotationStroke,start:LinePoint,end:LinePoint,midpoint:LinePoint|null,width:number,height:number){
 const pct=(p:LinePoint)=>({xPct:p.x/width,yPct:p.y/height});
 const points=[pct(start),pct(end)];
 const shape={...stroke.shape!,startArrowheadStyle:stroke.shape?.startArrowheadStyle??'none',arrowheadStyle:stroke.shape?.arrowheadStyle??(stroke.shape?.kind==='arrow'?'vShape':'none'),midpoint:midpoint?pct(midpoint):undefined};
 const next=normalizeAnnotationStroke({...stroke,shape,points,geometry:{type:'centerline',segments:[points]}});
 return next.ok?next.value:null;
}
// Sampling is for hit tests and bounds; storage and paint keep Survey's exact curve.
export function lineCurvePoints(stroke:AnnotationStroke,width:number,height:number){
 const line=editableLine(stroke,width,height);if(!line?.midpoint)return null;
 return Array.from({length:65},(_,i)=>getPointOnCurve(line.start,line.end,line.midpoint!,i/64));
}
