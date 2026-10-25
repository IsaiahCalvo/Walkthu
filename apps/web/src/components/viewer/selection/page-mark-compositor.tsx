"use client";
import {useEffect,useState,type ReactNode,type RefObject} from "react";
import {createPortal} from "react-dom";
type Surface={root:HTMLDivElement;nodes:Map<string,{node:HTMLDivElement;rank:number}>};
const surfaces=new WeakMap<Element,Surface>();
function order(surface:Surface){[...surface.nodes.entries()].sort(([ak,a],[bk,b])=>a.rank-b.rank||ak.localeCompare(bk)).forEach(([,entry],index)=>{entry.node.style.zIndex=String(index+1);surface.root.appendChild(entry.node);});}
export function PageMarkPortal({anchorRef,id,kind,rank,children}:{anchorRef:RefObject<Element|null>;id:string;kind:"native"|"imported";rank:number;children:ReactNode}){
 const [target,setTarget]=useState<HTMLDivElement|null>(null);
 useEffect(()=>{
  const page=anchorRef.current?.closest("[data-page-key]");if(!page)return;
  let surface=surfaces.get(page);
  if(!surface){const root=document.createElement("div");root.dataset.pageMarkCompositor="";Object.assign(root.style,{position:"absolute",inset:"0",pointerEvents:"none",zIndex:"54"});page.appendChild(root);surface={root,nodes:new Map()};surfaces.set(page,surface);}
  const key=`${kind}:${id}`,node=document.createElement("div");node.dataset.pageMarkId=id;node.dataset.pageMarkKind=kind;Object.assign(node.style,{position:"absolute",inset:"0",pointerEvents:"none"});surface.nodes.set(key,{node,rank});order(surface);
  // Commit the external DOM target before a caller can act on fallback hit paths.
  setTarget(node);
  return()=>{surface!.nodes.delete(key);node.remove();if(!surface!.nodes.size){surface!.root.remove();surfaces.delete(page);}};
 // Rank changes update the existing portal instead of dropping pointer capture.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[anchorRef,id,kind]);
 useEffect(()=>{const page=anchorRef.current?.closest("[data-page-key]"),surface=page?surfaces.get(page):null,entry=surface?.nodes.get(`${kind}:${id}`);if(surface&&entry){entry.rank=rank;entry.node.dataset.pageMarkRank=String(rank);order(surface);}},[anchorRef,id,kind,rank]);
 return target?createPortal(children,target):<>{children}</>;
}
