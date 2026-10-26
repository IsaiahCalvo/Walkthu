'use client';
import {projectDrawingHistory} from '@/lib/drawing-history';
import {useEffect,useSyncExternalStore} from 'react';
import {drawingHistoryStore,drawingAccountId,subscribeDrawingAccount,startDrawingClientState} from './drawing-client-state';
export type {ViewerHistoryRow} from '@/lib/drawing-history';
const empty=Object.freeze([]);
// Kept for callers that register assets. Scope now comes from the committed DB row.
export function registerViewerHistoryAssets(_id:string,_documents:readonly {floorId:string;assetId:string}[]){void _id;void _documents;return()=>{};}
export function viewerSessionHistory(id:string){return drawingHistoryStore.snapshot(id).rows;}
export function viewerPdfSessionHistory(id:string,floorId:string,assetId:string){return projectDrawingHistory(viewerSessionHistory(id),floorId,assetId);}
export async function refreshViewerHistory(id:string){await startDrawingClientState();return drawingHistoryStore.refresh(id);}
// Undo-stack compatibility: this is a read invalidation, never a client-authored event.
export function recordViewerHistory(id:string,_payload:unknown,_direction:'commit'|'undo'|'redo'){void _payload;void _direction;void refreshViewerHistory(id);}
export function useViewerHistoryState(id:string){
 const account=useSyncExternalStore(subscribeDrawingAccount,drawingAccountId,()=>null);
 const state=useSyncExternalStore(drawingHistoryStore.subscribe,()=>drawingHistoryStore.snapshot(id),()=>drawingHistoryStore.snapshot(''));
 useEffect(()=>{void refreshViewerHistory(id);},[id,account]);
 return state;
}
export function useViewerSessionHistory(id:string){return useViewerHistoryState(id).rows??empty;}
