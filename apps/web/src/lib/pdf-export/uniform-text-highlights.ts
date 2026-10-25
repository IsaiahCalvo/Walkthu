import {rgb} from 'pdf-lib';
import type {ExportAnnotation,ExportTextMarkup} from './export-annotation';
import type {AdapterContext} from './adapters';
import {pctPointToPdfPoint} from './coordinate-space';
import {cssColorToRgbTriplet} from './pdf-export-shared';
export function isUniformTextHighlight(a:ExportAnnotation):a is ExportTextMarkup{return a.type==='text-markup'&&a.kind==='highlight'&&a.overlapMode==='uniform';}
export function flattenUniformTextHighlights(annotations:ExportAnnotation[],ctx:AdapterContext){
 const groups=new Map<string,{color:string;opacity:number;paths:string[]}>();
 for(const a of annotations){if(!isUniformTextHighlight(a))continue;const key=`${a.color}:${a.opacity}`,group=groups.get(key)??{color:a.color,opacity:a.opacity,paths:[]};
  for(const q of a.quads)group.paths.push([q[0],q[1],q[3],q[2]].map((p,i)=>{const point=pctPointToPdfPoint(p,ctx.media,ctx.rotation);return `${i?'L':'M'} ${point.x} ${-point.y}`;}).join(' ')+' Z');groups.set(key,group);
 }
 for(const group of groups.values()){const color=cssColorToRgbTriplet(group.color);ctx.page.drawSvgPath(group.paths.join(' '),{x:0,y:0,color:rgb(...color),opacity:group.opacity,borderWidth:0});}
}
