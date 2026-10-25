import type {AnnotationRecord} from '@/lib/walkthroughs';
/** Survey paints one nonzero mask per paint below other marks in Solid mode. */
export function UniformTextMarkupHighlights({annotations,width,height}:{annotations:AnnotationRecord[];width:number;height:number}){
 const groups=new Map<string,{color:string;opacity:number;paths:string[]}>();
 for(const record of annotations){const {textMarkup:mark,color,opacity}=record.stroke;if(mark?.kind!=='highlight'||mark.overlapMode!=='uniform')continue;
  const key=`${color}:${opacity}`,group=groups.get(key)??{color,opacity,paths:[]};
  for(const q of mark.quads)group.paths.push([q[0],q[1],q[3],q[2]].map((p,i)=>`${i?'L':'M'} ${p.xPct*width} ${p.yPct*height}`).join(' ')+' Z');groups.set(key,group);
 }
 return <g data-uniform-text-highlights="" pointerEvents="none">{[...groups].map(([key,g])=><path key={key} d={g.paths.join(' ')} fill={g.color} fillOpacity={g.opacity} fillRule="nonzero"/>)}</g>;
}
