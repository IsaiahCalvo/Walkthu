"use client";

import { useMemo, useState } from "react";
import { createSurveyPageRenderTurn } from "./survey-raster-queue";
import PdfPageCanvas from "./survey/components/PdfPageCanvas";
import { surveyPdfPageAdapter, type SurveyPdfCacheDocument } from "./survey-pdf-page-adapter";

type CanvasViewport = { width: number; height: number };
export type PdfAnnotationSuppressedCanvasPage = {
  rotate?: number;
  streamTextContent?: () => ReadableStream;
  getViewport: (params: {scale:number;rotation?:number}) => CanvasViewport;
  render: (params: {
    annotationMode:number; canvas?:HTMLCanvasElement; canvasContext:CanvasRenderingContext2D; viewport:CanvasViewport;
  }) => {promise:Promise<void>;cancel:()=>void};
};

export function PdfAnnotationSuppressedCanvas({page,scale,devicePixelRatio,onRenderSuccess,onRenderError,cacheDocument,sourcePageIndex=0}: {
  cacheDocument?:SurveyPdfCacheDocument|null; sourcePageIndex?:number;
  page:PdfAnnotationSuppressedCanvasPage; scale:number; devicePixelRatio:number;
  onRenderSuccess:()=>void; onRenderError:(error:unknown)=>void;
}) {
  const pdf = useMemo(() => surveyPdfPageAdapter(page), [page]);
  const [turn]=useState(createSurveyPageRenderTurn);
  return <div ref={(node)=>turn.attachPage(node)} style={{width:"100%",height:"100%"}}><PdfPageCanvas pdf={cacheDocument ?? pdf} pageIndex={cacheDocument ? sourcePageIndex : 0} pageW={pdf.size.width} pageH={pdf.size.height}
    renderScale={scale} rotation={0} isMobileSurface={typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches}
    rasterQueue={turn.queue} devicePixelRatio={devicePixelRatio} onRaster={onRenderSuccess} onError={onRenderError}/></div>;
}
