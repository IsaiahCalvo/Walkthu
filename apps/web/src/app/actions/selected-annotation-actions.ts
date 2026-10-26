"use server";
import {commitDrawingHistory} from "@/lib/drawing-history-mutation";
import type {HistoryDirection} from "@/lib/drawing-history";
import {sameImportedCopyOrigin} from "@/lib/imported-annotation-copy-origin";
import {requireUser} from "@/lib/auth";
import {createClient} from "@/utils/supabase/server";
import {authorizeWalkthroughAction} from "@/lib/walkthrough-action-access";
import {normalizeAnnotationMutation,parseAnnotationMutationResult,type AnnotationMutationOperation,type AnnotationMutationRow} from "@/lib/annotation-mutation";
import {encodedImportedPdfAnnotationEditBytes,isImportedPdfAnnotationEditUuid,validateImportedPdfAnnotationEditProposal,parsePersistedImportedPdfAnnotationEdit,type ImportedPdfAnnotationEditProposal,type PersistedImportedPdfAnnotationEdit} from "@/lib/imported-pdf-annotation-edit-contract";
// Both inputs have already passed the bounded style contract. JSONB may reorder
// object keys and always returns fresh nested text objects.
function sameStyleValue(left:unknown,right:unknown):boolean {
 if(left===right)return true;
 if(!left||!right||typeof left!=="object"||typeof right!=="object"||Array.isArray(left)||Array.isArray(right))return false;
 const a=Object.entries(left).filter(([,value])=>value!==undefined),b=Object.entries(right).filter(([,value])=>value!==undefined);
 return a.length===b.length&&a.every(([key,value])=>Object.hasOwn(right,key)&&sameStyleValue(value,(right as Record<string,unknown>)[key]));
}
export type SelectedImportedGroup={floorId:string;assetId:string;sourceAssetId:string;pageIndex:number;edits:ImportedPdfAnnotationEditProposal[]};
export type SelectedAnnotationInput={walkthroughId:string;mutationId:string;operations:AnnotationMutationOperation[];groups:SelectedImportedGroup[]};
export type SelectedAnnotationResult={ok:true;annotations:AnnotationMutationRow[];groups:(Omit<SelectedImportedGroup,"edits">&{edits:PersistedImportedPdfAnnotationEdit[]})[]}|{ok:false;reason:string};
export async function commitSelectedAnnotationEditsAction(input:SelectedAnnotationInput,direction:HistoryDirection="commit"):Promise<SelectedAnnotationResult>{
 if(!input||!isImportedPdfAnnotationEditUuid(input.walkthroughId)||!isImportedPdfAnnotationEditUuid(input.mutationId)||!Array.isArray(input.operations)||!Array.isArray(input.groups)||input.groups.length>8||input.operations.length>50||input.operations.length+input.groups.length===0||encodedImportedPdfAnnotationEditBytes(input)>655360)return {ok:false,reason:"Invalid selection batch."};
 const native=input.operations.length?normalizeAnnotationMutation({walkthroughId:input.walkthroughId,mutationId:input.mutationId,operations:input.operations}):null;
 if(native&&!native.ok)return native;
 let count=0;
 for(const group of input.groups){
  if(!group||!isImportedPdfAnnotationEditUuid(group.floorId)||!isImportedPdfAnnotationEditUuid(group.assetId)||!isImportedPdfAnnotationEditUuid(group.sourceAssetId)||!Number.isInteger(group.pageIndex)||group.pageIndex<0||group.pageIndex>2147483647||(group.pageIndex>9999&&group.pageIndex<1000001)||!Array.isArray(group.edits)||group.edits.length<1)return {ok:false,reason:"Invalid selection scope."};
  count+=group.edits.length;
  if(count>64||new Set(group.edits.map(e=>e.sourceId)).size!==group.edits.length||group.edits.some(edit=>validateImportedPdfAnnotationEditProposal(edit)))return {ok:false,reason:"Invalid imported selection batch."};
 }
 const user=await requireUser(),supabase=await createClient();
 if(!await authorizeWalkthroughAction({supabase,userId:user.id,walkthroughId:input.walkthroughId,permission:"write"}))return {ok:false,reason:"Walkthrough unavailable."};
 try{
  const {data,error}=await commitDrawingHistory(supabase,"selected",{p_walkthrough_id:input.walkthroughId,p_mutation_id:input.mutationId,p_native_operations:native?.ok?native.value.operations:[],p_imported_groups:input.groups.map(group=>({...group,edits:group.edits.map(edit=>({sourceId:edit.sourceId,expectedRevision:edit.expectedRevision,leftPct:edit.box.leftPct,topPct:edit.box.topPct,widthPct:edit.box.widthPct,heightPct:edit.box.heightPct,rotationDeg:edit.rotationDeg,hidden:edit.hidden,style:Object.fromEntries(Object.entries(edit.style??{}).filter(([,value])=>value!==undefined)),copySourceId:edit.copySourceId??null,copyOrigin:edit.copyOrigin??null}))}))},direction);
  if(error||!data||typeof data!=="object"||!Array.isArray(data.imported)||data.imported.length!==input.groups.length)return {ok:false,reason:"Could not save selection. Refresh and try again."};
  const parsedNative=native?.ok?parseAnnotationMutationResult(native.value,data.native):{ok:true as const,annotations:[]};
  if(!parsedNative.ok)return parsedNative;
  const groups:Extract<SelectedAnnotationResult,{ok:true}>["groups"]=[];
  for(let i=0;i<input.groups.length;i++){
   const requested=input.groups[i]!,returned=data.imported[i];
   if(!returned?.scope||returned.scope.floorId!==requested.floorId||returned.scope.assetId!==requested.assetId||returned.scope.sourceAssetId!==requested.sourceAssetId||returned.scope.pageIndex!==requested.pageIndex||!Array.isArray(returned.rows)||returned.rows.length!==requested.edits.length)return {ok:false,reason:"Could not confirm imported selection."};
   const edits:PersistedImportedPdfAnnotationEdit[]=[];
   for(const row of returned.rows){
    const edit=parsePersistedImportedPdfAnnotationEdit({sourceId:row.source_id,box:{leftPct:row.left_pct,topPct:row.top_pct,widthPct:row.width_pct,heightPct:row.height_pct},rotationDeg:row.rotation_deg,hidden:row.hidden,style:row.style,...(row.copy_source_id?{copySourceId:row.copy_source_id}:{}),...(row.copy_origin?{copyOrigin:row.copy_origin}:{}),revision:row.revision,updatedAt:row.updated_at});
    const before=requested.edits.find(candidate=>candidate.sourceId===row.source_id);
    if(!edit||!before||!["committed","idempotent"].includes(row.status)||row.walkthrough_id!==input.walkthroughId||row.floor_id!==requested.floorId||row.asset_id!==requested.assetId||row.source_asset_id!==requested.sourceAssetId||row.page_index!==requested.pageIndex||edit.revision!==before.expectedRevision+1||edit.hidden!==before.hidden||edit.rotationDeg!==before.rotationDeg||JSON.stringify(edit.box)!==JSON.stringify(before.box)||!sameStyleValue(edit.style??{},before.style??{})||edit.copySourceId!==before.copySourceId||!sameImportedCopyOrigin(edit.copyOrigin,before.copyOrigin)||edits.some(e=>e.sourceId===edit.sourceId))return {ok:false,reason:"Could not confirm imported selection."};
    edits.push(edit);
   }
   groups.push({floorId:requested.floorId,assetId:requested.assetId,sourceAssetId:requested.sourceAssetId,pageIndex:requested.pageIndex,edits});
  }
  return {ok:true,annotations:parsedNative.annotations,groups};
 }catch{return {ok:false,reason:"Could not save selection. Try again."};}
}
