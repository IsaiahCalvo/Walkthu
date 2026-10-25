import type {ToolId} from '../../viewer-toolbar';
export type ToolShortcut = {tool:ToolId;label:string;badge:string;key:string;shift?:boolean;alt?:boolean;mutates:boolean;selectionMode?:'rectangle'|'lasso';eraserMode?:'partial';altLabels?:string[]};
export const TOOL_SHORTCUTS: ToolShortcut[];
export function toolShortcutBadge(toolId:string,variant?:string|null):string;
export function toolTooltip(label:string,toolId:string,variant?:string|null):string;
export function tooltipForLabel(label:string):string;
