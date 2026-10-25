import {importedMarkupKind} from '../imported-text-markup';
import type {AnnotationStroke} from "@/app/actions/annotation-actions";
import type {PdfImportedAnnotation} from "../pdf-imported-annotations";
export function importedMarkSupportsPaint(annotation:PdfImportedAnnotation){return ["square","circle","line","polyline","polygon","ink","freetext","highlight","underline","strikeout","squiggly"].includes(annotation.subtype.toLowerCase());}
export function importedMarkPaintStroke(annotation:PdfImportedAnnotation):AnnotationStroke|null{
 if(!importedMarkSupportsPaint(annotation))return null;
 const width=annotation.sourceBox?.width??annotation.width,height=annotation.sourceBox?.height??annotation.height;
 const paths=(annotation.geometryPaths??annotation.inkPaths)?.map(path=>path.map(point=>({xPct:point.x/width,yPct:point.y/height})))??[];
 const subtype=annotation.subtype.toLowerCase();
 let points=paths[0]??[{xPct:0,yPct:0},{xPct:1,yPct:0},{xPct:1,yPct:1},{xPct:0,yPct:1},{xPct:0,yPct:0}];
 if(subtype==="circle")points=Array.from({length:49},(_,i)=>({xPct:.5+Math.cos(i*Math.PI/24)*.5,yPct:.5+Math.sin(i*Math.PI/24)*.5}));
 const style=annotation.style??{};
 return {points,geometry:{type:"centerline",segments:paths.length&&subtype!=="circle"?paths:[points]},color:style.color??annotation.metadata.color??"#111827",widthPx:style.widthPx===undefined?annotation.metadata.borderWidth??2:style.widthPx*.75,opacity:style.opacity??annotation.sourceOpacity??1,lineStyle:style.lineStyle??"solid",shape:{cloudIntensity:style.cloudIntensity??2,kind:subtype==="circle"?"ellipse":subtype==="square"?"rect":subtype==="polygon"?"polygon":"polyline",fillColor:style.fillColor??annotation.metadata.fillColor??"none",fillOpacity:style.fillOpacity??1}};
}
export function transformImportedMark(annotation:PdfImportedAnnotation,t:import("./stroke-selection-model").StrokeTransform):PdfImportedAnnotation{
 if(importedMarkupKind(annotation.subtype))return annotation;
 if(t.kind==="move")return {...annotation,left:annotation.left+t.dx,top:annotation.top+t.dy};
 if(t.kind==="resize")return {...annotation,left:t.anchorX+(annotation.left-t.anchorX)*t.scaleX,top:t.anchorY+(annotation.top-t.anchorY)*t.scaleY,width:annotation.width*t.scaleX,height:annotation.height*t.scaleY};
 const r=t.angleDeg*Math.PI/180,cx=annotation.left+annotation.width/2,cy=annotation.top+annotation.height/2,x=t.cx+(cx-t.cx)*Math.cos(r)-(cy-t.cy)*Math.sin(r),y=t.cy+(cx-t.cx)*Math.sin(r)+(cy-t.cy)*Math.cos(r);
 return {...annotation,left:x-annotation.width/2,top:y-annotation.height/2,rotation:annotation.rotation+t.angleDeg};
}
