'use client';
import {runSelectedMarkCommand} from '../selection/selected-mark-commands';
import {selectedMarkHosts,selectedMarkBusy} from '../selection/selected-mark-host';
import {selectedTextMarkupTarget,importedMarkupMembers} from './selected-text-markup-target';
import {useEffect,useRef} from 'react';
import type {AnnotationRecord} from '@/lib/walkthroughs';
import type {AnnotationStroke} from '@/app/actions/annotation-actions';
import {useViewerActiveState} from '../viewer-active-state';
import type {SavedStrokeMutation} from '../stroke-layer/use-stroke-annotation-actions';
import {buildTextMarkupStroke} from './text-markup-model';
import {selectionMatchesRecord,textMarkupStore,type MarkupCommand} from './text-markup-store';
export function useTextMarkupCommands({walkthroughId,activeTool,annotationsByPage,createCopies,mutate,canMutate}:{
 walkthroughId:string;activeTool:string;canMutate:boolean;annotationsByPage:Record<string,AnnotationRecord[]>;
 createCopies:(copies:Array<{floorId:string;pageIndex:number;kind:'pen'|'highlighter';stroke:AnnotationStroke}>)=>Promise<AnnotationRecord[]|null>;
 mutate:(changes:SavedStrokeMutation[],mutationId:string)=>Promise<void>;
}){
 const active=useViewerActiveState(),owned=active.isActive&&active.walkthroughId===walkthroughId;
 const current=useRef({owned:owned&&canMutate,activeTool,annotationsByPage,createCopies,mutate});
 useEffect(()=>{current.current={owned:owned&&canMutate,activeTool,annotationsByPage,createCopies,mutate};});
 useEffect(()=>{textMarkupStore.set(walkthroughId,{records:Object.values(annotationsByPage).flat().filter(a=>a.stroke.textMarkup)});},[walkthroughId,annotationsByPage]);
 useEffect(()=>textMarkupStore.bind(walkthroughId,async(command:MarkupCommand)=>{
  const now=current.current,state=textMarkupStore.get(walkthroughId),hosts=selectedMarkHosts(walkthroughId),target=['select','pan'].includes(now.activeTool)?selectedTextMarkupTarget(hosts):null,selection=target??state.selection;
  if(!now.owned||(!target&&!['text-select','pan'].includes(now.activeTool))||!selection||state.busy||selectedMarkBusy(walkthroughId)||target&&hosts.some(host=>host.pending||host.locked))return;
  textMarkupStore.set(walkthroughId,{busy:true,error:null});
  try{
   if(target&&importedMarkupMembers(hosts).some(member=>selectionMatchesRecord(target,member.record))){const result=await runSelectedMarkCommand(hosts,{type:'markup',command,records:Object.values(now.annotationsByPage).flat(),paint:state.paint[command.kind],overlapMode:state.overlapMode});if(!result.ok)throw new Error(result.reason);return;}
   const matching=Object.values(now.annotationsByPage).flat().filter(a=>selectionMatchesRecord(selection,a)&&a.stroke.textMarkup?.kind===command.kind);
   if(matching.some(annotation=>annotation.stroke.locked))return;
   if(matching.length){
    await now.mutate(matching.map(annotation=>({annotation,stroke:command.overlapMode?{...annotation.stroke,textMarkup:{...annotation.stroke.textMarkup!,overlapMode:command.overlapMode}}:command.paint?{...annotation.stroke,color:command.paint.color,opacity:command.paint.opacity/100}:command.kind==='link'&&!command.remove&&(command.url||command.pageNumber||command.pageTarget)?buildTextMarkupStroke({...annotation.stroke.textMarkup!,url:command.url,pageNumber:command.pageNumber,pageTarget:command.pageTarget}):null})),crypto.randomUUID());
   }else if(!command.remove){
    const copies=selection.pages.map(page=>({floorId:page.floorId,pageIndex:page.pageIndex,kind:'pen' as const,stroke:buildTextMarkupStroke({kind:command.kind,overlapMode:command.overlapMode??state.overlapMode,quads:page.quads,text:command.kind==='redact'?'':page.text,...(command.url?{url:command.url}:{}),...(command.pageNumber?{pageNumber:command.pageNumber}:{}),...(command.pageTarget?{pageTarget:command.pageTarget}:{})},command.paint??state.paint[command.kind])}));
    const created=await now.createCopies(copies);if(!created)throw new Error('Could not save text markup. Try again.');
   }
  }catch(error){textMarkupStore.set(walkthroughId,{error:error instanceof Error?error.message:'Could not save text markup.'});}
  finally{textMarkupStore.set(walkthroughId,{busy:false});}
 }),[walkthroughId]);
}
