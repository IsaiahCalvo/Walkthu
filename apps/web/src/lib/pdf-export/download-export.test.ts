import { describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  buildAnnotatedPdfBlob,
  exportFileName,
  type FetchLike,
} from "./download-export";
import { readAnnotationsFromBytes } from "./pdf-read-back.test-helper";

async function emptyPdfBytes(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([200, 400]);
  return doc.save();
}

function fetchReturning(bytes: Uint8Array, ok = true, status = 200): FetchLike {
  return async () => ({
    ok,
    status,
    // Return a standalone ArrayBuffer copy.
    arrayBuffer: async () => bytes.slice().buffer,
  });
}

describe("exportFileName", () => {
  it("adds a .pdf extension when missing", () => {
    expect(exportFileName("Floor Plan")).toBe("Floor Plan.pdf");
  });
  it("does not double the extension", () => {
    expect(exportFileName("plan.pdf")).toBe("plan.pdf");
    expect(exportFileName("plan.PDF")).toBe("plan.pdf");
  });
  it("strips unsafe filename characters", () => {
    expect(exportFileName('a/b:c*?"<>|d')).toBe("a-b-c-d.pdf");
  });
  it("falls back for empty input", () => {
    expect(exportFileName("")).toBe("annotated.pdf");
    expect(exportFileName("   ")).toBe("annotated.pdf");
  });
});

describe("buildAnnotatedPdfBlob", () => {
  it("fetches, bakes, and returns a pdf Blob with a baked annotation", async () => {
    const source = await emptyPdfBytes();
    const result = await buildAnnotatedPdfBlob(
      {
        sourceUrl: "/api/floor-assets/asset-1/file?v=abc",
        annotationsByPage: {
          1: [
            {
              type: "square",
              id: "sq",
              leftPct: 0.1,
              topPct: 0.1,
              widthPct: 0.2,
              heightPct: 0.2,
              color: "#ff0000",
              fill: null,
              strokeWidthPx: 2,
              opacity: 1,
            },
          ],
        },
        fileName: "My Plan",
      },
      fetchReturning(source),
    );

    expect(result.fileName).toBe("My Plan.pdf");
    expect(result.written).toBe(1);
    expect(result.blob.type).toBe("application/pdf");

    const bakedBytes = new Uint8Array(await result.blob.arrayBuffer());
    const reads = await readAnnotationsFromBytes(bakedBytes);
    expect(reads).toHaveLength(1);
    expect(reads[0].subtype).toBe("Square");
    expect(reads[0].nm).toBe("sq");
  });

  it("passes removalsByPage through to the bake", async () => {
    const source = await emptyPdfBytes();
    const result = await buildAnnotatedPdfBlob(
      {
        sourceUrl: "/x",
        annotationsByPage: {},
        removalsByPage: { 1: ["nope"] },
        fileName: "p",
      },
      fetchReturning(source),
    );
    // No matching native annotation exists, so nothing is removed, but the
    // call path is exercised without throwing.
    expect(result.removed).toBe(0);
  });

  it("throws a human-readable error when the fetch fails", async () => {
    const fetchImpl = fetchReturning(new Uint8Array(), false, 403);
    await expect(
      buildAnnotatedPdfBlob(
        { sourceUrl: "/x", annotationsByPage: {}, fileName: "p" },
        fetchImpl,
      ),
    ).rejects.toThrow(/status 403/);
  });

  it("invokes fetch with the provided source url", async () => {
    const source = await emptyPdfBytes();
    const spy = vi.fn(fetchReturning(source));
    await buildAnnotatedPdfBlob(
      { sourceUrl: "/api/floor-assets/xyz/file", annotationsByPage: {}, fileName: "p" },
      spy,
    );
    expect(spy).toHaveBeenCalledWith("/api/floor-assets/xyz/file");
  });
});
