import {editableLine} from './line-edit-model';
import {getCurvedPath,getControlPoint} from '../survey/utils/lineGeometry';
import type {AnnotationStroke} from '@/app/actions/annotation-actions';
import {buildCloudRenderPaths,type CloudCommand} from '../survey/utils/pdfAnnotationAppearance';
import {buildArrowheadRenderSpec,lineEndingBodyInset,insetOpenPolylinePoints} from '../survey/utils/lineRenderHelpers';
const HOST_UNITS_PER_POINT=4/3;
function arrowhead(style:string,x:number,y:number,angle:number,color:string,width:number){
 const f=HOST_UNITS_PER_POINT,spec=buildArrowheadRenderSpec(style,x/f,y/f,angle,color,width/f);
 for(const key of ["polygon","polyline","circle","line"] as const){const attrs=spec[key];if(!attrs)continue;
  for(const name of ["cx","cy","r","x1","y1","x2","y2","strokeWidth"]){if(typeof attrs[name]==="number")attrs[name]=Number(attrs[name])*f;}
  if(attrs.points)attrs.points=String(attrs.points).split(/\s+/).map(pair=>pair.split(",").map(n=>Number(n)*f).join(",")).join(" ");
  if(attrs.transform)attrs.transform=String(attrs.transform).replace(/translate\(([^,]+),([^\)]+)\)/,(_,tx,ty)=>`translate(${Number(tx)*f},${Number(ty)*f})`);
 }
 return spec;
}
export function shapePaintModel(stroke:AnnotationStroke,width:number,height:number) {
 const shape=stroke.shape;
 if(!shape||stroke.geometry?.type!=='centerline')return null;
 const points=stroke.geometry.segments[0]!.map(p=>({x:p.xPct*width,y:p.yPct*height}));
 const closed=['rect','ellipse','polygon'].includes(shape.kind);
 const vertices=closed?points.slice(0,-1):points;
 const startStyle=shape.startArrowheadStyle??'none',endStyle=shape.arrowheadStyle??(shape.kind==='arrow'?'vShape':'none');
 const modernEnds=shape.arrowheadStyle!==undefined||shape.startArrowheadStyle!==undefined;
 const body=closed||!modernEnds?points:insetOpenPolylinePoints(points,lineEndingBodyInset(startStyle,stroke.widthPx/HOST_UNITS_PER_POINT)*HOST_UNITS_PER_POINT,lineEndingBodyInset(endStyle,stroke.widthPx/HOST_UNITS_PER_POINT)*HOST_UNITS_PER_POINT);
 const curve=editableLine(stroke,width,height);
 const path=curve?.midpoint?getCurvedPath(curve.start,curve.end,curve.midpoint):body.map((p,i)=>`${i?'L':'M'} ${p.x} ${p.y}`).join(' ')+(closed?' Z':'');
 let cloud:ReturnType<typeof buildCloudRenderPaths>=null;
 if(stroke.lineStyle==='cloud'){
  // Survey fits crowns in the unrotated frame, then rotates the finished curves.
  const center={x:vertices.reduce((n,p)=>n+p.x,0)/vertices.length,y:vertices.reduce((n,p)=>n+p.y,0)/vertices.length};
  const direction=shape.kind==='rect'?{x:vertices[1]!.x-vertices[0]!.x,y:vertices[1]!.y-vertices[0]!.y}:shape.kind==='ellipse'?{x:vertices[0]!.x-center.x,y:vertices[0]!.y-center.y}:{x:1,y:0};
  const angle=Math.atan2(direction.y,direction.x),c=Math.cos(angle),s=Math.sin(angle);
  const local=vertices.map(p=>({x:Math.round(((p.x-center.x)*c+(p.y-center.y)*s)*1e6)/1e6,y:Math.round((-(p.x-center.x)*s+(p.y-center.y)*c)*1e6)/1e6}));
  const built=buildCloudRenderPaths(local,shape.cloudIntensity??2,stroke.widthPx,HOST_UNITS_PER_POINT,shape.kind,{fill:closed&&!!shape.fillColor&&shape.fillColor!=='none'});
  const rotate=(commands:CloudCommand[]):CloudCommand[]=>commands.map(command=>{const out=[command[0]] as CloudCommand;for(let i=1;i<command.length;i+=2){const x=command[i] as number,y=command[i+1] as number;out.push(center.x+x*c-y*s,center.y+x*s+y*c);}return out;});
  if(built)cloud={outline:rotate(built.outline),outlineRuns:built.outlineRuns.map(rotate),fill:built.fill?rotate(built.fill):null};
 }
 const heads=[];
 if(!closed&&modernEnds&&points.length>=2){
  const a=points[0]!,d=points.at(-1)!,control=curve?.midpoint?getControlPoint(a,d,curve.midpoint):null,b=control??points[1]!,c=control??points.at(-2)!;
  heads.push(arrowhead(startStyle,a.x,a.y,Math.atan2(a.y-b.y,a.x-b.x)*180/Math.PI,stroke.color,stroke.widthPx));
  heads.push(arrowhead(endStyle,d.x,d.y,Math.atan2(d.y-c.y,d.x-c.x)*180/Math.PI,stroke.color,stroke.widthPx));
 }
 const legacyPaths=!modernEnds&&shape.kind==='arrow'?stroke.geometry.segments.slice(1).map(s=>s.map((p,i)=>`${i?'L':'M'} ${p.xPct*width} ${p.yPct*height}`).join(' ')):[];
 return {closed,path,cloud,heads,legacyPaths,fill:closed&&shape.fillColor&&shape.fillColor!=='none'?shape.fillColor:null,fillOpacity:shape.fillOpacity??1};
}
