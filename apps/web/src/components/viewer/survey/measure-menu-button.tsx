"use client";
import {useRef,useState} from "react";
import {createPortal} from "react-dom";
import {SurveyIcon} from "./SurveyIcon";
import {useTooltip} from "./tabs/Tooltip";
import DismissBarrier from "./components/DismissBarrier";

// PDFViewer's folded Measure group, with host tool and page-scale callbacks.
export function MeasureMenuButton({mode,scaleOpen,onPick,onScale}:{mode:"length"|"area"|null;scaleOpen:boolean;onPick:(mode:"length"|"area")=>void;onScale?:()=>void}){
 const [rect,setRect]=useState<{left:number;top:number}|null>(null);
 const menu=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),tip=useTooltip();
 const items=[{key:"length",label:"Length",icon:"measureLength"},{key:"area",label:"Area",icon:"measureArea"},{key:"scale",label:"Page scale…",icon:"measureScale"}] as const;
 return <><button ref={trigger} type="button" data-measure-tool="menu" data-tool-switch="true" aria-label="Measure" aria-pressed={Boolean(mode)||scaleOpen} aria-haspopup="menu" aria-expanded={Boolean(rect)} {...tip("Measure","below")} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)] aria-pressed:text-[var(--accent)]" onClick={event=>{const r=event.currentTarget.getBoundingClientRect();setRect(open=>open?null:{left:r.left,top:r.bottom+6});}}><SurveyIcon name={items.find(item=>item.key===mode)?.icon??"measureScale"} size={16}/></button>
 {rect?createPortal(<><DismissBarrier active menu insideRefs={[menu,trigger]} onDismiss={()=>setRect(null)}/><div ref={menu} role="menu" aria-label="Measure" data-measure-menu="true" className="viewer-editorial survey-controls" style={{position:"fixed",top:rect.top,left:Math.max(8,Math.min(rect.left,window.innerWidth-188)),width:180,zIndex:10000,background:"var(--bg-elev-1)",border:"1px solid var(--border-1)",borderRadius:6,boxShadow:"0 4px 16px #0009",padding:4,display:"flex",flexDirection:"column",color:"var(--text-secondary)",font:"13px/normal var(--font-ui)"}}>{items.map(item=><button key={item.key} type="button" role="menuitem" data-measure-tool={item.key} disabled={item.key==="scale"&&!onScale} className="flex min-h-10 items-center justify-start gap-2 rounded px-[10px] text-left hover:bg-[var(--bg-elev-2)]" style={{color:mode===item.key?"var(--accent)":undefined}} onClick={event=>{setRect(null);if(item.key==="scale")onScale?.();else{onPick(item.key);if(item.key==="area")event.currentTarget.blur();}}}><SurveyIcon name={item.icon} size={16}/>{item.label}</button>)}</div></>,document.body):null}</>;
}
