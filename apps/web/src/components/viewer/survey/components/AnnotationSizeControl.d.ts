import type { ComponentType, ReactNode } from "react";
export const ANNOTATION_SIZE_PRESETS: { width: number[]; counter: number[]; eraser: number[] };
declare const AnnotationSizeControl: ComponentType<{
 value: string | number; label?: string; min?: number; max?: number; decimals?: number;
 presets?: readonly number[]; onValueChange?: (value: string) => void; onValueCommit?: (value: string) => void;
 compact?:boolean; mixed?:boolean; variant?: "field" | "pill"; unit?: string; width?: string; preview?: ReactNode; color?:string; previewShape?:"stroke"|"dot";
}>;
export default AnnotationSizeControl;
