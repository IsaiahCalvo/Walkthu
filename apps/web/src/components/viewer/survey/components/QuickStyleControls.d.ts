import type {ComponentType} from "react";
export const QuickColourDots:ComponentType<{value:string;onPick:(color:string)=>void;onOpenPicker?:()=>void;platform?:string}>;
export const QuickPaintSwatch:ComponentType<{ring?:string;center?:string;onOpen:()=>void;label?:string}>;
