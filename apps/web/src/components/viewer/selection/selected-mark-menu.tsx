"use client";
import {useState} from "react";
import {AnnotationContextMenu,type AnnotationMenuTarget} from "../stroke-layer/annotation-context-menu";
import {runSelectedMarkCommand,type SelectedMarkCommand} from "./selected-mark-commands";
import {selectionCapabilities,type SelectedMarkHost} from "./selected-mark-host";
let clipboard:SelectedMarkHost[]=[];
export function copySelectedMarks(hosts:SelectedMarkHost[]){clipboard=hosts.map(host=>({...host,registered:false,data:structuredClone(host.data)}));}
export function pasteSelectedMarks(destination:SelectedMarkHost[]){if(!destination.length||destination[0]?.walkthroughId!==clipboard[0]?.walkthroughId||destination[0]?.pageKey!==clipboard[0]?.pageKey||destination.some(host=>host.pending))return Promise.resolve({ok:false,reason:"Paste is unavailable on this page."});return runSelectedMarkCommand(clipboard,{type:"duplicate"});}
export function SelectedMarkMenu({hosts,target,onClose}:{hosts:SelectedMarkHost[];target:AnnotationMenuTarget;onClose:()=>void}){
 const [error,setError]=useState<string|null>(null),enabled=selectionCapabilities(hosts).mutate;
 const run=(command:SelectedMarkCommand)=>{void runSelectedMarkCommand(hosts,command).then(result=>{if(result.ok)onClose();else setError(result.reason??"Could not save selection.");});};
 const item=(key:string,label:string,action:()=>void,allowed=true)=>({key,label,disabled:!hosts.length||hosts.some(host=>host.pending)||!allowed,onClick:action});
 const allLocked=hosts.length>0&&hosts.every(host=>host.locked);
 return <><AnnotationContextMenu target={target} onClose={onClose} items={[
  item("duplicate","Duplicate",()=>run({type:"duplicate"})),
  item("cut","Cut",()=>{copySelectedMarks(hosts);run({type:"delete"});},enabled),
  item("copy","Copy",()=>{copySelectedMarks(hosts);onClose();}),
  item("paste","Paste",()=>{void pasteSelectedMarks(hosts).then(result=>{if(result.ok)onClose();else setError(result.reason??"Could not paste selection.");});},clipboard.length>0&&hosts[0]?.walkthroughId===clipboard[0]?.walkthroughId&&hosts[0]?.pageKey===clipboard[0]?.pageKey),
  item("delete","Delete",()=>run({type:"delete"}),enabled),
  item(allLocked?"unlock":"lock",allLocked?"Unlock":"Lock",()=>run({type:"lock",locked:!allLocked})),
  ...([["bringToFront","Bring to front"],["bringForward","Bring forward"],["sendBackward","Send backward"],["sendToBack","Send to back"]] as const).map(([direction,label])=>item(direction,label,()=>run({type:"arrange",direction}),enabled&&hosts.length===1)),
 ]}/>{error?<div role="status" style={{position:"fixed",left:target.x,top:target.y-30,zIndex:10001}}>{error}</div>:null}</>;
}
