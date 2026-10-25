"use client";
import {useEffect,useState,type RefObject} from "react";
import type {SelectedMarkBox} from "./selected-mark-host";
export function useSelectionPageFrame(ref:RefObject<Element|null>,enabled:boolean){
 const [frame,setFrame]=useState<{rect:SelectedMarkBox;root:HTMLElement|null;nativeLayer:boolean}|null>(null);
 useEffect(()=>{
  if(!enabled)return;
  let request=0;
  const measure=()=>{
   const element=ref.current,rect=element?.getBoundingClientRect();
   if(rect){const root=element?.closest<HTMLElement>('[data-testid="walkthrough-viewer"]')??null,nativeLayer=Boolean(element?.closest("[data-page-key]")?.querySelector("[data-stroke-layer-page]"));setFrame(current=>current&&current.rect.left===rect.left&&current.rect.top===rect.top&&current.rect.width===rect.width&&current.rect.height===rect.height&&current.root===root&&current.nativeLayer===nativeLayer?current:{rect:{left:rect.left,top:rect.top,width:rect.width,height:rect.height},root,nativeLayer});}
   request=requestAnimationFrame(measure);
  };
  request=requestAnimationFrame(measure);return()=>cancelAnimationFrame(request);
 },[ref,enabled]);
 return frame;
}
