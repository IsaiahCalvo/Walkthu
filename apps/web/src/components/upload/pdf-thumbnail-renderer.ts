import { pdfjsFontOptions, pdfWorkerUrl } from "@/lib/pdfjs-assets";
type PdfDocumentTask = {
  promise: Promise<unknown>;
  destroy: () => void;
};

type PdfDocumentProxyLike = {
  getPage(pageNumber: number): Promise<{
    getViewport(options: { scale: number }): { width: number; height: number };
    render(options: {
      canvas: HTMLCanvasElement;
      canvasContext: CanvasRenderingContext2D;
      viewport: { width: number; height: number };
    }): { promise: Promise<void> };
  }>;
};

export async function renderPdfThumbnail(
  url: string,
  onTask: (task: PdfDocumentTask) => void,
) {
  const { pdfjs } = await import("react-pdf");
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  const task = pdfjs.getDocument({ ...pdfjsFontOptions, url });
  onTask(task);
  const pdf = (await task.promise) as PdfDocumentProxyLike;
  const page = await pdf.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const targetWidth = 180;
  const scale = targetWidth / base.width;
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return null;
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  await page.render({
    canvas,
    canvasContext: context,
    viewport,
  }).promise;
  return {
    dataUrl: canvas.toDataURL("image/jpeg", 0.58),
    aspect: `${base.width} / ${base.height}`,
  };
}
