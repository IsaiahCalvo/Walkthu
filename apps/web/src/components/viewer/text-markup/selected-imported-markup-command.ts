import type {SelectedMarkHost} from '../selection/selected-mark-host';
import type {AnnotationRecord} from '@/lib/walkthroughs';
import {normalizeAnnotationStroke,type AnnotationMutationOperation} from '@/lib/annotation-mutation';
import type {SelectedImportedGroup} from '@/app/actions/selected-annotation-actions';
import {importedPdfAnnotationProposal} from '../pdf-imported-annotation-edits';
import {selectionMatchesRecord,type MarkupCommand} from './text-markup-store';
import {importedMarkupMembers,selectedTextMarkupTarget} from './selected-text-markup-target';
import {buildTextMarkupStroke} from './text-markup-model';
export type SelectedMarkupCommand={type:'markup';command:MarkupCommand;records:AnnotationRecord[];paint:{color:string;opacity:number};overlapMode:'layered'|'uniform'};
export function planSelectedMarkup(hosts:SelectedMarkHost[],input:SelectedMarkupCommand){
 const selection=selectedTextMarkupTarget(hosts);if(!selection)throw new Error('Select a supported PDF text mark.');
 const {command}=input,walkthroughId=hosts[0]!.walkthroughId;
 const nativeBefore=input.records.filter(record=>selectionMatchesRecord(selection,record)&&record.stroke.textMarkup?.kind===command.kind);
 const imported=importedMarkupMembers(hosts).filter(member=>selectionMatchesRecord(selection,member.record)&&member.record.stroke.textMarkup?.kind===command.kind);
 if(nativeBefore.some(record=>record.stroke.locked)||imported.some(member=>member.host.locked||member.host.pending))throw new Error('A locked or pending mark prevents this change.');
 const canonical=(stroke:AnnotationRecord['stroke'])=>{const parsed=normalizeAnnotationStroke(stroke);if(!parsed.ok)throw new Error('Invalid text markup.');return parsed.value;};
 const operations:AnnotationMutationOperation[]=[],nativeCopies:AnnotationRecord[]=[],groups:SelectedImportedGroup[]=[],beforeGroups:SelectedImportedGroup[]=[];
 const update=Boolean(command.paint||command.overlapMode||command.kind==='link'&&!command.remove&&(command.url||command.pageNumber||command.pageTarget));
 const changedStroke=(record:AnnotationRecord)=>{
  const mark=record.stroke.textMarkup!;
  const link=command.kind==='link'&&(command.url||command.pageNumber||command.pageTarget)?{url:command.url,pageNumber:command.pageNumber,pageTarget:command.pageTarget}:{};
  return {...buildTextMarkupStroke({...mark,...link,...(command.overlapMode?{overlapMode:command.overlapMode}:{})},command.paint??{color:record.stroke.color,opacity:record.stroke.opacity*100}),...(record.stroke.stackOrder===undefined?{}:{stackOrder:record.stroke.stackOrder})};
 };
 const create=(floorId:string,pageIndex:number,stroke:AnnotationRecord['stroke'])=>{
  const id=crypto.randomUUID();operations.push({type:'create',annotationId:id,floorId,pageIndex,kind:'pen',stroke:canonical(stroke)});nativeCopies.push({id,walkthrough_id:walkthroughId,floor_id:floorId,pageIndex,kind:'pen',stroke,revision:0,updated_at:new Date().toISOString()} as AnnotationRecord);
 };
 for(const annotation of nativeBefore)operations.push(update?{type:'update',annotationId:annotation.id,expectedRevision:annotation.revision!,stroke:canonical({...annotation.stroke,...changedStroke(annotation)})}:{type:'delete',annotationId:annotation.id,expectedRevision:annotation.revision!});
 for(const member of imported){const data=member.host.data!.imported!,scope=data.scope,before=importedPdfAnnotationProposal(member.annotation,data.width,data.height),group={floorId:scope.floorId,assetId:scope.assetId,sourceAssetId:scope.sourceAssetId,pageIndex:scope.pageIndex};beforeGroups.push({...group,edits:[before]});groups.push({...group,edits:[{...before,hidden:true}]});if(update)create(scope.floorId,scope.pageIndex,changedStroke(member.record));}
 if(!nativeBefore.length&&!imported.length&&!command.remove)for(const page of selection.pages)create(page.floorId,page.pageIndex,buildTextMarkupStroke({kind:command.kind,quads:page.quads,text:command.kind==='redact'?'':page.text,overlapMode:command.overlapMode??input.overlapMode,...(command.url?{url:command.url}:{}),...(command.pageNumber?{pageNumber:command.pageNumber}:{}),...(command.pageTarget?{pageTarget:command.pageTarget}:{})},command.paint??input.paint));
 return {operations,nativeBefore,nativeCopies,groups,beforeGroups};
}
// A transport failure may follow a committed create. Retry its exact transaction,
// rather than giving the same requested mark a second native id.
const retries=new Map<string,{key:string;mutationId:string;plan:ReturnType<typeof planSelectedMarkup>}>();
export function prepareSelectedMarkup(hosts:SelectedMarkHost[],input:SelectedMarkupCommand){
 const id=hosts[0]!.walkthroughId,selection=selectedTextMarkupTarget(hosts);
 const key=JSON.stringify([selection?.pages,input.command,input.paint,input.overlapMode,input.records.filter(record=>selectionMatchesRecord(selection,record)).map(record=>[record.id,record.revision,record.stroke]),importedMarkupMembers(hosts).filter(member=>selectionMatchesRecord(selection,member.record)).map(member=>[member.host.data!.imported!.scope,member.annotation.id,member.annotation.editRevision])]);
 const previous=retries.get(id);if(previous?.key===key)return previous;
 const prepared={key,mutationId:crypto.randomUUID(),plan:planSelectedMarkup(hosts,input)};retries.set(id,prepared);return prepared;
}
export function finishSelectedMarkup(walkthroughId:string,mutationId:string){if(retries.get(walkthroughId)?.mutationId===mutationId)retries.delete(walkthroughId);}
