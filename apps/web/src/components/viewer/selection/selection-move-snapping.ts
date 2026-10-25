import {buildSnapGuides,isAnnotationSnapFree,snapFeatures,snapMoveBox,snapThreshold,unionBox,type SnapBox} from '../survey/view-options/utils/snapGuides';

/** Survey useSVGInteraction: freeze the union frame, snap once, clamp once. */
export function snappedSelectionMove({boxes,targets,dx,dy,width,height,inverseScale,event}:{boxes:SnapBox[];targets:SnapBox[];dx:number;dy:number;width:number;height:number;inverseScale:number;event:{altKey?:boolean;shiftKey?:boolean}}) {
 const box=unionBox(boxes);
 if(!box)return {dx:0,dy:0,guides:null};
 const free=isAnnotationSnapFree(event);
 const moving={...box,left:box.left+dx,top:box.top+dy};
 const offset=free?{dx:0,dy:0}:snapMoveBox(moving,targets,snapThreshold(inverseScale));
 dx=Math.max(-box.left,Math.min(width-box.left-box.width,dx+offset.dx));
 dy=Math.max(-box.top,Math.min(height-box.top-box.height,dy+offset.dy));
 const shown={...box,left:box.left+dx,top:box.top+dy};
 return {dx,dy,guides:free?null:buildSnapGuides(shown,snapFeatures(shown),targets)};
}
