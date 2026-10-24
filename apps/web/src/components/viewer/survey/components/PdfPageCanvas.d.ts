import type { ComponentType } from "react";
declare const PdfPageCanvas: ComponentType<{
  pdf: object; pageIndex: number; pageW: number; pageH: number; renderScale: number;
  rotation: number; isMobileSurface: boolean; devicePixelRatio: number;
  rasterQueue?: object; onRaster: () => void; onError: (error: unknown) => void;
}>;
export default PdfPageCanvas;
