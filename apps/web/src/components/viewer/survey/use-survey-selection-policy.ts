"use client";
import {useEffect,useEffectEvent,useRef} from "react";
import {getToolSwitchSelectionClearReason} from "./utils/selectModes";
import {shouldIgnoreViewerHotkeyTarget} from "../viewer-hotkeys";
import type {ToolId} from "../viewer-toolbar";

export function useSurveySelectionPolicy({tool,isActive,clear}:{tool:ToolId;isActive:boolean;clear:()=>void}){
  const previous=useRef(tool);
  const clearCurrent=useEffectEvent(clear);
  useEffect(()=>{
    const reason=getToolSwitchSelectionClearReason(previous.current,tool);
    previous.current=tool;
    if(isActive&&reason)clearCurrent();
  },[tool,isActive]);
  useEffect(()=>{
    if(!isActive)return;
    const key=(event:KeyboardEvent)=>{
      if(event.key!=="Escape"||event.defaultPrevented||shouldIgnoreViewerHotkeyTarget(event.target))return;
      window.getSelection()?.removeAllRanges();
      clearCurrent();
    };
    window.addEventListener("keydown",key);
    return()=>window.removeEventListener("keydown",key);
  },[isActive]);
}
