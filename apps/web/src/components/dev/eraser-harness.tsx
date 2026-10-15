"use client";
import { useState, useSyncExternalStore } from "react";
import { PageStrokeOverlay, type AnnotationRecord } from "../viewer/stroke-layer/stroke-layer";
import { shapeDraftStroke } from "../viewer/stroke-layer/shape-geometry";
const key="walkthru-eraser-fixture-v1";
const subscribe=()=>()=>{};
const noop=()=>{};
function initial():AnnotationRecord[]{
  const row=(id:string,stroke:AnnotationRecord["stroke"]):AnnotationRecord=>({id,walkthrough_id:"eraser-fixture",floor_id:"floor-1",pageIndex:0,kind:"pen",stroke,revision:1,updated_at:"2026-10-15T00:00:00.000Z"});
  const shape=shapeDraftStroke({tool:"shape-rect",start:{xPct:.55,yPct:.15},end:{xPct:.85,yPct:.4},constrain:false,pageWidth:1000,pageHeight:600,color:"#000000",widthPx:3})!;
  return [row("ink",{points:[{xPct:.1,yPct:.25},{xPct:.42,yPct:.25}],color:"#000000",widthPx:24,opacity:1}),row("shape",shape),row("text",{points:[{xPct:.1,yPct:.65},{xPct:.4,yPct:.8}],color:"#000000",widthPx:20,opacity:1,text:{kind:"text",value:"Check the entrance",fontSizePx:20}})];
}
function StoredEraserHarness(){
  const [annotations,setAnnotations]=useState<AnnotationRecord[]>(()=>{try{return JSON.parse(localStorage.getItem(key)??"null")??initial()}catch{return initial()}});
  const [mode,setMode]=useState<"partial"|"entire">("partial"),[readonly,setReadonly]=useState(false),[commits,setCommits]=useState(0),[rejected,setRejected]=useState(0);
  const [history,setHistory]=useState<AnnotationRecord[][]>([]),[future,setFuture]=useState<AnnotationRecord[][]>([]);
  const replace=(next:AnnotationRecord[])=>{setAnnotations(next);localStorage.setItem(key,JSON.stringify(next));};
  return <main style={{padding:20,color:"#111",background:"#eee",minHeight:"100vh"}}>
    <h1>Local PDF eraser fixture</h1><p>Uses the app’s actual annotation overlay. Changes stay in this browser fixture.</p>
    <div style={{display:"flex",gap:12,marginBottom:12}}>
      <button onClick={()=>setMode("partial")} aria-pressed={mode==="partial"}>Partial</button><button onClick={()=>setMode("entire")} aria-pressed={mode==="entire"}>Whole</button>
      <button onClick={()=>{const last=history.at(-1);if(last){setHistory(history.slice(0,-1));setFuture([...future,annotations]);replace(last);}}}>Undo fixture</button>
      <button onClick={()=>{const last=future.at(-1);if(last){setFuture(future.slice(0,-1));setHistory([...history,annotations]);replace(last);}}}>Redo fixture</button>
      <button onClick={()=>setReadonly(value=>!value)} aria-pressed={readonly}>Read only</button>
      <button onClick={()=>{setHistory([]);setFuture([]);replace(initial());setCommits(0);}}>Reset fixture</button>
    </div>
    <output style={{display:"block",height:80,overflow:"auto",fontSize:10}} data-testid="eraser-fixture-status">{JSON.stringify({annotations,commits,rejected,undo:history.length,redo:future.length})}</output>
    <div style={{position:"relative",width:1000,height:600,background:"white",marginTop:12}}>
      <PageStrokeOverlay floorId="floor-1" pageIndex={0} pageKey="floor-1:0" activeTool="eraser" canMutate={!readonly} eraserMode={mode} eraserRadiusPx={12}
        penStyle={{color:"#000000",widthPx:3}} highlighterStyle={{color:"#ffff00",widthPx:16}} textStyle={{color:"#000000",widthPx:20,opacity:1}}
        annotations={annotations} selectedAnnotationIds={new Set()} liveStroke={null} onStrokeStart={noop} onStrokePoint={noop} onStrokeEnd={noop} onStrokeCancel={noop} onTextCreate={noop}
        onEraseAnnotation={noop} onUpdateAnnotation={noop} onPartialErase={changes=>{if(readonly)return;setHistory([...history,annotations]);setFuture([]);const byId=new Map(changes.map(change=>[change.annotation.id,change.stroke]));replace(annotations.flatMap(annotation=>{if(!byId.has(annotation.id))return [annotation];const stroke=byId.get(annotation.id);return stroke?[{...annotation,stroke,revision:(annotation.revision??1)+1}]:[];}));setCommits(value=>value+1);}}
        onPartialEraseRejected={()=>setRejected(value=>value+1)} onSelectAnnotation={noop} onClearSelection={noop} onPageRendered={noop}/>
    </div>
  </main>;
}
export function EraserHarness(){const ready=useSyncExternalStore(subscribe,()=>true,()=>false);return ready?<StoredEraserHarness/>:<p>Opening fixture…</p>;}
