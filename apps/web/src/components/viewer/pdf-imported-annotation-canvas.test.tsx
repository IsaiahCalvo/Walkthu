// @vitest-environment jsdom

import { StrictMode } from "react";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PdfAnnotationSuppressedCanvas } from "./pdf-imported-annotation-canvas";

describe("PdfAnnotationSuppressedCanvas", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("trims decoded pages across the real document after they leave the mount window", async () => {
    vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue({drawImage:vi.fn()} as unknown as CanvasRenderingContext2D);
    const pages=Array.from({length:14},()=>({
      getViewport:({scale}:{scale:number})=>({width:100*scale,height:80*scale}),
      render:()=>({promise:Promise.resolve(),cancel:vi.fn()}),cleanup:vi.fn(),
    }));
    const doc={fingerprints:["multi-page-trim-test"],numPages:pages.length,getPage:async(number:number)=>pages[number-1]!};
    const success=vi.fn();
    const mounted=pages.map((page,index)=>render(<PdfAnnotationSuppressedCanvas page={page} cacheDocument={doc} sourcePageIndex={index} scale={1} devicePixelRatio={1} onRenderSuccess={success} onRenderError={vi.fn()}/>));
    await waitFor(()=>expect(success).toHaveBeenCalledTimes(14));
    expect(pages.every(page=>page.cleanup.mock.calls.length===0)).toBe(true);
    mounted.forEach(view=>view.unmount());
    await waitFor(()=>expect(pages.reduce((count,page)=>count+page.cleanup.mock.calls.length,0)).toBe(2));
    expect(pages.slice(2).every(page=>page.cleanup.mock.calls.length===0)).toBe(true);
  });

  it("repaints a copied source cache hit after effect cleanup releases its canvas",async()=>{
    vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue({drawImage:vi.fn()} as unknown as CanvasRenderingContext2D);
    const source={cleanup:vi.fn(),rotate:0,getViewport:({scale}:{scale:number})=>({width:612*scale,height:792*scale}),render:vi.fn(()=>({promise:Promise.resolve(),cancel:vi.fn()}))};
    const doc={fingerprints:["copied-source-effect-replay"],numPages:1,getPage:async()=>source};
    const sourceDone=vi.fn(),copyDone=vi.fn();
    render(<PdfAnnotationSuppressedCanvas page={source} cacheDocument={doc} sourcePageIndex={0} scale={1} devicePixelRatio={1} onRenderSuccess={sourceDone} onRenderError={vi.fn()}/>);
    await waitFor(()=>expect(sourceDone).toHaveBeenCalled());
    const copy=render(<StrictMode><PdfAnnotationSuppressedCanvas page={source} cacheDocument={doc} sourcePageIndex={0} scale={1} devicePixelRatio={1} onRenderSuccess={copyDone} onRenderError={vi.fn()}/></StrictMode>);
    await waitFor(()=>expect(copyDone).toHaveBeenCalled());
    const canvas=copy.container.querySelector("canvas")!;
    expect(canvas.width).toBe(612);expect(canvas.height).toBe(792);
    // It repaints from the source cache; a copy need not decode or draw again.
    expect(source.render).toHaveBeenCalledOnce();
  });

  it("renders the retained base canvas with native annotations disabled", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      {drawImage:vi.fn()} as unknown as CanvasRenderingContext2D,
    );
    const renderPage = vi.fn(() => ({
      promise: Promise.resolve(),
      cancel: vi.fn(),
    }));
    const onRenderSuccess = vi.fn();

    render(
      <PdfAnnotationSuppressedCanvas
        page={{
          getViewport: ({ scale }) => ({ width: 100 * scale, height: 80 * scale }),
          render: renderPage,
        }}
        scale={2}
        devicePixelRatio={1.5}
        onRenderSuccess={onRenderSuccess}
        onRenderError={vi.fn()}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(renderPage).toHaveBeenCalledWith(
      expect.objectContaining({ annotationMode: 0 }),
    );
    expect(onRenderSuccess).toHaveBeenCalledTimes(1);
  });
  it("keeps the last bitmap visible while a new zoom raster is pending", async () => {
    const context = {drawImage:vi.fn(),imageSmoothingEnabled:true,imageSmoothingQuality:"high"};
    vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    let finish!:()=>void;
    let draws=0;
    const page={getViewport:({scale}:{scale:number})=>({width:1000*scale,height:800*scale}),render:()=>({promise:++draws===1?Promise.resolve():new Promise<void>(resolve=>{finish=resolve}),cancel:vi.fn()})};
    const success=vi.fn();
    const {container,rerender}=render(<PdfAnnotationSuppressedCanvas page={page} scale={1} devicePixelRatio={1} onRenderSuccess={success} onRenderError={vi.fn()}/>);
    await waitFor(()=>expect(success).toHaveBeenCalledTimes(1));
    const canvas=container.querySelector("canvas")!;
    expect(canvas.width).toBe(1000);
    rerender(<PdfAnnotationSuppressedCanvas page={page} scale={2} devicePixelRatio={1} onRenderSuccess={success} onRenderError={vi.fn()}/>);
    await act(async()=>{await Promise.resolve()});
    expect(canvas.style.visibility).not.toBe("hidden");
    expect(canvas.width).toBe(1000);
    await act(async()=>{finish();await Promise.resolve()});
    expect(canvas.width).toBe(2000);
  });

});
