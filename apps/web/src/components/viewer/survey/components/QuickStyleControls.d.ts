import type {ComponentType} from "react";
export const QuickColourDots:ComponentType<{value:string|null;onPick:(color:string)=>void;onOpenPicker?:()=>void;platform?:string}>;
export const QuickPaintSwatch:ComponentType<{mixed?:boolean;ring?:string;center?:string;onOpen:()=>void;label?:string}>;
