import {selectionUnion,type SelectedMarkHost} from '../selection/selected-mark-host';
import {selectedMarkStyle} from '../selection/selected-mark-style';
import {pageMarkRecords} from '../selection/page-mark-stack';
import {importedMarkupTarget} from '../imported-text-markup';
import type {AnnotationRecord} from '@/lib/walkthroughs';
import type {TextSelection} from './text-markup-store';
/** A picked mark targets saved quads; it never creates a DOM Range. */
export function selectedTextMarkupTarget(hosts:SelectedMarkHost[]):TextSelection|null{
 if(!hosts.length)return null;
 const anchor=selectionUnion(hosts.flatMap(host=>host.boxes));if(!anchor)return null;
 const pages:TextSelection['pages']=[],seen=new Set<string>();
 for(const host of hosts){
  const data=host.data;if(!data)return null;
  const native=data.native??[],imported=data.imported;
  if(!native.length&&!imported?.annotations.length)return null;
  for(const record of native){const markup=record.stroke.textMarkup;if(!markup||!record.floor_id)return null;pages.push({floorId:record.floor_id,pageIndex:record.pageIndex??0,pageNumber:(record.pageIndex??0)+1,quads:markup.quads,text:markup.text??''});}
  for(const annotation of imported?.annotations??[]){const markup=importedMarkupTarget(annotation,imported!.width,imported!.height);if(!markup)return null;const scope=imported!.scope;pages.push({floorId:scope.floorId,assetId:scope.assetId,pageIndex:scope.pageIndex,pageNumber:scope.pageIndex+1,quads:markup.quads,text:markup.text??''});}
 }
 const unique=pages.filter(page=>{const key=JSON.stringify([page.floorId,page.pageIndex,page.quads]);if(seen.has(key))return false;seen.add(key);return true;});
 return {pages:unique,text:unique.map(page=>page.text).join('\n'),anchor};
}
/** Include same-range imported siblings after fresh selection/reload, without adding them to native persistence state. */
export function importedMarkupMembers(hosts:SelectedMarkHost[]){
 const members: Array<{host:SelectedMarkHost;annotation:import('../pdf-imported-annotations').PdfImportedAnnotation;record:AnnotationRecord}>=[],seen=new Set<string>();
 for(const host of hosts){
  const rows=pageMarkRecords(host.walkthroughId,host.pageKey).filter(row=>row.imported&&row.scope).map(row=>({annotation:row.imported!,scope:row.scope!,width:row.width,height:row.height}));
  if(host.data?.imported){const imported=host.data.imported;rows.unshift(...imported.annotations.map(annotation=>({annotation,...imported})));}
  for(const row of rows){const {annotation,scope,width,height}=row,key=JSON.stringify([scope.floorId,scope.assetId,scope.pageIndex,annotation.id]);if(seen.has(key))continue;seen.add(key);const markup=importedMarkupTarget(annotation,width,height);if(!markup)continue;
   if(markup.kind==='link'&&markup.pageNumber&&!markup.url){const origin=annotation.copyOrigin;markup.pageTarget={floorId:origin?.floorId??scope.floorId,assetId:origin?.assetId??scope.assetId,pageIndex:markup.pageNumber-1};delete markup.pageNumber;}
   const memberHost:SelectedMarkHost={...host,registered:false,kind:'imported',locked:Boolean(annotation.style?.locked),data:{width,height,imported:{scope,width,height,annotations:[annotation]}}};
   members.push({host:memberHost,annotation,record:{id:`imported:${key}`,walkthrough_id:scope.walkthroughId,floor_id:scope.floorId,pageIndex:scope.pageIndex,kind:'pen',stroke:{textMarkup:{...markup,text:markup.text??''},color:selectedMarkStyle([memberHost])?.color??'#f5c229',opacity:annotation.style?.opacity??annotation.sourceOpacity??1,widthPx:1.2,stackOrder:annotation.style?.order??pageMarkRecords(host.walkthroughId,host.pageKey).find(row=>row.imported?.id===annotation.id)?.rank,points:markup.quads[0]},revision:annotation.editRevision??0,updated_at:''} as AnnotationRecord});
  }
 }
 return members;
}
