"use client";
import {useEffect} from 'react';
import type {SnapBox} from '../survey/view-options/utils/snapGuides';
export type PageSnapTarget={id:string;box:SnapBox};
const pages=new Map<string,Map<string,PageSnapTarget[]>>();
export function usePageSnapTargets(page:string,kind:'native'|'imported',targets:PageSnapTarget[]) {
 useEffect(()=>{
  const sources=pages.get(page)??new Map();sources.set(kind,targets);pages.set(page,sources);
  return()=>{sources.delete(kind);if(!sources.size)pages.delete(page);};
 },[page,kind,targets]);
}
export function otherPageSnapTargets(page:string,kind:'native'|'imported') {
 return [...(pages.get(page)?.entries()??[])].flatMap(([source,targets])=>source===kind?[]:targets.map(target=>target.box));
}
