"use client";
import {createContext,useContext,useLayoutEffect,useId,type ReactNode} from "react";
import ToolbarOverflowMenu from "./components/ToolbarOverflowMenu";
import {slotDefinition} from "./utils/responsiveToolbar";

type Slot={id:string;divider?:boolean;canCompact?:boolean;render:(compact:boolean)=>ReactNode};
type Plan={compact:string[];overflow:string[];textRowStep?:string};
export const ToolbarSettingsContext=createContext<{plan:Plan;registerOverflow:(key:string,entries:{id:string;divider?:boolean}[])=>void}|null>(null);

/** The source planner chooses the look; the same control moves into More. */
export function ToolbarSettings({slots}:{slots:Slot[]}){
 const key=useId();
 const context=useContext(ToolbarSettingsContext);
 const register=context?.registerOverflow;
 const plan=context?.plan??{compact:[],overflow:[]};
 const overflow=slots.filter(slot=>plan.overflow.includes(slot.id));
 useLayoutEffect(()=>{
  register?.(key,overflow.map(({id,divider})=>({id,divider})));
 });
 useLayoutEffect(()=>()=>register?.(key,[]),[register,key]);
 return <>{slots.filter(slot=>!plan.overflow.includes(slot.id)).map(slot=><span key={slot.id} data-toolbar-settings-row="true" style={{display:"contents"}}>
  {slot.divider?<span className="chrome-divider" data-toolbar-slot-divider={slot.id}/>:null}
  <span data-toolbar-slot={slot.id} data-toolbar-compact={plan.compact.includes(slot.id)?"true":undefined} data-toolbar-can-compact={slot.canCompact===false?"false":undefined} className="inline-flex items-center">{slot.render(plan.compact.includes(slot.id))}</span>
 </span>)}<ToolbarOverflowMenu items={overflow.map(slot=>({id:slot.id,label:slotDefinition(slot.id)?.label,node:slot.render(false)}))}/></>;
}
