import {useEffect,useSyncExternalStore} from "react";
export type SelectedMarkBox={left:number;top:number;width:number;height:number};
export type SelectedMarkHostData={orderBounds?:{min:number;max:number};screenRect?:SelectedMarkBox;native?:import("@/lib/walkthroughs").AnnotationRecord[];imported?:{scope:import("../imported-annotation-history-bridge").ImportedHistoryScope;annotations:import("../pdf-imported-annotations").PdfImportedAnnotation[];width:number;height:number};width:number;height:number};
export type SelectedMarkHost={selectionFrame?:(SelectedMarkBox&{rotation:number});resizeImported?:(event:import("react").PointerEvent<Element>,handle:string)=>void;registered?:boolean;previewTransform?:(transform:import("./stroke-selection-model").StrokeTransform|null)=>void;data?:SelectedMarkHostData;key:string;pageKey:string;walkthroughId:string;kind:"native"|"imported";boxes:SelectedMarkBox[];locked:boolean;pending:boolean;gesture:boolean;clear:()=>void;remove:()=>void;duplicate?:()=>void;paint?:(patch:{fillColor?:string;fillOpacity?:number;color?:string;opacity?:number;widthPx?:number;lineStyle?:"solid"|"dashed"|"dotted"|"cloud"})=>void;more:(point:{x:number;y:number})=>void};
export function selectionUnion(boxes:SelectedMarkBox[]):SelectedMarkBox|null{
 if(!boxes.length)return null;
 const left=Math.min(...boxes.map(b=>b.left)),top=Math.min(...boxes.map(b=>b.top));
 return {left,top,width:Math.max(...boxes.map(b=>b.left+b.width))-left,height:Math.max(...boxes.map(b=>b.top+b.height))-top};
}
export function selectionCapabilities(members:{locked:boolean;pending:boolean}[]){return {mutate:members.length>0&&members.every(m=>!m.locked&&!m.pending)};}
const hosts=new Map<string,SelectedMarkHost>();
const busyViewers=new Set<string>();
export function setSelectedMarkBusy(walkthroughId:string,busy:boolean){if(busy)busyViewers.add(walkthroughId);else busyViewers.delete(walkthroughId);emit();}
export function selectedMarkBusy(walkthroughId:string){return busyViewers.has(walkthroughId);}
const listeners=new Set<()=>void>();
let snapshot:SelectedMarkHost[]=[];
const empty:SelectedMarkHost[]=[];
function emit(){snapshot=[...hosts.values()].map(host=>busyViewers.has(host.walkthroughId)?{...host,pending:true}:host);listeners.forEach(fn=>fn());}
export function useSelectedMarkHost(host:SelectedMarkHost|null){
 useEffect(()=>{if(!host)return;hosts.set(host.key,{...host,registered:true});emit();return()=>{hosts.delete(host.key);emit();};},[host]);
}
export function useSelectedMarkHosts(walkthroughId:string,pageKey?:string){
 return useSyncExternalStore(fn=>{listeners.add(fn);return()=>listeners.delete(fn);},()=>snapshot,()=>empty).filter(h=>h.walkthroughId===walkthroughId&&(!pageKey||h.pageKey===pageKey));
}
export function selectedMarkHosts(walkthroughId:string,pageKey?:string){return snapshot.filter(host=>host.walkthroughId===walkthroughId&&(!pageKey||host.pageKey===pageKey));}
export function clearSelectedMarkHosts(walkthroughId:string){const selected=[...hosts.values()].filter(h=>h.walkthroughId===walkthroughId&&h.boxes.length);selected.forEach(h=>h.clear());return selected.length>0;}
