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
  const {data,error}=await supabase.from('drawing_history_events').select('id,scopes,actor_id,actor_name,floor_id,asset_id,page_index,direction,action_type,annotation_type,item_count,mark_ids,occurred_at').eq('walkthrough_id',walkthroughId).order('occurred_at',{ascending:false}).order('id',{ascending:false}).limit(501);
  if(error||!data)return {ok:false,reason:'Could not load saved history.'};
  const parsed=data.slice(0,500).map(parseDrawingHistoryRow);
  if(parsed.some(row=>row===null))return {ok:false,reason:'Could not confirm saved history.'};
  return {ok:true,userId:user.id,rows:parsed as ViewerHistoryRow[],truncated:data.length>500};
 }catch{return {ok:false,reason:'Could not load saved history.'};}
}
