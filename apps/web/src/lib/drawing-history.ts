export type HistoryDirection = 'commit' | 'undo' | 'redo';
export function isHistoryDirection(value:unknown):value is HistoryDirection{return value==='commit'||value==='undo'||value==='redo';}
export type DrawingHistoryScope={floorId:string|null;assetId:string|null;pageIndex:number|null;markIds:string[];itemCount:number};
export type ViewerHistoryRow = {
 scopes:DrawingHistoryScope[];
 id:string;event_type:string;occurred_at:string;user_id:string|null;summary:string;
 pageUnavailable?:boolean;
 annotation_id:string|null;page_number:number|null;floorId:string|null;assetId:string|null;pageIndex:number|null;
 payload:{actionType:string;annotationType:string;itemCount:number;markIds:string[];annotationIds:string[];restoredFromHistory?:boolean};
};
export function parseDrawingHistoryRow(value:unknown):ViewerHistoryRow|null {
 if(!value||typeof value!=='object')return null;
 const row=value as Record<string,unknown>;
 if(typeof row.id!=='string'||typeof row.occurred_at!=='string'||!Number.isFinite(Date.parse(row.occurred_at))||!isHistoryDirection(row.direction)||typeof row.action_type!=='string'||!['create','edit','delete','restore'].includes(row.action_type)||typeof row.annotation_type!=='string'||!Array.isArray(row.mark_ids)||row.mark_ids.some(id=>typeof id!=='string')||!Number.isSafeInteger(row.item_count)||Number(row.item_count)<1)return null;
 for(const key of ['actor_id','floor_id','asset_id'])if(row[key]!==null&&typeof row[key]!=='string')return null;
 if(row.page_index!==null&&(!Number.isInteger(row.page_index)||Number(row.page_index)<0))return null;
 if(!Array.isArray(row.scopes)||!row.scopes.length||row.scopes.length>4000)return null;
 const scopes:DrawingHistoryScope[]=[];
 for(const value of row.scopes){
  if(!value||typeof value!=='object')return null;const scope=value as Record<string,unknown>;
  if((scope.floorId!==null&&typeof scope.floorId!=='string')||(scope.assetId!==null&&typeof scope.assetId!=='string')||(scope.pageIndex!==null&&(!Number.isInteger(scope.pageIndex)||Number(scope.pageIndex)<0))||!Array.isArray(scope.markIds)||scope.markIds.some(id=>typeof id!=='string')||!Number.isInteger(scope.itemCount)||Number(scope.itemCount)<1)return null;
  scopes.push(scope as DrawingHistoryScope);
 }
 const ids=row.mark_ids as string[],pageIndex=row.page_index as number|null;
 return {scopes,id:row.id,event_type:row.direction==='commit'?'annotation_changed':`annotation_${row.direction}_applied`,occurred_at:row.occurred_at,user_id:row.actor_id as string|null,summary:`${typeof row.actor_name==='string'&&row.actor_name.trim()?row.actor_name.trim():'Collaborator'} ${row.direction==='undo'?'undid a change':row.direction==='redo'?'redid a change':`${row.action_type==='create'?'added':row.action_type==='delete'?'deleted':row.action_type==='restore'?'restored':'edited'} a ${row.annotation_type==='page'?'page':'mark'}`}`,annotation_id:ids.length===1?ids[0]!:null,page_number:null,floorId:row.floor_id as string|null,assetId:row.asset_id as string|null,pageIndex,payload:{actionType:row.action_type,annotationType:row.annotation_type,itemCount:Number(row.item_count),markIds:ids,annotationIds:ids,...(row.action_type==='restore'?{restoredFromHistory:true}:{})}};
}

export function projectDrawingHistory(rows:readonly ViewerHistoryRow[],floorId:string,assetId:string):ViewerHistoryRow[]{
 return rows.flatMap(row=>{
  const scopes=row.scopes.filter(scope=>scope.floorId===floorId&&scope.assetId===assetId);if(!scopes.length)return [];
  const ids=[...new Set(scopes.flatMap(scope=>scope.markIds))],pageIndex=scopes.length===1?scopes[0]!.pageIndex:null;
  return [{...row,scopes,floorId,assetId,pageIndex,page_number:null,annotation_id:ids.length===1?ids[0]!:null,payload:{...row.payload,markIds:ids,annotationIds:ids,itemCount:scopes.reduce((sum,scope)=>sum+scope.itemCount,0)}}];
 });
}

export type DrawingHistoryPage={floorId:string;assetId?:string;pageIndex:number;sheetNumber:number};
/** Display order is supplied by the current viewer or the chosen export. */
export function resolveDrawingHistoryPages(rows:readonly ViewerHistoryRow[],pages:readonly DrawingHistoryPage[]):ViewerHistoryRow[]{
 const pageNumbers=new Map(pages.filter(page=>page.assetId).map(page=>[JSON.stringify([page.floorId,page.assetId,page.pageIndex]),page.sheetNumber]));
 return rows.map(row=>{
  const page=row.floorId!==null&&row.assetId!==null&&row.pageIndex!==null?pageNumbers.get(JSON.stringify([row.floorId,row.assetId,row.pageIndex])):undefined;
  return {...row,page_number:page??null,pageUnavailable:row.pageIndex!==null&&page===undefined};
 });
}
