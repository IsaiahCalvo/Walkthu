export type SurveyPdfCacheDocument = { numPages?:number; getDestination?:(name:string)=>Promise<unknown>; getPageIndex?:(ref:{num:number;gen:number})=>Promise<number>; getData?:()=>Promise<Uint8Array>; getPage: (pageNumber: number) => Promise<{ userUnit?:number; cleanup?: () => unknown;getAnnotations?:(params?:{intent?:string})=>Promise<import("./pdf-imported-annotations").RawPdfAnnotation[]>;getTextContent?:()=>Promise<import("./imported-text-markup").PdfMarkupTextContent>;getViewport?:(params:{scale:number})=>Partial<import("./pdf-imported-annotations").PdfViewportWithRect> }> };

import type { PdfAnnotationSuppressedCanvasPage } from "./pdf-imported-annotation-canvas";

let nextPageIdentity = 0;
const adapters = new WeakMap<object, ReturnType<typeof makeAdapter>>();
function makeAdapter(page: PdfAnnotationSuppressedCanvasPage) {
  const size = page.getViewport({scale:1});
  return {
    fingerprints: [`walkthru-page-${++nextPageIdentity}`],
    numPages: 1,
    getPage: async () => ({
      rotate: page.rotate ?? 0,
      getViewport: (options: {scale:number;rotation?:number}) => page.getViewport(options),
      render: (options: Parameters<PdfAnnotationSuppressedCanvasPage["render"]>[0]) => page.render(options),
      streamTextContent: () => page.streamTextContent?.(),
    }),
    size,
  };
}

// A duplicate display page may share the source proxy; a newly loaded PDF may
// not share its cache namespace even when its stored asset id is unchanged.
export function surveyPdfPageAdapter(page: PdfAnnotationSuppressedCanvasPage) {
  let adapter = adapters.get(page);
  if (!adapter) { adapter = makeAdapter(page); adapters.set(page, adapter); }
  return adapter;
}
