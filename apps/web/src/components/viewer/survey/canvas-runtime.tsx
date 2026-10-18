"use client";
import {createContext,useContext,type ReactNode} from "react";

export type CanvasScaleSource={getScale:()=>number;subscribe:(listener:()=>void)=>()=>void};
const Context=createContext<CanvasScaleSource|null>(null);
// One live scale source drives annotation chrome without measuring every SVG
// or subscribing the saved drawing tree to React updates on every zoom frame.
export function SurveyCanvasRuntime({scaleSource,children}:{scaleSource:CanvasScaleSource;children:ReactNode}){
  return <Context value={scaleSource}>{children}</Context>;
}
export function useCanvasScaleSource(){return useContext(Context);}
