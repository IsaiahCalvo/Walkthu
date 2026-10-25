import {clientPointInSvg} from './stroke-transform-interaction';
import {boxesTouch,type SnapBox} from '../survey/view-options/utils/snapGuides';

/** Survey useSVGInteraction.getVisiblePageArea: only visible marks pull a drag. */
export function visiblePageArea(svg:SVGSVGElement|null):SnapBox|null {
 if(!svg?.getBoundingClientRect || typeof window==='undefined')return null;
 const rect=svg.getBoundingClientRect();
 const left=Math.max(rect.left,0),top=Math.max(rect.top,0);
 const right=Math.min(rect.right,window.innerWidth||rect.right),bottom=Math.min(rect.bottom,window.innerHeight||rect.bottom);
 if(!(right>left && bottom>top))return null;
 const a=clientPointInSvg(svg,left,top),z=clientPointInSvg(svg,right,bottom);
 if(!a||!z)return null;
 return {left:Math.min(a.x,z.x),top:Math.min(a.y,z.y),width:Math.abs(z.x-a.x),height:Math.abs(z.y-a.y)};
}
export function visibleSnapTargets(svg:SVGSVGElement|null,targets:SnapBox[]) {
 const visible=visiblePageArea(svg);
 return visible?targets.filter(box=>boxesTouch(box,visible)):targets;
}
