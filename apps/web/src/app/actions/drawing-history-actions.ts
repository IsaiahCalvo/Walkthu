'use server';
import {requireUser} from '@/lib/auth';
import {authorizeWalkthroughAction} from '@/lib/walkthrough-action-access';
import {parseDrawingHistoryRow,type ViewerHistoryRow} from '@/lib/drawing-history';
import {createClient} from '@/utils/supabase/server';
export type DrawingHistoryResult={ok:true;userId:string;rows:ViewerHistoryRow[];truncated:boolean}|{ok:false;reason:string};
export async function readDrawingHistoryAction(walkthroughId:string):Promise<DrawingHistoryResult>{
 if(!/^[0-9a-f-]{36}$/i.test(walkthroughId))return {ok:false,reason:'Invalid drawing.'};
 try{
  const user=await requireUser(),supabase=await createClient();
  if(!await authorizeWalkthroughAction({supabase,userId:user.id,walkthroughId,permission:'read'}))return {ok:false,reason:'Drawing unavailable.'};
  const {data,error}=await supabase.rpc('read_drawing_history',{p_walkthrough_id:walkthroughId});
  if(error||!data||!Array.isArray(data.rows)||data.rows.length>500||typeof data.truncated!=='boolean')return {ok:false,reason:'Could not load saved history.'};
  const rows:ViewerHistoryRow[]=[];let bytes=128,truncated=data.truncated;
  for(const value of data.rows){
   const row=parseDrawingHistoryRow(value);if(!row)return {ok:false,reason:'Could not confirm saved history.'};
   const size=new TextEncoder().encode(JSON.stringify(row)).byteLength+1;
   if(bytes+size>524288){truncated=true;break;}
   rows.push(row);bytes+=size;
  }
  return {ok:true,userId:user.id,rows,truncated};
 }catch{return {ok:false,reason:'Could not load saved history.'};}
}
