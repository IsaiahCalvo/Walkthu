import type {AnnotationStroke} from '@/app/actions/annotation-actions';
import type {MeasureScale} from '@/lib/annotation-shape';
import {formatMeasureLength,formatMeasureArea,polygonAreaPt,layoutMeasureLabel} from '../survey/utils/measure/measureScale';
export {layoutMeasureLabel};
export function pageScaleStroke(scale:MeasureScale):AnnotationStroke {
 const points=[{xPct:0,yPct:0},{xPct:0,yPct:0}];
 return {points,geometry:{type:'centerline',segments:[points]},color:'#000000',widthPx:1,opacity:0,locked:true,pageScale:{...scale}};
}
export function measurementLabel(stroke:AnnotationStroke,width:number,height:number) {
 if(!stroke.measure||stroke.geometry?.type!=='centerline')return null;
 const points=stroke.geometry.segments[0]??[];
 if(points.length<2)return null;
 // The host overlay uses 96 dpi; Survey scale math consumes PDF points (72 dpi).
 const pdfPoints=points.map(p=>({x:p.xPct*width*.75,y:p.yPct*height*.75}));
 const a=pdfPoints[0]!,b=pdfPoints.at(-1)!;
 const kind=stroke.measure.kind;
 const value=kind==='area'?polygonAreaPt(pdfPoints):pdfPoints.slice(1).reduce((n,p,i)=>n+Math.hypot(p.x-pdfPoints[i]!.x,p.y-pdfPoints[i]!.y),0);
 let angle=kind==='length'?Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI:0;
 if(angle>90)angle-=180;if(angle< -90)angle+=180;
 const unique=kind==='area'?pdfPoints.slice(0,-1):pdfPoints;
 const x=kind==='area'?unique.reduce((n,p)=>n+p.x,0)/unique.length:(a.x+b.x)/2;
 const y=kind==='area'?unique.reduce((n,p)=>n+p.y,0)/unique.length:(a.y+b.y)/2;
 return {kind,text:kind==='area'?formatMeasureArea(value,stroke.measure.scale):formatMeasureLength(value,stroke.measure.scale),x:x/.75,y:y/.75,angle,value};
}
