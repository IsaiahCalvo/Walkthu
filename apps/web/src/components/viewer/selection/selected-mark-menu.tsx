"use client";
import {useState} from "react";
import {AnnotationContextMenu,type AnnotationMenuTarget} from "../stroke-layer/annotation-context-menu";
import {runSelectedMarkCommand,type SelectedMarkCommand} from "./selected-mark-commands";
import {selectionCapabilities,type SelectedMarkHost} from "./selected-mark-host";
export {copySelectedMarks,pasteSelectedMarks} from "./selected-mark-clipboard";
import {copySelectedMarks,pasteSelectedMarks,hasSelectedMarkClipboard} from "./selected-mark-clipboard";
export function SelectedMarkMenu({hosts,target,onClose}:{hosts:SelectedMarkHost[];target:AnnotationMenuTarget;onClose:()=>void}){
 const [error,setError]=useState<string|null>(null),enabled=selectionCapabilities(hosts).mutate;
 const run=(command:SelectedMarkCommand)=>{void runSelectedMarkCommand(hosts,command).then(result=>{if(result.ok)onClose();else setError(result.reason??"Could not save selection.");});};
 const item=(key:string,label:string,action:()=>void,allowed=true)=>({key,label,disabled:!hosts.length||hosts.some(host=>host.pending)||!allowed,onClick:action});
 const allLocked=hosts.length>0&&hosts.every(host=>host.locked);
 return <><AnnotationContextMenu target={target} onClose={onClose} items={[
  item("duplicate","Duplicate",()=>run({type:"duplicate"})),
  item("cut","Cut",()=>{copySelectedMarks(hosts);run({type:"delete"});},enabled),
  item("copy","Copy",()=>{copySelectedMarks(hosts);onClose();}),
  item("paste","Paste",()=>{void pasteSelectedMarks({walkthroughId:hosts[0]!.walkthroughId,pageKey:target.pageKey,x:target.x,y:target.y}).then(result=>{if(result.ok)onClose();else setError(result.reason??"Could not paste selection.");});},hasSelectedMarkClipboard(hosts[0]?.walkthroughId)),
  item("delete","Delete",()=>run({type:"delete"}),enabled),
  item(allLocked?"unlock":"lock",allLocked?"Unlock":"Lock",()=>run({type:"lock",locked:!allLocked})),
  ...([["bringToFront","Bring to front"],["bringForward","Bring forward"],["sendBackward","Send backward"],["sendToBack","Send to back"]] as const).map(([direction,label])=>item(direction,label,()=>run({type:"arrange",direction}),enabled)),
 ]}/>{error?<div role="status" style={{position:"fixed",left:target.x,top:target.y-30,zIndex:10001}}>{error}</div>:null}</>;
}
