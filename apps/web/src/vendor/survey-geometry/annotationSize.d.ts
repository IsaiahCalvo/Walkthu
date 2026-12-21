// Types for the byte copy of Survey's src/utils/annotationSize.js.
export declare const COUNTER_SIZE_MIN: number;
export declare const COUNTER_SIZE_MAX: number;
export declare const ANNOTATION_WIDTH_DECIMALS: number;
export declare function normalizeAnnotationSize(value: unknown, min?: number, max?: number, decimals?: number): number;
export declare function sanitizeAnnotationSizeDraft(value: unknown, decimals?: number): string | null;
export declare function getAnnotationSizePreviewThickness(
  value: unknown,
  min?: number,
  max?: number,
  minPixels?: number,
  maxPixels?: number,
): number;
export declare function sizeSliderValueAt(fraction: number, min?: number, max?: number, decimals?: number): number;
export declare function sizeSliderFractionOf(value: unknown, min?: number, max?: number): number | null;
export declare const SIZE_SLIDER_MARKS: readonly number[];
export declare function sizeSliderMarks(min?: number, max?: number): Array<{ value: number; fraction: number }>;
export declare function canSnapshotToolSettings(loadedTool: unknown, activeTool: unknown): boolean;
