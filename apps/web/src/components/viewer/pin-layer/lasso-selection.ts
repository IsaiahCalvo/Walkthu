import {isGeometryFullyInsideLasso,doesGeometryCrossLasso,type LassoPoint,type LassoMode,type LassoGeometry} from "../survey/utils/lassoGeometry";
import type {MarqueeSelectable} from "./marquee-selection";

function geometry(item:MarqueeSelectable):LassoGeometry{
  const {left,top,right,bottom}=item.bounds;
  if(!item.geometry)return {bounds:item.bounds,outlines:[[{x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom}]],interiorSelectable:true};
  const points=item.geometry.points;
  const radius=item.geometry.strokeWidth/2;
  const outlines:LassoPoint[][]=item.geometry.interiorSelectable?[[...points]]:[];
  // Supply the source lasso kernel with painted ink outlines, rather than an
  // enclosing rectangle that would pick empty space inside a bent stroke.
  for(let i=0;i<points.length;i++){
    const point=points[i]!;
    if(radius>0)outlines.push(Array.from({length:16},(_,index)=>({x:point.x+radius*Math.cos(index*Math.PI/8),y:point.y+radius*Math.sin(index*Math.PI/8)})));
    const next=points[i+1];
    if(!next)continue;
    const length=Math.hypot(next.x-point.x,next.y-point.y)||1;
    const x=-(next.y-point.y)*radius/length,y=(next.x-point.x)*radius/length;
    outlines.push([{x:point.x+x,y:point.y+y},{x:next.x+x,y:next.y+y},{x:next.x-x,y:next.y-y},{x:point.x-x,y:point.y-y}]);
  }
  if(!outlines.length)outlines.push([...points]);
  return {bounds:item.bounds,outlines,interiorSelectable:item.geometry.interiorSelectable??false};
}
export function resolveLassoSelection(items:readonly MarqueeSelectable[],polygon:readonly LassoPoint[],mode:LassoMode):string[]{
  return [...new Set(items.filter(item=>mode==="window"?isGeometryFullyInsideLasso(geometry(item),polygon):doesGeometryCrossLasso(geometry(item),polygon,{fenceOnly:mode==="fence"})).map(item=>item.id))];
}
