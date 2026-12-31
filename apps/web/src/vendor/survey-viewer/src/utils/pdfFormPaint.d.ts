// Walkthru's types for Survey's pdfFormPaint.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
type DrawingSteps = { fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown[] | null> };
type PageMark = { id?: string; subtype?: string; hasAppearance?: boolean; fieldType?: string | null; pushButton?: boolean };
export type PageFormRenderOptions = {
  annotationMode: number;
  operationsFilter?: (index: number, steps: DrawingSteps) => boolean;
};
export function onlyTheseFields(fieldIds: ReadonlySet<string>): (index: number, steps: DrawingSteps) => boolean;
export function pageFormRenderOptions(page: {
  getAnnotations?: (options: { intent: string }) => Promise<PageMark[]>;
}): Promise<PageFormRenderOptions>;
/** A signature, a push button, a watermark: the viewer draws it as part of the page. */
export function isDrawnWithThePage(mark: PageMark): boolean;
