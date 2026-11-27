"use client";

import { useEffect, useRef } from "react";
import { PDF_ANNOTATION_MODE_DISABLE } from "./pdf-imported-annotation-rendering";

type CanvasViewport = {
  width: number;
  height: number;
};

export type PdfAnnotationSuppressedCanvasPage = {
  getViewport: (params: { scale: number }) => CanvasViewport;
  render: (params: {
    annotationMode: number;
    canvas: HTMLCanvasElement;
    canvasContext: CanvasRenderingContext2D;
    viewport: CanvasViewport;
  }) => {
    promise: Promise<void>;
    cancel: () => void;
  };
};

export function PdfAnnotationSuppressedCanvas({
  page,
  scale,
  devicePixelRatio,
  onRenderSuccess,
  onRenderError,
}: {
  page: PdfAnnotationSuppressedCanvasPage;
  scale: number;
  devicePixelRatio: number;
  onRenderSuccess: () => void;
  onRenderError: (error: unknown) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onRenderSuccessRef = useRef(onRenderSuccess);
  const onRenderErrorRef = useRef(onRenderError);

  useEffect(() => {
    onRenderSuccessRef.current = onRenderSuccess;
    onRenderErrorRef.current = onRenderError;
  }, [onRenderError, onRenderSuccess]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const viewport = page.getViewport({ scale });
    const renderViewport = page.getViewport({
      scale: scale * devicePixelRatio,
    });
    canvas.width = Math.ceil(renderViewport.width);
    canvas.height = Math.ceil(renderViewport.height);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;
    canvas.style.visibility = "hidden";
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) {
      canvas.width = 0;
      canvas.height = 0;
      onRenderErrorRef.current(
        new Error("Unable to create the PDF canvas context."),
      );
      return;
    }
    let disposed = false;
    const task = page.render({
      annotationMode: PDF_ANNOTATION_MODE_DISABLE,
      canvas,
      canvasContext: context,
      viewport: renderViewport,
    });
    void task.promise.then(
      () => {
        if (disposed) return;
        canvas.style.visibility = "";
        onRenderSuccessRef.current();
      },
      (error) => {
        if (!disposed) onRenderErrorRef.current(error);
      },
    );
    return () => {
      disposed = true;
      try {
        task.cancel();
      } catch {
        // A completed pdf.js render no longer needs cancellation.
      }
    };
  }, [devicePixelRatio, page, scale]);

  useEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      if (!canvas) return;
      canvas.width = 0;
      canvas.height = 0;
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      data-pdf-annotation-suppressed-canvas
      dir="ltr"
      style={{ display: "block", pointerEvents: "none", userSelect: "none" }}
    />
  );
}
