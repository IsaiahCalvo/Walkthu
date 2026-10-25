import {useEffect} from "react";
import type {AnnotationRecord} from "@/lib/walkthroughs";
import type {PdfImportedAnnotation} from "../pdf-imported-annotations";
import type {ImportedHistoryScope} from "../imported-annotation-history-bridge";
import {reorderSelectionInStack} from "../survey/utils/selectionStack";
export type PageMark={key:string;id:string;kind:"native"|"imported";rank:number;native?:AnnotationRecord;imported?:PdfImportedAnnotation;scope?:ImportedHistoryScope;width:number;height:number};
export type PageMarkDestination={scope:ImportedHistoryScope;width:number;height:number};
const destinations=new Map<string,PageMarkDestination>();
export function usePageMarkDestination(walkthroughId:string,pageKey:string,destination:PageMarkDestination|null){useEffect(()=>{if(!destination)return;const key=`${walkthroughId}:${pageKey}`;destinations.set(key,destination);return()=>{destinations.delete(key);};},[walkthroughId,pageKey,destination]);}
export function pageMarkDestination(walkthroughId:string,pageKey:string){return destinations.get(`${walkthroughId}:${pageKey}`)??null;}
const pages=new Map<string,Map<string,PageMark[]>>();
export function usePageMarkRecords(walkthroughId:string,pageKey:string,kind:string,marks:PageMark[]){
 useEffect(()=>{const key=`${walkthroughId}:${pageKey}`,page=pages.get(key)??new Map();page.set(kind,marks);pages.set(key,page);return()=>{page.delete(kind);if(!page.size)pages.delete(key);};},[walkthroughId,pageKey,kind,marks]);
}
export function pageMarkRecords(walkthroughId:string,pageKey:string){return [...(pages.get(`${walkthroughId}:${pageKey}`)?.values()??[])].flat().sort((a,b)=>a.rank-b.rank||a.key.localeCompare(b.key));}
export function nativePaintRank(annotation:AnnotationRecord,index:number){return annotation.stroke.stackOrder??1_000_000+(annotation.stroke.order??index*1024);}
export function importedPaintRank(annotation:PdfImportedAnnotation,index:number){return annotation.style?.order??index*1024;}
export function planPageMarkReorder<T extends {key:string}>(rows:T[],selected:ReadonlySet<string>,direction:"front"|"back"|"forward"|"backward"){return reorderSelectionInStack(rows,rows.flatMap((row,index)=>selected.has(row.key)?[index]:[]),direction).objects;}
export function plannedSelectedRanks(rows:PageMark[],selected:ReadonlySet<string>,direction:"front"|"back"|"forward"|"backward"){
 const ordered=planPageMarkReorder(rows,selected,direction),ranks=new Map<string,number>();
 for(let i=0;i<ordered.length;){if(!selected.has(ordered[i]!.key)){i++;continue;}const start=i;while(i<ordered.length&&selected.has(ordered[i]!.key))i++;const count=i-start,previous=ordered[start-1]?.rank,next=ordered[i]?.rank,low=previous??(next??0)-1024*(count+1),high=next??low+1024*(count+1),step=(high-low)/(count+1);for(let j=0;j<count;j++)ranks.set(ordered[start+j]!.key,low+step*(j+1));}
 return ranks;
}
