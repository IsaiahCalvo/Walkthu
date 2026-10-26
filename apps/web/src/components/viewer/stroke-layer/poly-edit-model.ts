import type {AnnotationStroke} from '@/app/actions/annotation-actions';
import {canonicalGeometry} from './geometry-eraser';
import {normalizeAnnotationStroke} from '@/lib/annotation-mutation';
import type {EditablePoly,PolyPoint} from '../survey/utils/polyVertices';
import {cloudSelectionChrome} from '../survey/utils/cloudAnnotationGeometry';
import {shapePaintModel} from './shape-render-model';

export function polyCloudFrame(stroke:AnnotationStroke,width:number,height:number) {
 const cloud=stroke.lineStyle==='cloud'?shapePaintModel(stroke,width,height)?.cloud:null;
 const chrome=cloud&&cloudSelectionChrome({}, {...cloud,points:[],origin:{x:0,y:0},pivot:{x:0,y:0},angle:0,strokeWidth:stroke.widthPx});
 return chrome?.frame??null;
}

export function editablePoly(stroke:AnnotationStroke,width:number,height:number):EditablePoly|null {
 const kind=stroke.shape?.kind;
 if((kind!=='polygon'&&kind!=='polyline')||width<=0||height<=0)return null;
 const geometry=canonicalGeometry(stroke);
 if(geometry?.type!=='centerline'||!geometry.segments[0])return null;
 const points=geometry.segments[0].map(p=>({x:p.xPct*width,y:p.yPct*height}));
 if(kind==='polygon'&&points.length>1&&Math.hypot(points[0]!.x-points.at(-1)!.x,points[0]!.y-points.at(-1)!.y)<1e-7)points.pop();
 return points.length>=(kind==='polygon'?3:2)?{type:kind,points}:null;
}

export function strokeWithPolyPoints(stroke:AnnotationStroke,points:PolyPoint[],width:number,height:number):AnnotationStroke|null {
 const list=points.map(p=>({xPct:Math.max(0,Math.min(1,p.x/width)),yPct:Math.max(0,Math.min(1,p.y/height))}));
 if(stroke.shape?.kind==='polygon'&&list[0])list.push({...list[0]});
 const next=normalizeAnnotationStroke({...stroke,points:list,geometry:{type:'centerline',segments:[list]}});
 return next.ok?next.value:null;
}
