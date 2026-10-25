// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { encodePdfPreviewCanvas } from "./pdf-first-page-preview";

describe("encodePdfPreviewCanvas", () => {
  it("exhausts quality at each edge before shrinking and returns a bounded high-entropy fallback", async () => {
    const attempts: Array<{ width: number; height: number; quality: number }> = [];
    const canvases: FakeCanvas[] = [];
    const originalCreateElement = document.createElement.bind(document);
    const createElement = vi
      .spyOn(document, "createElement")
      .mockImplementation(((tagName: string) => {
        if (tagName !== "canvas") {
          return originalCreateElement(tagName);
        }
        const canvas = new FakeCanvas(attempts);
        canvases.push(canvas);
        return canvas as unknown as HTMLCanvasElement;
      }) as typeof document.createElement);

    const initial = new FakeCanvas(attempts);
    initial.width = 1_280;
    initial.height = 960;
    const result = await encodePdfPreviewCanvas(
      initial as unknown as HTMLCanvasElement,
    );

    expect(result.blob.size).toBeLessThanOrEqual(300 * 1024);
    expect(Math.max(result.width, result.height)).toBeLessThanOrEqual(1_280);
    expect(attempts.slice(0, 5).map((attempt) => attempt.quality)).toEqual([
      0.82, 0.7, 0.58, 0.46, 0.34,
    ]);
    expect(attempts.slice(0, 5).every((attempt) => attempt.width === 1_280)).toBe(
      true,
    );
    expect(attempts.some((attempt) => attempt.width < 1_280)).toBe(true);
    expect(attempts.at(-1)).toMatchObject({ width: 256, quality: 0.34 });
    expect(canvases.every((canvas) => canvas.drawnFromPrevious)).toBe(true);

    createElement.mockRestore();
  });
});

class FakeCanvas {
  width = 0;
  height = 0;
  drawnFromPrevious = false;

  constructor(
    private readonly attempts: Array<{
      width: number;
      height: number;
      quality: number;
    }>,
  ) {}

  getContext() {
    return {
      fillStyle: "",
      fillRect: vi.fn(),
      drawImage: () => {
        this.drawnFromPrevious = true;
      },
    };
  }

  toBlob(callback: BlobCallback, _type: string, quality = 0) {
    this.attempts.push({ width: this.width, height: this.height, quality });
    const bounded = this.width <= 256 && quality <= 0.34;
    callback(
      new Blob([new Uint8Array(bounded ? 300 * 1024 : 300 * 1024 + 1)], {
        type: "image/jpeg",
      }),
    );
  }
}

const previewPdfjs=vi.hoisted(()=>({GlobalWorkerOptions:{workerSrc:'./pdf.worker.mjs'},getDocument:vi.fn()}));
vi.mock('react-pdf',()=>({pdfjs:previewPdfjs}));
it('prepares a first-upload preview without a viewer having set the PDF worker path',async()=>{
 const {createPdfFirstPagePreview}=await import('./pdf-first-page-preview');
 previewPdfjs.GlobalWorkerOptions.workerSrc='./pdf.worker.mjs';
 const cleanup=vi.fn(),destroy=vi.fn(async()=>{}),render=vi.fn(()=>({promise:Promise.resolve()}));
 previewPdfjs.getDocument.mockImplementation(()=>{
  if(previewPdfjs.GlobalWorkerOptions.workerSrc!=='/pdf.worker.min.mjs')throw new Error('PDF.js default relative worker is not served by the app');
  return {promise:Promise.resolve({getPage:async()=>({getViewport:({scale}:{scale:number})=>({width:640*scale,height:480*scale}),render,cleanup}),destroy})};
 });
 const originalCreateElement=document.createElement.bind(document),spy=vi.spyOn(document,'createElement').mockImplementation(((tagName:string)=>tagName==='canvas'?new FakeCanvas([]) as unknown as HTMLCanvasElement:originalCreateElement(tagName)) as typeof document.createElement);
 try{
  const file=new File(['%PDF-1.7'],'first-upload.pdf',{type:'application/pdf'});Object.defineProperty(file,'arrayBuffer',{value:async()=>new TextEncoder().encode('%PDF-1.7').buffer});
  const result=await createPdfFirstPagePreview(file);expect(result.blob.type).toBe('image/jpeg');expect(result.blob.size).toBeLessThanOrEqual(300*1024);expect(render).toHaveBeenCalledOnce();expect(cleanup).toHaveBeenCalledOnce();expect(destroy).toHaveBeenCalledOnce();
 }finally{spy.mockRestore();}
});
