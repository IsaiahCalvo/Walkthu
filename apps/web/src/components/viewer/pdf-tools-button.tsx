'use client';
import {lazy,Suspense,useEffect,useMemo,useState} from 'react';
import type {FloorRecord} from '@/lib/walkthroughs';
import {floorAssetFileProxyUrl} from '@/lib/walkthrough-read-model/floor-asset-proxy-url';
import {registerViewerHistoryAssets} from "./viewer-session-history";
import {PdfExportButton} from './pdf-export-button';
import {useViewerActiveState} from './viewer-active-state';
import {ShareModal} from './share-modal';
import {useIsReadonly} from './viewer-mode';
const PdfToolsDialog=lazy(()=>import('./survey/components/PdfToolsDialog'));
export function ViewerPdfControls({walkthroughId,floors,activeFloorId,title}:{walkthroughId:string;floors:ReadonlyArray<FloorRecord>;activeFloorId:string|null;title:string}){
 const [open,setOpen]=useState(false),viewer=useViewerActiveState();
 const [shareOpen,setShareOpen]=useState(false),readonly=useIsReadonly();
 const sources=useMemo(()=>floors.flatMap(floor=>{
  const asset=floor.floor_assets.find(a=>a.id===floor.active_asset_id);if(!asset||asset.format!=='pdf')return [];
  return [{id:floor.id,name:asset.original_filename||`${floor.name}.pdf`,getBytes:async()=>{const response=await fetch(floorAssetFileProxyUrl({id:asset.id,storage_path:asset.storage_path}));if(!response.ok)throw new Error('Could not load the source PDF.');return new Uint8Array(await response.arrayBuffer());}}];
 }),[floors]);
 useEffect(()=>registerViewerHistoryAssets(walkthroughId,floors.flatMap(floor=>floor.active_asset_id?[{floorId:floor.id,assetId:floor.active_asset_id}]:[])),[walkthroughId,floors]);
 const main=sources.find(s=>s.id===activeFloorId),others=sources.filter(s=>s!==main);
 return <><PdfExportButton toolbar walkthroughId={walkthroughId} floors={floors} activeFloorId={activeFloorId} title={title} onPdfTools={main?()=>setOpen(true):undefined} onShare={readonly?undefined:()=>setShareOpen(true)}/>{!readonly?<ShareModal walkthroughId={walkthroughId} open={shareOpen} onClose={()=>setShareOpen(false)}/>:null}{open&&main&&viewer.isActive&&viewer.walkthroughId===walkthroughId?<Suspense fallback={<span role="status">Loading PDF tools…</span>}><PdfToolsDialog open onClose={()=>setOpen(false)} sources={[main]} others={others}/></Suspense>:null}</>;
}
