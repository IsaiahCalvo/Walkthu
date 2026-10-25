import {useSyncExternalStore} from 'react';
import type {TextMarkupQuad,TextMarkupKind,TextMarkupPageTarget} from '@/lib/annotation-text-markup';
import type {AnnotationRecord} from '@/lib/walkthroughs';
import {TEXT_MARKUP_PAINT} from './text-markup-model';
export type TextSelectionPage={floorId:string;assetId?:string;pageIndex:number;pageNumber:number;quads:TextMarkupQuad[];text:string};
export type TextSelection={pages:TextSelectionPage[];text:string;anchor:{left:number;top:number;width:number;height:number}};
export type MarkupCommand={kind:TextMarkupKind;url?:string;pageNumber?:number;pageTarget?:TextMarkupPageTarget;paint?:{color:string;opacity:number};remove?:boolean;overlapMode?:"layered"|"uniform"};
export type TextMarkupState={selection:TextSelection|null;records:AnnotationRecord[];busy:boolean;error:string|null;overlapMode:"layered"|"uniform";paint:typeof TEXT_MARKUP_PAINT};
const initial:TextMarkupState={selection:null,records:[],busy:false,error:null,overlapMode:"layered",paint:TEXT_MARKUP_PAINT};
const states=new Map<string,TextMarkupState>(),listeners=new Set<()=>void>();
const commands=new Map<string,(command:MarkupCommand)=>Promise<void>>();
export const textMarkupStore={
 get(id:string){return states.get(id)??initial;},
 set(id:string,patch:Partial<TextMarkupState>){states.set(id,{...this.get(id),...patch});listeners.forEach(fn=>fn());},
 subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn);};},
 bind(id:string,handler:(command:MarkupCommand)=>Promise<void>){commands.set(id,handler);return ()=>{if(commands.get(id)===handler)commands.delete(id);};},
 async run(id:string,command:MarkupCommand){await commands.get(id)?.(command);},
};
export function useTextMarkupState(id:string){return useSyncExternalStore(textMarkupStore.subscribe,()=>textMarkupStore.get(id),()=>initial);}
export function selectionMatchesRecord(selection:TextSelection|null,record:AnnotationRecord){return Boolean(selection?.pages.some(page=>page.floorId===record.floor_id&&page.pageIndex===record.pageIndex&&page.quads.length===record.stroke.textMarkup?.quads.length&&page.quads.every((q,i)=>q.every((p,j)=>Math.abs(p.xPct-record.stroke.textMarkup!.quads[i][j].xPct)<.0001&&Math.abs(p.yPct-record.stroke.textMarkup!.quads[i][j].yPct)<.0001))));}
