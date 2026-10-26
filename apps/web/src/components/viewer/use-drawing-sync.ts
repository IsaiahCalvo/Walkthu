'use client';
import {useEffect,useSyncExternalStore} from 'react';
import {drawingAccountId,drawingSyncStore,startDrawingClientState,subscribeDrawingAccount} from './drawing-client-state';
import {EMPTY_DRAWING_SYNC,type DrawingWriter} from './drawing-sync-store';
import {refreshViewerHistory} from './viewer-session-history';
export function useDrawingSync(walkthroughId:string,ownsActiveViewer=true){
 const account=useSyncExternalStore(subscribeDrawingAccount,drawingAccountId,()=>null);
 const scope=drawingSyncStore.open(account??'',walkthroughId);
 const snapshot=useSyncExternalStore(scope.subscribe,scope.snapshot,()=>EMPTY_DRAWING_SYNC);
 useEffect(()=>{void startDrawingClientState();},[]);
 return {...(ownsActiveViewer?snapshot:EMPTY_DRAWING_SYNC),scope:walkthroughId,active:ownsActiveViewer,retryAvailable:false as const,refresh:()=>refreshViewerHistory(walkthroughId)};
}
export async function trackDrawingMutation<T extends {ok:boolean;reason?:string}>(walkthroughId:string,writer:DrawingWriter,id:string,run:()=>Promise<T>):Promise<T>{
 const initialAccount=drawingAccountId();
 let scope=drawingSyncStore.open(initialAccount??'',walkthroughId),write=scope.begin(writer,id);
 try{
  await startDrawingClientState();
  if(initialAccount!==null&&initialAccount!==drawingAccountId())throw new Error('Drawing account changed.');
  const activeScope=drawingSyncStore.open(drawingAccountId()??'',walkthroughId);
  if(activeScope!==scope){scope=activeScope;write=scope.begin(writer,id);}
  const result=await run();
  if(result.ok){write.ack();void refreshViewerHistory(walkthroughId);}else write.fail(result.reason??'Could not confirm the drawing change.');
  return result;
 }catch(error){write.fail('Connection interrupted. The drawing change is unconfirmed.');throw error;}
}
