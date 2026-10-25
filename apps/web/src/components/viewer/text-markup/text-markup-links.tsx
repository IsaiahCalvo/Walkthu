'use client';
import {useState} from 'react';
import {useViewerActiveState} from '../viewer-active-state';
import {savedLinkTarget,useTextMarkupNavigation,documentLinkPages} from './text-markup-navigation';
import {useTextMarkupState} from './text-markup-store';
import {safeTextMarkupUrl} from '@/lib/annotation-text-markup';
export function TextMarkupLinks({floorId,pageIndex,activeTool}:{floorId:string;pageIndex:number;activeTool:string}){
 const [error,setError]=useState('');
 const navigation=useTextMarkupNavigation();
 const active=useViewerActiveState(),state=useTextMarkupState(active.walkthroughId??'');
 if(!active.isActive||activeTool!=='pan')return null;
 return <div className="pointer-events-none absolute inset-0 z-[36]">{state.records.filter(r=>r.floor_id===floorId&&r.pageIndex===pageIndex&&r.stroke.textMarkup?.kind==='link').flatMap(record=>{
  const mark=record.stroke.textMarkup!,target=savedLinkTarget(navigation.entries,{floorId},mark),pageNumber=target?documentLinkPages(navigation.entries,{floorId,assetId:target.assetId}).indexOf(target)+1:undefined,url=mark.url&&safeTextMarkupUrl(mark.url);
  return mark.quads.map((q,index)=>{const style={left:`${q[0].xPct*100}%`,top:`${q[0].yPct*100}%`,width:`${(q[1].xPct-q[0].xPct)*100}%`,height:`${(q[2].yPct-q[0].yPct)*100}%`,position:'absolute' as const,pointerEvents:'auto' as const};
   return url?<a key={`${record.id}:${index}`} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${url}`} style={style} onPointerDown={event=>event.stopPropagation()}/>:<button key={`${record.id}:${index}`} type="button" aria-label={pageNumber?`Go to page ${pageNumber}`:'Page link unavailable'} style={style} onPointerDown={event=>event.stopPropagation()} onClick={()=>{if(!target?.assetId){setError('That page has been removed from this PDF.');return;}void navigation.open({floorId:target.floorId,assetId:target.assetId,pageIndex:target.pageIndex}).then(ok=>{if(!ok)setError('That page is unavailable.');});}}/>;
  });
 })}{error&&<p role="alert" className="pointer-events-auto absolute left-2 top-2 rounded bg-white p-2 text-sm text-red-700" onClick={()=>setError('')}>{error}</p>}</div>;
}
