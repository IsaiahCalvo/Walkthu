"use client";
import {useSyncExternalStore} from "react";
import {loadSelectMode,saveSelectMode,type SelectMode} from "./utils/selectModes";
import type {LassoMode} from "./utils/lassoGeometry";

export type SelectionSettings={mode:SelectMode;operation:"replace"|"add"|"subtract";lassoMode:LassoMode};
const defaults:SelectionSettings={mode:"rectangle",operation:"replace",lassoMode:"window"};
let state=defaults;
let hydrated=false;
const listeners=new Set<()=>void>();
export const selectionModeStore={
  getState:()=>{
    if(!hydrated&&typeof window!=="undefined") {hydrated=true;try {state={...state,mode:loadSelectMode()};} catch { /* Storage can be unavailable in embedded browsers. */ }}
    return state;
  },
  subscribe:(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};},
  set:(patch:Partial<SelectionSettings>)=>{
    state={...selectionModeStore.getState(),...patch};
    if(patch.mode)try {saveSelectMode(patch.mode);} catch { /* Keep the in-memory choice when storage is unavailable. */ }
    listeners.forEach(listener=>listener());
  },
};
export function useSelectionSettings(){return useSyncExternalStore(selectionModeStore.subscribe,selectionModeStore.getState,()=>defaults);}
