"use client";
import {useEffect,useEffectEvent,type RefObject} from "react";
import {registerLightPopover} from "./components/dismissRules";

// Keep portalled Radix settings above the host editor in Survey's dismiss stack.
export function useToolbarPopover(open:boolean,onClose:()=>void,trigger:RefObject<HTMLElement|null>,content:RefObject<HTMLElement|null>){
 const close=useEffectEvent(onClose);
 useEffect(()=>{
  if(!open)return;
  return registerLightPopover({close:()=>close(),contains:target=>target instanceof Node&&(Boolean(trigger.current?.contains(target))||Boolean(content.current?.contains(target)))});
 },[open,trigger,content]);
}
