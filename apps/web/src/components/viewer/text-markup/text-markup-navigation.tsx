"use client";
import {createContext,useContext,type ReactNode} from 'react';
import type {SheetEntry} from '../floor-rail-model';
import type {AnnotationTextMarkup,TextMarkupPageTarget} from '@/lib/annotation-text-markup';
import {useViewerActiveState} from '../viewer-active-state';
type Navigation={entries:SheetEntry[];jump:(floorId:string,pageIndex:number)=>Promise<boolean|void>};
const Context=createContext<Navigation>({entries:[],jump:async()=>false});
export function TextMarkupNavigationProvider({entries,jump,children}:Navigation&{children:ReactNode}){return <Context value={{entries,jump}}>{children}</Context>;}
export function documentLinkPages(entries:SheetEntry[],source:{floorId:string;assetId?:string}){return entries.filter(entry=>entry.floorId===source.floorId&&(!source.assetId||entry.assetId===source.assetId)&&entry.assetFormat==='pdf');}
export function savedLinkTarget(entries:SheetEntry[],source:{floorId:string;assetId?:string},mark:Pick<AnnotationTextMarkup,'pageNumber'|'pageTarget'>){return documentLinkPages(entries,source).find(entry=>mark.pageTarget?entry.floorId===mark.pageTarget.floorId&&entry.assetId===mark.pageTarget.assetId&&entry.pageIndex===mark.pageTarget.pageIndex:entry.pageIndex===(mark.pageNumber??0)-1);}
export function useTextMarkupNavigation(){
 const navigation=useContext(Context),active=useViewerActiveState();
 return {...navigation,open:async(target:TextMarkupPageTarget)=>{
  if(!active.isActive||!navigation.entries.some(entry=>entry.floorId===target.floorId&&entry.assetId===target.assetId&&entry.pageIndex===target.pageIndex))return false;
  return (await navigation.jump(target.floorId,target.pageIndex))===true;
 }};
}
