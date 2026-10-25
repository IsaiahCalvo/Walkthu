import { afterEach, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildAnnotatedPdfBlob, exportFileName, type FetchLike } from "./download-export";
import { readAnnotationsFromBytes } from "./pdf-read-back.test-helper";
import { PDF_EXPORT_LIMITS } from "./limits";
import { bakeAnnotationsIntoPdf, type BakeResult } from "./bake-annotations";
import type { BakePdfLike } from "./download-export";
import { withPdfExportDeadline } from "./deadline";
import { PdfExportTimeoutError } from "./errors";

afterEach(() => {
  vi.useRealTimers();
});

const directBake: BakePdfLike = async (bytes, annotations, signal) =>
  bakeAnnotationsIntoPdf(bytes, annotations, {
    returnAudit: true,
    signal,
  }) as Promise<BakeResult>;

async function emptyPdfBytes(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([200, 400]);
  return doc.save();
}

function fetchReturning(bytes: Uint8Array, options: { ok?: boolean; status?: number; declaredBytes?: number } = {}): FetchLike {
  return async () => ({
    ok: options.ok ?? true,
    status: options.status ?? 200,
    headers: { get: () => String(options.declaredBytes ?? bytes.byteLength) },
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        const midpoint = Math.ceil(bytes.byteLength / 2);
        controller.enqueue(bytes.slice(0, midpoint));
        controller.enqueue(bytes.slice(midpoint));
        controller.close();
      },
    }),
  });
}

describe("exportFileName", () => {
  it.each([["Floor Plan", "Floor Plan.pdf"], ["plan.PDF", "plan.pdf"], ['a/b:c*?"<>|d', "a-b-c-d.pdf"], ["", "annotated.pdf"]])("normalizes %s", (input, expected) => {
    expect(exportFileName(input)).toBe(expected);
  });
});

describe("buildAnnotatedPdfBlob", () => {
  it("preserves source bytes and returns a readable native-annotation PDF", async () => {
    const source = await emptyPdfBytes();
    const original = source.slice();
    const fetchImpl = vi.fn(fetchReturning(source));
    const result = await buildAnnotatedPdfBlob({
      sourceUrl: "/api/floor-assets/asset-1/file",
      annotationsByPage: { 1: [{ type: "square", id: "saved-1", leftPct: 0.1, topPct: 0.1, widthPct: 0.2, heightPct: 0.2, color: "#ff0000", fill: null, strokeWidthPx: 2, opacity: 1 }] },
      fileName: "My Plan",
      signal: new AbortController().signal,
    }, fetchImpl, directBake);
    expect(source).toEqual(original);
    expect(fetchImpl).toHaveBeenCalledWith("/api/floor-assets/asset-1/file", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(result.fileName).toBe("My Plan.pdf");
    expect(result.updated).toBe(0);
    const reads = await readAnnotationsFromBytes(new Uint8Array(await result.blob.arrayBuffer()));
    expect(reads).toEqual([expect.objectContaining({ subtype: "Square", nm: "saved-1" })]);
  });

  it("rejects failed, oversized, and canceled source fetches", async () => {
    const source = await emptyPdfBytes();
    await expect(buildAnnotatedPdfBlob({ sourceUrl: "/x", annotationsByPage: {}, fileName: "x" }, fetchReturning(source, { ok: false, status: 403 }))).rejects.toThrow(/403/);
    await expect(buildAnnotatedPdfBlob({ sourceUrl: "/x", annotationsByPage: {}, fileName: "x" }, fetchReturning(source, { declaredBytes: PDF_EXPORT_LIMITS.maxSourceBytes + 1 }))).rejects.toThrow(/too large/i);
    const controller = new AbortController();
    controller.abort();
    await expect(buildAnnotatedPdfBlob({ sourceUrl: "/x", annotationsByPage: {}, fileName: "x", signal: controller.signal }, fetchReturning(source))).rejects.toMatchObject({ name: "AbortError" });
  });

  it("stops a lying chunked response before allocating beyond the source budget", async () => {
    const oversizedChunk = new Uint8Array(PDF_EXPORT_LIMITS.maxSourceBytes + 1);
    const fetchImpl: FetchLike = async () => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: new ReadableStream({ start(controller) { controller.enqueue(oversizedChunk); controller.close(); } }),
    });
    await expect(buildAnnotatedPdfBlob({ sourceUrl: "/x", annotationsByPage: {}, fileName: "x" }, fetchImpl)).rejects.toThrow(/too large/i);
  });

  it("cancels the response body when abort races with fetch resolution", async () => {
    const controller = new AbortController();
    const cancel = vi.fn();
    const fetchImpl: FetchLike = async () => {
      controller.abort();
      return {
        ok: true,
        status: 200,
        body: new ReadableStream({ cancel }),
      };
    };
    await expect(buildAnnotatedPdfBlob({ sourceUrl: "/x", annotationsByPage: {}, fileName: "x", signal: controller.signal }, fetchImpl)).rejects.toMatchObject({ name: "AbortError" });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("cancels a never-ending source stream when the total deadline expires", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const fetchImpl: FetchLike = async () => ({
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: new ReadableStream<Uint8Array>({ cancel }),
    });
    const controller = new AbortController();
    const promise = withPdfExportDeadline(
      controller,
      (signal) => buildAnnotatedPdfBlob({
        sourceUrl: "/never-ending.pdf",
        annotationsByPage: {},
        fileName: "never-ending",
        signal,
      }, fetchImpl),
      25,
    );
    const assertion = expect(promise).rejects.toBeInstanceOf(
      PdfExportTimeoutError,
    );

    await vi.advanceTimersByTimeAsync(25);
    await assertion;
    expect(controller.signal.aborted).toBe(true);
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
it('keeps source identity when forwarding the download request for stable page links',async()=>{
 const bytes=await emptyPdfBytes(),identity={floorId:'floor',assetId:'asset'};
 const bake=vi.fn(async()=>({bytes,audit:{totalConsidered:0,written:0,removed:0,updated:0,bySubtype:{}}}));
 await buildAnnotatedPdfBlob({sourceUrl:'/fixture.pdf',annotationsByPage:{},fileName:'fixture',documentIdentity:identity},fetchReturning(bytes),bake);
 expect(bake).toHaveBeenCalledWith(expect.any(Uint8Array),{},undefined,undefined,undefined,undefined,identity);
});
