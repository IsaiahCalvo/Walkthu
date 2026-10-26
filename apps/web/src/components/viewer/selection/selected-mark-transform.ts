import type {PointerEvent as ReactPointerEvent} from "react";
import type {StrokeTransform} from "./stroke-selection-model";
import {selectionUnion,selectionCapabilities,setSelectedMarkBusy,type SelectedMarkHost} from "./selected-mark-host";
import {runSelectedMarkCommand} from "./selected-mark-commands";
let cancelActive:(()=>void)|null=null;
export function beginSelectedMarkTransform(hosts:SelectedMarkHost[],event:ReactPointerEvent<Element>,mode:"move"|"resize"|"rotate",handle="br"){
 if(event.button!==0)return false;
 if(!hosts.length||!selectionCapabilities(hosts).mutate||hosts.some(host=>!host.data?.screenRect))return false;
 const importedOwner=hosts.length===1&&hosts[0]?.data?.imported?.annotations.length===1?hosts[0]:null;
 if(mode==="resize"&&importedOwner?.resizeImported){importedOwner.resizeImported(event,handle);return true;}
 const union=selectionUnion(hosts.flatMap(host=>host.boxes));if(!union)return false;
 cancelActive?.();event.preventDefault();event.stopPropagation();
 const start={x:event.clientX,y:event.clientY},pointerId=event.pointerId,viewer=hosts[0]!.walkthroughId;
 const cx=union.left+union.width/2,cy=union.top+union.height/2;
 let transform:StrokeTransform|null=null;
 setSelectedMarkBusy(viewer,true);
 const local=(host:SelectedMarkHost,t:StrokeTransform):StrokeTransform=>{
  const data=host.data!,rect=data.screenRect!,sx=data.width/rect.width,sy=data.height/rect.height;
  if(t.kind==="move")return {...t,dx:t.dx*sx,dy:t.dy*sy};
  if(t.kind==="resize")return {...t,anchorX:(t.anchorX-rect.left)*sx,anchorY:(t.anchorY-rect.top)*sy};
  return {...t,cx:(t.cx-rect.left)*sx,cy:(t.cy-rect.top)*sy};
 };
 const move=(e:PointerEvent)=>{
  if(e.pointerId!==pointerId)return;
  const dx=e.clientX-start.x,dy=e.clientY-start.y;
  if(mode==="move")transform={kind:"move",dx,dy};
  else if(mode==="rotate"){
   let angleDeg=(Math.atan2(e.clientY-cy,e.clientX-cx)-Math.atan2(start.y-cy,start.x-cx))*180/Math.PI;
   if(e.shiftKey)angleDeg=Math.round(angleDeg/15)*15;
   transform={kind:"rotate",angleDeg,cx,cy};
  }else{
   const left=handle.includes("l"),right=handle.includes("r"),top=handle.includes("t"),bottom=handle.includes("b");
   const anchorX=left?union.left+union.width:right?union.left:cx,anchorY=top?union.top+union.height:bottom?union.top:cy;
   let scaleX=left?1-dx/Math.max(1,union.width):right?1+dx/Math.max(1,union.width):1,scaleY=top?1-dy/Math.max(1,union.height):bottom?1+dy/Math.max(1,union.height):1;
   if(e.shiftKey){const s=Math.abs(scaleX-1)>Math.abs(scaleY-1)?scaleX:scaleY;scaleX=s;scaleY=s;}
   transform={kind:"resize",anchorX,anchorY,scaleX:Math.max(.05,scaleX),scaleY:Math.max(.05,scaleY)};
  }
  hosts.forEach(host=>host.previewTransform?.(local(host,transform!)));
 };
 const cleanup=()=>{window.removeEventListener("pointermove",move,true);window.removeEventListener("pointerup",up,true);window.removeEventListener("pointercancel",cancel,true);window.removeEventListener("keydown",key,true);window.removeEventListener("blur",cancel);cancelActive=null;};
 const cancel=()=>{cleanup();hosts.forEach(host=>host.previewTransform?.(null));setSelectedMarkBusy(viewer,false);};
 const up=(e:PointerEvent)=>{if(e.pointerId!==pointerId)return;cleanup();setSelectedMarkBusy(viewer,false);const t=transform;hosts.forEach(host=>host.previewTransform?.(null));if(t)void runSelectedMarkCommand(hosts,{type:"transform",transform:t,screenSpace:true});};
 const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();cancel();}};
 window.addEventListener("pointermove",move,true);window.addEventListener("pointerup",up,true);window.addEventListener("pointercancel",cancel,true);window.addEventListener("keydown",key,true);window.addEventListener("blur",cancel);
 cancelActive=cancel;return true;
}
