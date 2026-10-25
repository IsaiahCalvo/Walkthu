import type { ComponentType, RefObject } from "react";
declare const CompactColorPicker: ComponentType<{
 color: string;
 escapeClosesPopover?: boolean;
 tabs?:{items:{id:string;label:string}[];active:string;onSelect:(id:string)=>void}; opacity?: number; onChange: (color: string, opacity: number, meta?: { phase: string }) => void;
 onClose?: () => void; firstPreset?: "transparent" | "none"; minOpacity?: number; showOpacity?: boolean;
 outsideBoundaryRef?: RefObject<HTMLDivElement | null>; platform?: "desktop" | "phone";
}>;
export default CompactColorPicker;
