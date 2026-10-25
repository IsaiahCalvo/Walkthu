import type {AnnotationStroke} from "@/app/actions/annotation-actions";
import type {ImportedAnnotationCopyOrigin} from "@/lib/imported-annotation-copy-origin";
import type {PdfImportedAnnotation} from "../pdf-imported-annotations";
import type {ImportedHistoryScope} from "../imported-annotation-history-bridge";
import {planFamilyMarkPaste,DUPLICATE_OFFSET_PAGE_UNITS} from "../survey/utils/markClipboard";
import {selectionBBox} from "./stroke-selection-model";
import {importedAnnotationSnapBox} from "../pdf-imported-annotation-snapping";
import {pageMarkDestination,pageMarkRecords} from "./page-mark-stack";
import {selectionUnion,type SelectedMarkHost} from "./selected-mark-host";
import {runSelectedMarkCommand} from "./selected-mark-commands";
let clipboard:SelectedMarkHost[]=[],copiedOrder:string[]=[],last:{pageKey:string;x:number;y:number;count:number}|null=null;
export function copyOriginFor(annotation:PdfImportedAnnotation,scope:ImportedHistoryScope):ImportedAnnotationCopyOrigin{
 if(annotation.copyOrigin)return structuredClone(annotation.copyOrigin);
 const {id,subtype,label,contents,left,top,width,height,rotation,originalRect,sourceBox,metadata,inkPaths,geometryPaths}=annotation;
 return {walkthroughId:scope.walkthroughId,floorId:scope.floorId,assetId:scope.assetId,sourceAssetId:scope.sourceAssetId,sourcePageIndex:annotation.sourcePageIndex??scope.pageIndex,annotation:{id:annotation.copySourceId??id,subtype,label,contents,left,top,width,height,rotation,originalRect:structuredClone(originalRect),...(sourceBox?{sourceBox:structuredClone(sourceBox)}:{}),metadata:structuredClone(metadata),...(inkPaths?{inkPaths:structuredClone(inkPaths)}:{}),...(geometryPaths?{geometryPaths:structuredClone(geometryPaths)}:{})}};
}
export function copySelectedMarks(hosts:SelectedMarkHost[]){clipboard=hosts.map(host=>{const data=host.data;if(!data)return {...host,registered:false};const imported=data.imported,scope=imported?.scope;return {...host,registered:false,data:{width:data.width,height:data.height,...(data.native?{native:structuredClone(data.native)}:{}),...(imported&&scope?{imported:{width:imported.width,height:imported.height,scope:{walkthroughId:scope.walkthroughId,floorId:scope.floorId,assetId:scope.assetId,sourceAssetId:scope.sourceAssetId,pageIndex:scope.pageIndex},annotations:imported.annotations.map(annotation=>({...structuredClone(annotation),copyOrigin:copyOriginFor(annotation,scope)}))}}:{})}};});const ids=new Set(hosts.flatMap(host=>[...(host.data?.native??[]).map(a=>`native:${a.id}`),...(host.data?.imported?.annotations??[]).map(a=>`imported:${a.id}`)]));copiedOrder=pageMarkRecords(hosts[0]?.walkthroughId??"",hosts[0]?.pageKey??"").filter(row=>ids.has(row.key)).map(row=>row.key);if(!copiedOrder.length)copiedOrder=[...ids];last=null;}
export function hasSelectedMarkClipboard(walkthroughId?:string){return clipboard.length>0&&(!walkthroughId||clipboard[0]?.walkthroughId===walkthroughId);}
export function translatePastedStroke(stroke:AnnotationStroke,sourceWidth:number,sourceHeight:number,width:number,height:number,dx:number,dy:number):AnnotationStroke{
 const point=(p:{xPct:number;yPct:number})=>({xPct:(p.xPct*sourceWidth+dx)/width,yPct:(p.yPct*sourceHeight+dy)/height});
 const geometry=stroke.geometry?.type==="centerline"?{type:"centerline" as const,segments:stroke.geometry.segments.map(segment=>segment.map(point))}:stroke.geometry?.type==="outline"?{type:"outline" as const,polygons:stroke.geometry.polygons.map(polygon=>polygon.map(ring=>ring.map(point)))}:undefined;
 return {...stroke,points:stroke.points.map(point),...(geometry?{geometry}:{}),...(stroke.textMarkup?{textMarkup:{...stroke.textMarkup,quads:stroke.textMarkup.quads.map(quad=>quad.map(point) as typeof quad)}}:{}),locked:false};
}
export async function pasteSelectedMarks(target:SelectedMarkHost[]|{walkthroughId:string;pageKey:string;x?:number;y?:number;inPlace?:boolean}){
 const descriptor=Array.isArray(target)?{walkthroughId:target[0]?.walkthroughId??"",pageKey:target[0]?.pageKey??""}:target;
 if(!hasSelectedMarkClipboard(descriptor.walkthroughId)||Array.isArray(target)&&target.some(host=>host.pending))return {ok:false,reason:"Clipboard unavailable."};
 const destination=pageMarkDestination(descriptor.walkthroughId,descriptor.pageKey);if(!destination)return {ok:false,reason:"This page is not ready for pasted marks."};
 const rows=pageMarkRecords(descriptor.walkthroughId,descriptor.pageKey),top=Math.max(0,...rows.map(row=>row.rank));
 const boxes=clipboard.flatMap(host=>[...(host.data?.native??[]).flatMap(a=>{const box=selectionBBox(a.stroke,host.data!.width,host.data!.height);return box?[box]:[];}),...(host.data?.imported?.annotations??[]).map(importedAnnotationSnapBox)]),extent=selectionUnion(boxes);if(!extent)return {ok:false,reason:"Clipboard has no visible marks."};
 const root=typeof document==="undefined"?null:document.querySelector<HTMLElement>(`[data-testid="walkthrough-viewer"][data-walkthrough-id="${CSS.escape(descriptor.walkthroughId)}"][data-viewer-active="true"]`),page=root?.querySelector<HTMLElement>(`[data-page-key="${CSS.escape(descriptor.pageKey)}"]`),rect=page?.getBoundingClientRect();
 if(typeof document!=="undefined"&&document.querySelector('[data-testid="walkthrough-viewer"]')&&!root)return {ok:false,reason:"Viewer is no longer active."};
 const x=descriptor.x!==undefined&&rect?.width?(descriptor.x-rect.left)*destination.width/rect.width:extent.left,y=descriptor.y!==undefined&&rect?.height?(descriptor.y-rect.top)*destination.height/rect.height:extent.top;
 const repeat=!descriptor.inPlace&&last?.pageKey===descriptor.pageKey&&last.x===x&&last.y===y?last.count+1:0,offset=repeat*DUPLICATE_OFFSET_PAGE_UNITS;
 const dx=descriptor.inPlace?0:Math.max(-extent.left,Math.min(destination.width-extent.left-extent.width,x-extent.left+offset)),dy=descriptor.inPlace?0:Math.max(-extent.top,Math.min(destination.height-extent.top-extent.height,y-extent.top+offset));
 const order=new Map(copiedOrder.map((key,index)=>[key,top+(index+1)*1024]));
 const prepared=clipboard.map(host=>{
  const data=host.data!,native=planFamilyMarkPaste({items:(data.native??[]).map(object=>({kind:"mark" as const,object}))},{dx,dy,translate:(annotation,dx,dy)=>({...annotation,stroke:{...translatePastedStroke(annotation.stroke,data.width,data.height,destination.width,destination.height,dx,dy),stackOrder:order.get(`native:${annotation.id}`)}}),makeOwn:annotation=>{annotation.stroke.locked=false;},scope:destination.scope,applyScope:annotation=>{annotation.floor_id=destination.scope.floorId;annotation.pageIndex=destination.scope.pageIndex;}});
  const imported=data.imported?planFamilyMarkPaste({items:data.imported.annotations.map(object=>({kind:"mark" as const,object}))},{dx,dy,translate:(annotation,dx,dy)=>({...annotation,left:annotation.left+dx,top:annotation.top+dy,copyOrigin:copyOriginFor(annotation,data.imported!.scope),style:{...annotation.style,order:order.get(`imported:${annotation.id}`)}}),makeOwn:annotation=>{annotation.style={...annotation.style,locked:false};},scope:destination.scope,applyScope:()=>{}}):[];
  return {...host,pageKey:descriptor.pageKey,registered:false,locked:false,pending:false,data:{width:destination.width,height:destination.height,native,...(imported.length?{imported:{scope:destination.scope,width:destination.width,height:destination.height,annotations:imported}}:{})}};
 });
 const result=await runSelectedMarkCommand(prepared,{type:"duplicate",offset:{dx:0,dy:0}});if(result.ok)last={pageKey:descriptor.pageKey,x,y,count:repeat};return result;
}
