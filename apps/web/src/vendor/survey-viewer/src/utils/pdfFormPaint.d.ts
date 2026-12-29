// Walkthru's types for Survey's pdfFormPaint.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type DrawingSteps = { fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown[] | null> };
type PageMark = { id?: string; subtype?: string };
export type PageFormRenderOptions = {
  annotationMode: number;
  operationsFilter?: (index: number, steps: DrawingSteps) => boolean;
};
export function onlyTheseFields(fieldIds: ReadonlySet<string>): (index: number, steps: DrawingSteps) => boolean;
export function pageFormRenderOptions(page: {
  getAnnotations?: (options: { intent: string }) => Promise<PageMark[]>;
}): Promise<PageFormRenderOptions>;
