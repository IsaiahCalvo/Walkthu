"use client";
import {AnnotationToolDock} from './annotation-tool-dock';
export type MeasureToolId='measure-length'|'measure-area';
export function isMeasureTool(tool:string):tool is MeasureToolId{return tool==='measure-length'||tool==='measure-area';}
export function MeasureToolDock({activeTool}:{activeTool:MeasureToolId}){return <AnnotationToolDock activeTool={activeTool==='measure-length'?'shape-line':'shape-polygon'} placement="command-bar"/>;}
