"use client";
import {commitImportedPdfAnnotationEditsAction} from "@/components/viewer/drawing-actions";
import {parsePersistedImportedPdfAnnotationEdit,type ImportedPdfAnnotationEditProposal,type PersistedImportedPdfAnnotationEdit} from '@/lib/imported-pdf-annotation-edit-contract';
import type {ImportedPdfAnnotationEditPageScope} from './pdf-imported-annotation-overlay-edit-context';
import type {AnnotationHistoryMutationCommand} from './stroke-layer/annotation-history-mutation';

export type ImportedHistoryScope=Pick<ImportedPdfAnnotationEditPageScope,'walkthroughId'|'floorId'|'assetId'|'sourceAssetId'|'pageIndex'>;
export type ImportedHistoryPayload={scope:ImportedHistoryScope;edits:ImportedPdfAnnotationEditProposal[]};
const changes=new Set<(command:AnnotationHistoryMutationCommand)=>void>();
const listeners=new Map<string,Set<(edits:PersistedImportedPdfAnnotationEdit[])=>void>>();
const scopeKey=(scope:ImportedHistoryScope)=>[scope.walkthroughId,scope.floorId,scope.assetId,scope.sourceAssetId,scope.pageIndex].join(':');
export function onImportedHistory(handler:(command:AnnotationHistoryMutationCommand)=>void){changes.add(handler);return()=>{changes.delete(handler);};}
export function publishImportedHistory(command:AnnotationHistoryMutationCommand,submitted:ImportedPdfAnnotationEditProposal[]){
 const payload=command.redo.importedEdits;
 if(payload)recordConfirmedRevisions(payload.scope,submitted,payload.edits.map(edit=>({sourceId:edit.sourceId,revision:edit.expectedRevision})));
 changes.forEach(handler=>handler(structuredClone(command)));
}
export function onImportedHistoryEdits(scope:ImportedHistoryScope,handler:(edits:PersistedImportedPdfAnnotationEdit[])=>void){
 const key=scopeKey(scope),set=listeners.get(key)??new Set();set.add(handler);listeners.set(key,set);
 return()=>{set.delete(handler);if(!set.size)listeners.delete(key);};
}
export function publishConfirmedImportedEdits(scope:ImportedHistoryScope,edits:PersistedImportedPdfAnnotationEdit[],submitted:ImportedPdfAnnotationEditProposal[]){
 recordConfirmedRevisions(scope,submitted,edits);
 listeners.get(scopeKey(scope))?.forEach(handler=>handler(edits));
}
export function importedHistoryScope(scope:ImportedHistoryScope):ImportedHistoryScope {
 const {walkthroughId,floorId,assetId,sourceAssetId,pageIndex}=scope;return {walkthroughId,floorId,assetId,sourceAssetId,pageIndex};
}
// Each edge is a revision transition confirmed by our own submitted mutation.
// A revision learned from refresh/conflict is never an edge: an outside writer
// must still make an older command conflict instead of silently being replaced.
const localRevisionChains=new Map<string,Map<number,number>>();
function revisionKey(scope:ImportedHistoryScope,sourceId:string){return `${scopeKey(scope)}:${sourceId}`;}
function recordConfirmedRevisions(scope:ImportedHistoryScope,submitted:ImportedPdfAnnotationEditProposal[],confirmed:{sourceId:string;revision:number}[]){
 for(const edit of submitted){
  const revision=confirmed.find(row=>row.sourceId===edit.sourceId)?.revision;
  if(revision!==edit.expectedRevision+1)continue;
  const key=revisionKey(scope,edit.sourceId),chain=localRevisionChains.get(key)??new Map();
  chain.set(edit.expectedRevision,revision);localRevisionChains.set(key,chain);
 }
}
export function replayRevision(scope:ImportedHistoryScope,edit:ImportedPdfAnnotationEditProposal){
 const chain=localRevisionChains.get(revisionKey(scope,edit.sourceId));
 let revision=edit.expectedRevision;
 while(chain?.has(revision))revision=chain.get(revision)!;
 return revision;
}
export async function replayImportedHistory(payload:ImportedHistoryPayload,mutationId:string,direction:import("@/lib/drawing-history").HistoryDirection="commit") {
 try {
  const submitted=payload.edits.map(edit=>({...edit,expectedRevision:replayRevision(payload.scope,edit)}));
  const result=await commitImportedPdfAnnotationEditsAction({...payload.scope,mutationId,edits:submitted},direction);
  if(!result.ok)return {ok:false,reason:result.reason} as const;
  const rows=result.edits.map(parsePersistedImportedPdfAnnotationEdit);
  if(rows.length!==payload.edits.length || payload.edits.some(edit=>!rows.some(row=>row?.sourceId===edit.sourceId)))return {ok:false,reason:'Could not confirm imported PDF edits.'} as const;
  const edits=rows as PersistedImportedPdfAnnotationEdit[];
  recordConfirmedRevisions(payload.scope,submitted,edits);
  listeners.get(scopeKey(payload.scope))?.forEach(handler=>handler(edits));
  return {ok:true,edits} as const;
 }catch{return {ok:false,reason:'Could not save imported PDF edits.'} as const;}
}
export function renewImportedHistory(command:AnnotationHistoryMutationCommand,edits:PersistedImportedPdfAnnotationEdit[]):AnnotationHistoryMutationCommand {
 const revisions=new Map(edits.map(edit=>[edit.sourceId,edit.revision]));
 const renew=(payload:AnnotationHistoryMutationCommand['undo'])=>({...payload,mutationId:crypto.randomUUID(),importedEdits:payload.importedEdits?{...payload.importedEdits,edits:payload.importedEdits.edits.map(edit=>({...edit,expectedRevision:revisions.get(edit.sourceId)??edit.expectedRevision}))}:undefined});
 return {...command,undo:renew(command.undo),redo:renew(command.redo)};
}
