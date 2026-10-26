import type {DrawingHistoryResult} from '@/app/actions/drawing-history-actions';
import type {ViewerHistoryRow} from '@/lib/drawing-history';
export type DrawingHistorySnapshot={rows:readonly ViewerHistoryRow[];userId:string|null;status:'idle'|'loading'|'ready'|'error';error:string|null;truncated:boolean};
const EMPTY:DrawingHistorySnapshot=Object.freeze({rows:[],userId:null,status:'idle',error:null,truncated:false});
export function createDrawingHistoryStore(load:(id:string)=>Promise<DrawingHistoryResult>){
 const entries=new Map<string,DrawingHistorySnapshot>(),epochs=new Map<string,object>(),listeners=new Set<()=>void>();
 const emit=()=>listeners.forEach(fn=>fn());
 const snapshot=(id:string)=>entries.get(id)??EMPTY;
 return {
  snapshot,
  subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},
  clear(){entries.clear();epochs.clear();emit();},
  async refresh(id:string){
   const epoch={};epochs.set(id,epoch);entries.set(id,{...snapshot(id),status:'loading',error:null});emit();
   let result:DrawingHistoryResult;
   try{result=await load(id);}catch{result={ok:false,reason:'Could not load saved history.'};}
   if(epochs.get(id)!==epoch)return null;
   entries.set(id,result.ok?{rows:result.rows,userId:result.userId,status:'ready',error:null,truncated:result.truncated}:{...EMPTY,status:'error',error:result.reason});emit();return result;
  },
 };
}
