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
 // Sparse insertion cannot split an existing tie. Rebalance only the affected
 // window, retaining outside ranks so large pages do not need a whole-page write.
 const rank=(index:number)=>ranks.get(ordered[index]!.key)??ordered[index]!.rank;
 const bad=ordered.flatMap((_,index)=>index&&rank(index-1)>=rank(index)?[index]:[]);
 if(bad.length){
  let start=bad[0]!-1,end=bad.at(-1)!;
  for(;;){
   const count=end-start+1,low=start?rank(start-1):(end<ordered.length-1?rank(end+1):0)-1024*(count+1),high=end<ordered.length-1?rank(end+1):low+1024*(count+1);
   for(let index=start;index<=end;index++)ranks.set(ordered[index]!.key,low+(high-low)*(index-start+1)/(count+1));
   if(ordered.every((_,index)=>!index||rank(index)>rank(index-1)))break;
   // Float precision may leave no slots even between distinct neighbours.
   // A full window uses small integer ranks, so expansion always terminates.
   if(start>0)start--;
   if(end<ordered.length-1)end++;
  }
 }
 return ranks;
}
