import {StandardFonts,PDFName,PDFString,type PDFRef} from 'pdf-lib';
import type {AdapterContext} from './adapters';
import type {ExportShape} from './export-annotation';
import {shapePaintModel} from '@/components/viewer/stroke-layer/shape-render-model';
import {measurementLabel,layoutMeasureLabel} from '@/components/viewer/stroke-layer/shape-measurement';
import {cloudCommandsToPathData} from '@/components/viewer/survey/utils/pdfAnnotationAppearance';
import {cloudStrokeBandRings} from '@/components/viewer/survey/utils/cloudAnnotationGeometry';
import {displaySizeForPage,pctPointToPdfPoint} from './coordinate-space';
import {annotationName,cssColorToRgbTriplet,cssPixelsToPdfPoints,registerAnnotationDict} from './pdf-export-shared';
import {pdfNumberToken as n} from './appearance-stream';
type Point={x:number;y:number};
// Source geometry emits absolute M/L/Q/C/Z, so its exact cubics survive PDF export.
export function commandsForPath(d:string,at:(x:number,y:number)=>Point):string {
 const tokens=d.match(/[MLCQZ]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/gi)??[];const out:string[]=[];
 let current={x:0,y:0};
 for(let i=0;i<tokens.length;){
  const op=tokens[i++]!.toUpperCase();if(op==='Z'){out.push('h');continue;}
  const count=op==='C'?3:op==='Q'?2:1;
  let points=Array.from({length:count},()=>({x:Number(tokens[i++]),y:Number(tokens[i++])}));
  if(op==='Q'){
   const [control,end]=points as [Point,Point];
   points=[{x:current.x+(control.x-current.x)*2/3,y:current.y+(control.y-current.y)*2/3},{x:end.x+(control.x-end.x)*2/3,y:end.y+(control.y-end.y)*2/3},end];
  }
  current=points.at(-1)!;
  const coords=points.flatMap(p=>{const q=at(p.x,p.y);return[n(q.x),n(q.y)];});
  out.push(`${coords.join(' ')} ${op==='M'?'m':op==='C'||op==='Q'?'c':'l'}`);
 }
 return out.join('\n');
}
const polyPath=(points:Point[],closed=false)=>points.map((p,i)=>`${i?'L':'M'} ${p.x} ${p.y}`).join(' ')+(closed?' Z':'');
const endings:Record<string,string>={none:'None',solidTriangle:'ClosedArrow',openTriangle:'ClosedArrow',vShape:'OpenArrow',openCircle:'Circle',horizontalLine:'Butt',square:'Square',diamond:'Diamond',slash:'Slash'};
export function writeShapeAnnotation(annotation:ExportShape,ctx:AdapterContext):PDFRef|null {
 const {stroke}=annotation,shape=stroke.shape;
 if(!shape||stroke.geometry.type!=='centerline')return null;
 const display=displaySizeForPage(ctx.media,ctx.rotation),factor=cssPixelsToPdfPoints(1,ctx.userUnit),width=display.widthPt/factor,height=display.heightPt/factor;
 const model=shapePaintModel(stroke,width,height);if(!model)return null;
 const toPdf=(x:number,y:number)=>pctPointToPdfPoint({xPct:x/width,yPct:y/height},ctx.media,ctx.rotation);
 const bounds:Point[]=[];
 const collect=(x:number,y:number)=>{const p=toPdf(x,y);bounds.push(p);return p;};
 const cloud=model.cloud,paths=cloud?cloud.outlineRuns.map(cloudCommandsToPathData):[model.path,...model.legacyPaths];
 const fillPath=cloud?.fill?cloudCommandsToPathData(cloud.fill):model.path;
 [...paths,fillPath].forEach(d=>commandsForPath(d,collect));
 const label=measurementLabel(stroke,width,height),layout=layoutMeasureLabel(label,1);
 if(layout){const r=Math.hypot(layout.width,layout.height)/2;collect(layout.cx-r,layout.cy-r);collect(layout.cx+r,layout.cy+r);}
 const pad=Math.max(16,stroke.widthPx*4)*factor;
 const rect={x1:Math.min(...bounds.map(p=>p.x))-pad,y1:Math.min(...bounds.map(p=>p.y))-pad,x2:Math.max(...bounds.map(p=>p.x))+pad,y2:Math.max(...bounds.map(p=>p.y))+pad};
 const at=(x:number,y:number)=>{const p=toPdf(x,y);return{x:p.x-rect.x1,y:p.y-rect.y1};};
 const color=cssColorToRgbTriplet(stroke.color),rgb=color.map(n).join(' ');
 const commands=['q','1 J','1 j'];
 if(model.fill){
  commands.push('q','/Fill gs');
  if(cloud){const band=cloudStrokeBandRings({...cloud,strokeWidth:stroke.widthPx});if(band){const box=`0 0 ${n(rect.x2-rect.x1)} ${n(rect.y2-rect.y1)} re`;const ringCommands=band.rings.map(r=>commandsForPath(polyPath(r,true),at));if(band.mode==='union')commands.push(`${box}\n${ringCommands.join('\n')}\nW* n`);else ringCommands.forEach(r=>commands.push(`${box}\n${r}\nW* n`));}}
  commands.push(`${cssColorToRgbTriplet(model.fill).map(n).join(' ')} rg`,commandsForPath(fillPath,at),'f','Q');
 }
 commands.push('/Border gs',`${rgb} RG`,`${rgb} rg`,`${n(stroke.widthPx*factor)} w`);
 const dash=stroke.lineStyle==='dashed'?[stroke.widthPx*4*factor,stroke.widthPx*2.5*factor]:stroke.lineStyle==='dotted'?[0,stroke.widthPx*2.2*factor]:null;
 commands.push(dash?`[${dash.map(n).join(' ')}] 0 d`:'[] 0 d');
 for(const path of paths)commands.push(commandsForPath(path,at),'S');
 commands.push('[] 0 d');
 for(const spec of model.heads){
  const attrs=spec.polygon??spec.polyline??spec.circle??spec.line;if(!attrs)continue;
  let d='';
  if(spec.polygon||spec.polyline){const pairs=String(attrs.points).trim().split(/\s+/).map(pair=>{const [x,y]=pair.split(',').map(Number);return{x:x!,y:y!};});const transform=String(attrs.transform??'').match(/translate\(([^,]+),([^\)]+)\) rotate\(([^\)]+)\)/);if(transform){const tx=Number(transform[1]),ty=Number(transform[2]),r=Number(transform[3])*Math.PI/180;for(const p of pairs){const x=p.x,y=p.y;p.x=tx+x*Math.cos(r)-y*Math.sin(r);p.y=ty+x*Math.sin(r)+y*Math.cos(r);}}d=polyPath(pairs,!!spec.polygon);}
  else if(spec.line)d=`M ${attrs.x1} ${attrs.y1} L ${attrs.x2} ${attrs.y2}`;
  else {const x=Number(attrs.cx),y=Number(attrs.cy),r=Number(attrs.r),k=r*.5522847498307936;d=`M ${x+r} ${y} C ${x+r} ${y+k} ${x+k} ${y+r} ${x} ${y+r} C ${x-k} ${y+r} ${x-r} ${y+k} ${x-r} ${y} C ${x-r} ${y-k} ${x-k} ${y-r} ${x} ${y-r} C ${x+k} ${y-r} ${x+r} ${y-k} ${x+r} ${y} Z`;}
  commands.push(`${n(Number(attrs.strokeWidth??stroke.widthPx)*factor)} w`,commandsForPath(d,at),attrs.fill&&attrs.fill!=='none'?'f':'S');
 }
 const fonts:Record<string,PDFRef>={};
 if(label&&layout){
  const font=ctx.pdfDoc.embedStandardFont(StandardFonts.Helvetica);fonts.MeasureFont=font.ref;
  // The text's local x axis follows the same page transform as the shape.
  const angle=layout.angle*Math.PI/180,origin=at(layout.cx,layout.cy),right=at(layout.cx+Math.cos(angle),layout.cy+Math.sin(angle)),up=at(layout.cx+Math.sin(angle),layout.cy-Math.cos(angle));
  const vx={x:(right.x-origin.x)/factor,y:(right.y-origin.y)/factor},vy={x:(up.x-origin.x)/factor,y:(up.y-origin.y)/factor};
  const fs=layout.fontSize*factor,textWidth=font.widthOfTextAtSize(label.text,fs),left=-textWidth/2,bottom=-fs*.35;
  commands.push('q','/Label gs',`${n(vx.x)} ${n(vx.y)} ${n(vy.x)} ${n(vy.y)} ${n(origin.x)} ${n(origin.y)} cm`,'1 1 1 rg',`${n(-layout.width*factor/2)} ${n(-layout.height*factor/2)} ${n(layout.width*factor)} ${n(layout.height*factor)} re f`,`${rgb} rg`,'BT',`/MeasureFont ${n(fs)} Tf`,`1 0 0 1 ${n(left)} ${n(bottom)} Tm`,`${font.encodeText(label.text).toString()} Tj`,'ET','Q');
 }
 commands.push('Q');
 const ap=ctx.pdfDoc.context.register(ctx.pdfDoc.context.flateStream(commands.join('\n'),{Type:'XObject',Subtype:'Form',BBox:[0,0,rect.x2-rect.x1,rect.y2-rect.y1],Resources:{ExtGState:{Border:{Type:'ExtGState',CA:stroke.opacity,ca:stroke.opacity},Fill:{Type:'ExtGState',CA:model.fillOpacity,ca:model.fillOpacity},Label:{Type:'ExtGState',CA:1,ca:1}},Font:fonts}}));
 const raw=stroke.geometry.segments[0]!.map(p=>pctPointToPdfPoint(p,ctx.media,ctx.rotation));
 const linear=shape.kind==='line'||shape.kind==='arrow',subtype=linear?'Line':shape.kind==='polyline'?'PolyLine':'Polygon';
 const scale=stroke.measure?.scale;
 return registerAnnotationDict(ctx.pdfDoc,{Type:'Annot',Subtype:subtype,NM:PDFString.of(annotationName(annotation.id)),Rect:[rect.x1,rect.y1,rect.x2,rect.y2],C:color,...(model.fill?{IC:cssColorToRgbTriplet(model.fill)}:{}),CA:stroke.opacity,F:4,Border:[0,0,stroke.widthPx*factor],BS:{W:stroke.widthPx*factor,S:dash?'D':'S',...(dash?{D:dash}:{})},AP:{N:ap},Contents:PDFString.of(label?.text??''),...(linear?{L:raw.slice(0,2).flatMap(p=>[p.x,p.y]),LE:[PDFName.of(endings[shape.startArrowheadStyle??'none']!),PDFName.of(endings[shape.arrowheadStyle??'none']!)]}:{Vertices:raw.flatMap(p=>[p.x,p.y])}),...(cloud?{BE:{S:'C',I:shape.cloudIntensity??2}}:{}),...(scale?{Measure:{Type:'Measure',Subtype:'RL',R:PDFString.of(scale.label),X:[{Type:'NumberFormat',U:PDFString.of(scale.unit),C:1/scale.ptPerUnit}],D:[{Type:'NumberFormat',U:PDFString.of(scale.unit),C:1/scale.ptPerUnit}],A:[{Type:'NumberFormat',U:PDFString.of(`sq ${scale.unit}`),C:1/(scale.ptPerUnit*scale.ptPerUnit)}]}}:{})});
}
