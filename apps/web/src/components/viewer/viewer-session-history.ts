'use client';
import {useSyncExternalStore} from 'react';
export type ViewerHistoryRow={id:string;event_type:string;occurred_at:string;user_id:string;summary:string;annotation_id:string|null;page_number:number|null;floorId:string|null;assetId:string|null;pageIndex:number|null;payload:{actionType:string;annotationType:string;itemCount:number;markIds:string[];annotationIds:string[]}};
const EMPTY:readonly ViewerHistoryRow[]=Object.freeze([]),rows=new Map<string,readonly ViewerHistoryRow[]>(),listeners=new Set<()=>void>();
const assets=new Map<string,ReadonlyMap<string,string>>();
const record=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
export function registerViewerHistoryAssets(id:string,documents:readonly {floorId:string;assetId:string}[]){const map=new Map(documents.map(document=>[document.floorId,document.assetId]));assets.set(id,map);return()=>{if(assets.get(id)===map)assets.delete(id);};}
export function viewerSessionHistory(id:string){return rows.get(id)??EMPTY;}
export function viewerPdfSessionHistory(id:string,floorId:string,assetId:string){return viewerSessionHistory(id).filter(row=>row.floorId===floorId&&row.assetId===assetId);}
export function recordViewerHistory(id:string,payload:unknown,direction:'commit'|'undo'|'redo'){
 const data=record(payload);if(!id||!data)return;
 const changes=Array.isArray(data.changes)?data.changes.map(record).filter((c):c is Record<string,unknown>=>Boolean(c)):[];
 const imported=record(data.importedEdits),scope=record(imported?.scope);
 const groups=new Map<string,{floorId:string|null;assetId:string|null;pageIndex:number|null;action:string;type:string;ids:string[]}>();
 const add=(floorId:string|null,assetId:string|null,pageIndex:number|null,action:string,type:string,markId:string)=>{
  const key=JSON.stringify([floorId,assetId,pageIndex,action]);const group=groups.get(key)??{floorId,assetId,pageIndex,action,type,ids:[]};if(markId)group.ids.push(markId);groups.set(key,group);
 };
 for(const change of changes){
  const annotation=record(change.annotation),operation=record(change.operation),stroke=record(annotation?.stroke),shape=record(stroke?.shape),text=record(stroke?.text);
  if(!annotation)continue;
  const floor=typeof annotation.floor_id==='string'?annotation.floor_id:null;
  const asset=typeof annotation.asset_id==='string'?annotation.asset_id:floor?assets.get(id)?.get(floor)??null:null;
  const type=typeof shape?.kind==='string'?shape.kind:text?.callout?'callout':text?'text':typeof annotation.kind==='string'?annotation.kind:'mark';
  add(floor,asset,typeof annotation.page_index==='number'?annotation.page_index:null,operation?.type==='delete'?'delete':operation?.type==='restore'?'create':'edit',type,typeof annotation.id==='string'?annotation.id:'');
 }
 for(const entry of Array.isArray(imported?.edits)?imported.edits:[]){
  const edit=record(entry);if(!edit)continue;
  const floor=typeof scope?.floorId==='string'?scope.floorId:null,asset=typeof scope?.assetId==='string'?scope.assetId:floor?assets.get(id)?.get(floor)??null:null,page=typeof scope?.pageIndex==='number'?scope.pageIndex:null;
  add(floor,asset,page,edit.hidden===true?'delete':'edit','mark',typeof edit.sourceId==='string'?`${asset??floor}:${page}:${edit.sourceId}`:'');
 }
 // Page-order commands concern the walkthrough; they cannot be attributed to one PDF.
 if(!groups.size)add(null,null,null,'edit','page','');
 const now=new Date().toISOString(),next:ViewerHistoryRow[]=[];
 for(const group of groups.values()){
  const action=direction==='commit'?group.action:direction;
  next.push({id:crypto.randomUUID(),event_type:direction==='commit'?'annotation_changed':`annotation_${direction}_applied`,occurred_at:now,user_id:'session-user',summary:`You ${action==='create'?'created':action==='delete'?'deleted':'edited'} a mark`,annotation_id:group.ids.length===1?group.ids[0]!:null,page_number:group.pageIndex===null?null:group.pageIndex+1,floorId:group.floorId,assetId:group.assetId,pageIndex:group.pageIndex,payload:{actionType:action,annotationType:group.type,itemCount:group.ids.length||1,markIds:group.ids,annotationIds:group.ids}});
 }
 rows.set(id,[...viewerSessionHistory(id),...next].slice(-500));listeners.forEach(listener=>listener());
}
export function useViewerSessionHistory(id:string){return useSyncExternalStore(callback=>{listeners.add(callback);return()=>{listeners.delete(callback);};},()=>viewerSessionHistory(id),()=>EMPTY);}
