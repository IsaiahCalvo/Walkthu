import {selectionUnion,type SelectedMarkHost} from '../selection/selected-mark-host';
import type {TextSelection} from './text-markup-store';
/** A picked mark targets saved quads; it never creates a DOM Range. */
export function selectedTextMarkupTarget(hosts:SelectedMarkHost[]):TextSelection|null{
 if(!hosts.length||hosts.some(host=>host.kind!=='native'||!host.data?.native?.length||host.data.native.some(record=>!record.stroke.textMarkup)))return null;
 const anchor=selectionUnion(hosts.flatMap(host=>host.boxes));if(!anchor)return null;
 const seen=new Set<string>();
 const pages=hosts.flatMap(host=>host.data!.native!.flatMap(record=>{
  if(!record.floor_id)return [];
  const markup=record.stroke.textMarkup!,key=JSON.stringify([record.floor_id,record.pageIndex,markup.quads]);if(seen.has(key))return [];seen.add(key);
  return [{floorId:record.floor_id,pageIndex:record.pageIndex??0,pageNumber:(record.pageIndex??0)+1,quads:markup.quads,text:markup.text??''}];
 }));
 return {pages,text:pages.map(page=>page.text).join('\n'),anchor};
}
