"use client";

// AppShell's desktop toolbar hosts, with Walkthru supplying its own actions.
import {createContext,useCallback,useRef,useState,type ReactNode} from "react";
import {createPortal} from "react-dom";
import useLoadoutTransition,{useRowCrossfade,useLeavingRow} from "./hooks/useLoadoutTransition";
import useResponsiveToolbar from "./hooks/useResponsiveToolbar";
import "./toolbar-chrome.css";
import {ToolbarSettingsContext} from "./toolbar-settings";

export const TextMarkupActionRowContext=createContext<HTMLElement|null>(null);

export function SurveyToolbarChrome({left,groups,loadout,extras,history,actions,formatting,portalTarget,readonly=false}:{
  left:ReactNode;groups:ReactNode;loadout:ReactNode;extras:ReactNode;history:ReactNode;actions:ReactNode;formatting:ReactNode;portalTarget?:HTMLElement|null;readonly?:boolean;
}) {
  const [actionRow,setActionRow]=useState<HTMLDivElement|null>(null);
  const hostRef=useRef<HTMLDivElement>(null);
  const formatRef=useRef<HTMLDivElement>(null);
  const overflowRef=useRef<unknown[]>([]);
  const overflowByRow=useRef(new Map<string,{id:string;divider?:boolean}[]>());
  const registerOverflow=useCallback((key:string,entries:{id:string;divider?:boolean}[])=>{overflowByRow.current.set(key,entries);overflowRef.current=[...overflowByRow.current.values()].flat()},[]);
  const [formatEl,setFormatEl]=useState<HTMLDivElement|null>(null);
  const [slot,setSlot]=useState<HTMLDivElement|null>(null);
  const [ghost,setGhost]=useState<HTMLDivElement|null>(null);
  const [holder,setHolder]=useState<HTMLDivElement|null>(null);
  const [formatGhost,setFormatGhost]=useState<HTMLDivElement|null>(null);
  const plan=useResponsiveToolbar({hostRef,formatRowRef:formatRef,enabled:true,overflowSlotsRef:overflowRef});
  useLoadoutTransition(slot,ghost,true);
  useRowCrossfade(holder,formatGhost,true);
  const attachFormat=useCallback((node:HTMLDivElement|null)=>{formatRef.current=node;setFormatEl(node)},[]);
  const shown=Boolean(formatting);
  const {leaving,fading}=useLeavingRow(formatEl,shown,true);
  const row=<TextMarkupActionRowContext.Provider value={actionRow}><div ref={attachFormat} data-testid="viewer-tool-subrow" data-chrome-format-row="true" data-leaving={leaving||undefined} hidden={!shown&&!leaving}
    className="survey-format-row chrome-row-drop-in h-9 border-b overflow-x-auto overflow-y-hidden">
    <div ref={setHolder} data-chrome-settings-holder="true" data-format-tight={plan.tight||undefined} style={{position:"absolute",top:"50%",display:"flex",alignItems:"center",width:"max-content",gap:plan.tight?4:6,whiteSpace:"nowrap",font:"13px var(--font-ui)",left:plan.formatLeft??"50%",transform:plan.formatLeft==null?"translate(-50%,-50%)":"translateY(-50%)",visibility:fading?"hidden":undefined}}><ToolbarSettingsContext.Provider value={{plan,registerOverflow}}>{formatting}</ToolbarSettingsContext.Provider></div>
    <div ref={setFormatGhost} data-format-ghost-layer="true" aria-hidden="true" className="survey-toolbar-ghost"/>
  </div><div ref={setActionRow} data-text-selection-row="true" data-text-markup-host="" className="text-markup-host survey-controls"/></TextMarkupActionRowContext.Provider>;
  return <div data-testid="viewer-toolbar" data-readonly={readonly?"true":"false"} className="survey-toolbar-chrome relative z-50 shrink-0">
    <div ref={hostRef} className="survey-toolbar-main h-9 border-b">
      <div data-undo-redo-controls="true" className="survey-toolbar-history">{history}</div>
      <div data-tool-toolbar="true" className="survey-tool-groups" style={{left:plan.shift?-plan.shift:undefined}}>
        <div data-toolbar-left-block="true" className="survey-toolbar-left">{left}<div className="chrome-divider"/></div>
        {groups}
        <div ref={setSlot} data-toolbar-subtools="true" className="survey-toolbar-loadout">{loadout?<><div className="chrome-divider"/>{loadout}</>:null}</div>
        <div ref={setGhost} data-loadout-ghost-layer="true" aria-hidden="true" className="survey-toolbar-ghost"/>
      </div>
      <div data-toolbar-export="true" className="survey-toolbar-actions">{extras}{actions}</div>
    </div>
    {portalTarget===undefined?row:portalTarget?createPortal(row,portalTarget):null}
  </div>;
}
