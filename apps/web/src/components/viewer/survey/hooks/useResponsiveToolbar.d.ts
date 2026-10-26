import type {RefObject} from "react";
export default function useResponsiveToolbar(options:{hostRef:RefObject<HTMLElement|null>;formatRowRef:RefObject<HTMLElement|null>;enabled:boolean;overflowSlotsRef:RefObject<unknown[]>;flow?:boolean}):{shift:number;formatLeft:number|null;tight:boolean;compact:string[];overflow:string[]};
