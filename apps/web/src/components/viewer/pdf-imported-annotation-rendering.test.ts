// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import {
  MAX_PDF_ANNOTATION_APPEARANCE_PASSES,
  MAX_PDF_ANNOTATION_OPERATOR_COUNT,
  annotationOperationRanges,
  isControlledImportedPdfAnnotation,
  planAnnotationAppearancePasses,
  renderImportedPdfAnnotationAppearances,
} from "./pdf-imported-annotation-rendering";

describe("imported PDF annotation appearance planning", () => {
  it("keeps exact PDF source ids on annotation operator ranges", () => {
    expect(
      annotationOperationRanges(
        [10, 80, 2, 20, 81, 80, 21, 81, 30],
        [null, ["12R", [1, 2, 3, 4]], null, null, null, ["15R"], null, null],
      ),
    ).toEqual(
      new Map([
        ["12R", { start: 1, end: 4 }],
        ["15R", { start: 5, end: 7 }],
      ]),
    );
  });

  it("separates overlapping source rectangles without splitting disjoint ones", () => {
    const passes = planAnnotationAppearancePasses([
      { id: "a", left: 0, top: 0, width: 20, height: 20 },
      { id: "b", left: 10, top: 10, width: 20, height: 20 },
      { id: "c", left: 40, top: 40, width: 10, height: 10 },
    ]);

    expect(passes.map((pass) => pass.map((item) => item.id))).toEqual([
      ["a", "c"],
      ["b"],
    ]);
  });

  it("controls selectable links while leaving widgets in the native DOM layer", () => {
    expect(isControlledImportedPdfAnnotation("Ink")).toBe(true);
    expect(isControlledImportedPdfAnnotation("FreeText")).toBe(true);
    expect(isControlledImportedPdfAnnotation("Link")).toBe(true);
    expect(isControlledImportedPdfAnnotation("Widget")).toBe(false);
    expect(isControlledImportedPdfAnnotation("UnknownFutureType")).toBe(false);
  });

  it("renders appearance operators only and returns exact source-id crops", async () => {
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    const render = vi.fn((params: { operationsFilter: (index: number) => boolean }) => {
      expect([0, 1, 2, 3, 4].map(params.operationsFilter)).toEqual([
        true,
        true,
        true,
        true,
        false,
      ]);
      return { promise: Promise.resolve(), cancel: vi.fn() };
    });
    const result = await renderImportedPdfAnnotationAppearances({
      page: {
        getOperatorList: async () => ({
          fnArray: [1, 80, 20, 81, 30],
          argsArray: [null, ["ink-source-1"], null, null, null],
        }),
        getViewport: ({ scale }) => ({ width: 100 * scale, height: 80 * scale }),
        render,
      },
      annotations: [
        {
          id: "ink-source-1",
          left: 10,
          top: 12,
          width: 30,
          height: 20,
        },
      ],
    });

    expect(render).toHaveBeenCalledWith(
      expect.objectContaining({
        annotationMode: 1,
        background: "rgba(0,0,0,0)",
      }),
    );
    expect(result.appearances.get("ink-source-1")?.canvas.width).toBe(60);
    expect(result.appearances.get("ink-source-1")?.canvas.height).toBe(40);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(result.unsupportedIds).toEqual([]);
  });

  it("crops a persisted moved and rotated annotation from its immutable source box", async () => {
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    const result = await renderImportedPdfAnnotationAppearances({
      page: {
        getOperatorList: async () => ({
          fnArray: [80, 81],
          argsArray: [["stamp-source-1"], null],
        }),
        getViewport: ({ scale }) => ({ width: 100 * scale, height: 80 * scale }),
        render: vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() })),
      },
      annotations: [
        {
          id: "stamp-source-1",
          left: 45,
          top: 30,
          width: 40,
          height: 30,
          sourceBox: { left: 10, top: 12, width: 30, height: 20 },
        },
      ],
    });

    expect(result.appearances.get("stamp-source-1")?.canvas.width).toBe(60);
    expect(result.appearances.get("stamp-source-1")?.canvas.height).toBe(40);
    expect(drawImage).toHaveBeenCalledWith(
      expect.any(HTMLCanvasElement),
      20,
      24,
      60,
      40,
      0,
      0,
      60,
      40,
    );
  });

  it("bounds fully overlapping appearances by pass count", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const count = MAX_PDF_ANNOTATION_APPEARANCE_PASSES + 1;
    const fnArray: number[] = [];
    const argsArray: unknown[] = [];
    const annotations = Array.from({ length: count }, (_, index) => {
      fnArray.push(80, 81);
      argsArray.push([`source-${index}`], null);
      return {
        id: `source-${index}`,
        left: 0,
        top: 0,
        width: 10,
        height: 10,
      };
    });
    const render = vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() }));

    const result = await renderImportedPdfAnnotationAppearances({
      page: {
        getOperatorList: async () => ({ fnArray, argsArray }),
        getViewport: ({ scale }) => ({ width: 10 * scale, height: 10 * scale }),
        render,
      },
      annotations,
    });

    expect(render).toHaveBeenCalledTimes(MAX_PDF_ANNOTATION_APPEARANCE_PASSES);
    expect(result.unsupportedIds).toEqual([`source-${count - 1}`]);
  });

  it("does no appearance work after cancellation", async () => {
    const controller = new AbortController();
    controller.abort();
    const getOperatorList = vi.fn();

    await expect(
      renderImportedPdfAnnotationAppearances({
        page: {
          getOperatorList,
          getViewport: () => ({ width: 10, height: 10 }),
          render: vi.fn(),
        },
        annotations: [],
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(getOperatorList).not.toHaveBeenCalled();
  });

  it("stops waiting for an operator list at the total deadline", async () => {
    vi.useFakeTimers();
    try {
      const pendingOperatorList = new Promise<never>(() => undefined);
      const result = renderImportedPdfAnnotationAppearances({
        page: {
          getOperatorList: vi.fn(() => pendingOperatorList),
          getViewport: () => ({ width: 10, height: 10 }),
          render: vi.fn(),
        },
        annotations: [
          { id: "source-1", left: 0, top: 0, width: 10, height: 10 },
        ],
      });
      const rejection = expect(result).rejects.toMatchObject({ name: "AbortError" });

      await vi.advanceTimersByTimeAsync(8_001);
      await rejection;
    } finally {
      vi.useRealTimers();
    }
  });

  it("fails closed before scanning or allocating for oversized operator lists", async () => {
    const render = vi.fn();
    const oversized = {
      length: MAX_PDF_ANNOTATION_OPERATOR_COUNT + 1,
    } as number[];

    const result = await renderImportedPdfAnnotationAppearances({
      page: {
        getOperatorList: async () => ({ fnArray: oversized, argsArray: oversized }),
        getViewport: () => ({ width: 10, height: 10 }),
        render,
      },
      annotations: [
        { id: "source-1", left: 0, top: 0, width: 10, height: 10 },
      ],
    });

    expect(render).not.toHaveBeenCalled();
    expect(result).toEqual({
      appearances: new Map(),
      passCount: 0,
      rasterScale: 0,
      unsupportedIds: ["source-1"],
    });
  });

  it("fails a rejected appearance pass closed and continues", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const render = vi
      .fn()
      .mockReturnValueOnce({
        promise: Promise.reject(new Error("malformed appearance")),
        cancel: vi.fn(),
      })
      .mockReturnValueOnce({ promise: Promise.resolve(), cancel: vi.fn() });

    const result = await renderImportedPdfAnnotationAppearances({
      page: {
        getOperatorList: async () => ({
          fnArray: [80, 81, 80, 81],
          argsArray: [["source-1"], null, ["source-2"], null],
        }),
        getViewport: ({ scale }) => ({ width: 100 * scale, height: 100 * scale }),
        render,
      },
      annotations: [
        { id: "source-1", left: 0, top: 0, width: 60, height: 60 },
        { id: "source-2", left: 20, top: 20, width: 60, height: 60 },
      ],
    });

    expect(render).toHaveBeenCalledTimes(2);
    expect(result.appearances.has("source-1")).toBe(false);
    expect(result.appearances.has("source-2")).toBe(true);
    expect(result.unsupportedIds).toEqual(["source-1"]);
    expect(result.passCount).toBe(2);
  });
});

import {importedAppearanceSelectionFrame} from './pdf-imported-annotation-rendering';
it.each([0,90])('frames expanded paint about the logical center once at %s degrees',rotation=>{
 const logical={left:100,top:100,width:120,height:40,rotation};
 const frame=importedAppearanceSelectionFrame(logical,{left:-.1,top:-.25,width:1.3,height:1.5});
 expect(frame.left+frame.width/2).toBeCloseTo(160);
 expect(frame.top+frame.height/2).toBeCloseTo(120);
 expect(frame.width).toBeCloseTo(168);expect(frame.height).toBe(60);expect(frame.rotation).toBe(rotation);
 expect(logical).toEqual({left:100,top:100,width:120,height:40,rotation});
});
