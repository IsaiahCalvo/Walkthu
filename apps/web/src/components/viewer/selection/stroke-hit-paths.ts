import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {canonicalGeometry,outlineGeometryToSvgPath} from "../stroke-layer/geometry-eraser";
import {segmentsToSvgPath} from "../stroke-layer/stroke-path";

// Keep each annotation's disjoint segments and erased holes in one SVG path.
// Per-segment HTML boxes multiply layout/paint work and hit empty corners.
export function strokeHitPaths(stroke:AnnotationStroke,width:number,height:number){
  const geometry=canonicalGeometry(stroke);
  if(geometry?.type==="outline")return [{index:0,path:outlineGeometryToSvgPath(geometry.polygons,width,height),fill:true}];
  if(geometry?.type!=="centerline")return [];
  if(stroke.text)return geometry.segments.map((segment,index)=>({index,path:segmentsToSvgPath([segment],width,height),fill:index===0}));
  return [{index:0,path:segmentsToSvgPath(geometry.segments,width,height),fill:false}];
}
