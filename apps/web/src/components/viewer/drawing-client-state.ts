'use client';
import {createClient} from '@/utils/supabase/client';
import {readDrawingHistoryAction} from '@/app/actions/drawing-history-actions';
import {createDrawingHistoryStore} from './drawing-history-store';
import {createDrawingSyncStore} from './drawing-sync-store';
export const drawingHistoryStore=createDrawingHistoryStore(async id=>{
 const expectedAccount=accountId;
 const result=await readDrawingHistoryAction(id);
 return result.ok&&expectedAccount!==null&&result.userId!==expectedAccount?{ok:false,reason:"Drawing account changed. Reload history."}:result;
});
export const drawingSyncStore=createDrawingSyncStore();
let accountId:string|null=null,started=false;
let ready:Promise<void>|null=null;
const listeners=new Set<()=>void>();
export const subscribeDrawingAccount=(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};};
export const drawingAccountId=()=>accountId;
function accountChanged(id:string|null){
 if(id===accountId)return;
 accountId=id;drawingHistoryStore.clear();drawingSyncStore.clear();listeners.forEach(listener=>listener());
}
export function startDrawingClientState(){
 if(typeof window==='undefined')return Promise.resolve();
 if(started)return ready??Promise.resolve();started=true;
 const network=()=>drawingSyncStore.online(navigator.onLine);
 network();window.addEventListener('online',network);window.addEventListener('offline',network);
 try{
  const client=createClient();
  let authEventSeen=false;
  client.auth.onAuthStateChange((_event,session)=>{authEventSeen=true;accountChanged(session?.user.id??null);});
  ready=client.auth.getSession().then(({data})=>{if(!authEventSeen)accountChanged(data.session?.user.id??null);}).catch(()=>{});
 }catch{ready=Promise.resolve();}
 return ready;
}
