"use client";
import {useEffect,useEffectEvent,type RefObject} from "react";
import {registerLightPopover,watchLightPopover} from "./components/dismissRules";

// Keep portalled Radix settings above the host editor in Survey's dismiss stack.
export function useToolbarPopover(open:boolean,onClose:(event?:Event,reason?:string)=>void,trigger:RefObject<HTMLElement|null>,content:RefObject<HTMLElement|null>,outside=false){
 const close=useEffectEvent(onClose);
 useEffect(()=>{
  if(!open)return;
  const register=outside?watchLightPopover:registerLightPopover;
  return register({close:(event?:Event,reason?:string)=>close(event,reason),contains:target=>target instanceof Node&&(Boolean(trigger.current?.contains(target))||Boolean(content.current?.contains(target)))});
 },[open,trigger,content,outside]);
}
