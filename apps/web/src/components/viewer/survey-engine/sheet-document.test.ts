import { describe, expect, it, vi } from "vitest";
import { createSheetDocument, readPageGeometry, sheetViewport, type PdfDocLike, type PdfPageLike } from "./sheet-document";

function fakeFloor(pages: Array<{ width: number; height: number; rotate?: number }>): PdfDocLike & { getPage: ReturnType<typeof vi.fn> } {
  const made = pages.map((size, index): PdfPageLike => {
    const page: PdfPageLike = {
      pageNumber: index + 1,
      rotate: size.rotate ?? 0,
      getViewport: ({ scale, rotation = page.rotate }) => sheetViewport(size.width, size.height, { scale, rotation }),
      source: `page-${index + 1}`,
    };
    return page;
  });
  return {
    numPages: pages.length,
    getPage: vi.fn((n: number) => Promise.resolve(made[n - 1]!)),
  };
}

describe("sheetViewport", () => {
  it("matches pdf.js's maths: the top-left corner of the page maps to the canvas origin", () => {
    const upright = sheetViewport(600, 400, { scale: 2 });
    expect([upright.width, upright.height]).toEqual([1200, 800]);
    const at = (upright as unknown as { convertToViewportPoint: (x: number, y: number) => number[] }).convertToViewportPoint(0, 400);
    expect(at[0]).toBeCloseTo(0);
    expect(at[1]).toBeCloseTo(0);
    const turned = sheetViewport(600, 400, { scale: 1, rotation: 90 });
    expect([turned.width, turned.height]).toEqual([400, 600]);
    const corner = (turned as unknown as { convertToViewportPoint: (x: number, y: number) => number[] }).convertToViewportPoint(0, 400);
    // A clockwise quarter turn puts the top-left corner top-right.
    expect(corner[0]).toBeCloseTo(400);
    expect(corner[1]).toBeCloseTo(0);
  });
});

describe("createSheetDocument", () => {
  it("shows every floor's pages in the given order, turned and renumbered", async () => {
    const a = fakeFloor([{ width: 600, height: 400 }, { width: 600, height: 400, rotate: 90 }]);
    const b = fakeFloor([{ width: 300, height: 300 }]);
    const sheet = createSheetDocument({
      pages: [
        { key: "b:0", kind: "pdf", floorId: "b", sourcePageIndex: 0 },
        { key: "a:1", kind: "pdf", floorId: "a", sourcePageIndex: 1, turn: 90 },
        { key: "a:0", kind: "pdf", floorId: "a", sourcePageIndex: 0 },
      ],
      floorDocs: new Map([["a", a], ["b", b]]),
      fingerprint: "test",
    });
    expect(sheet.numPages).toBe(3);
    expect(sheet.pageKeyAt(2)).toBe("a:1");
    expect(sheet.pageNumberOf("a:0")).toBe(3);
    expect(sheet.turnAt(2)).toBe(90);
    const turned = await sheet.getPage(2);
    // The file's own /Rotate (90) plus the view turn (90).
    expect(turned.rotate).toBe(180);
    expect(turned.pageNumber).toBe(2);
    expect(turned.getViewport({ scale: 1 }).rotation).toBe(180);
    // Pages that did not move or turn are the file's own page objects.
    const plain = await sheet.getPage(1);
    expect(plain.source).toBe("page-1");
    // A page is asked of its file once.
    await sheet.getPage(2);
    expect(a.getPage).toHaveBeenCalledTimes(1);
    await expect(sheet.getPage(4)).rejects.toThrow("Invalid page request");
    await expect(sheet.getOutline()).resolves.toBeNull();
  });

  it("says each file page's size as it is read, before the view turn", async () => {
    const a = fakeFloor([{ width: 600, height: 400 }, { width: 600, height: 400, rotate: 90 }]);
    const onFilePageSize = vi.fn();
    const sheet = createSheetDocument({
      pages: [
        { key: "a:0", kind: "pdf", floorId: "a", sourcePageIndex: 0, turn: 90 },
        { key: "a:1", kind: "pdf", floorId: "a", sourcePageIndex: 1 },
      ],
      floorDocs: new Map([["a", a]]),
      fingerprint: "test",
      onFilePageSize,
    });
    await sheet.getPage(1);
    await sheet.getPage(2);
    expect(onFilePageSize.mock.calls).toEqual([
      ["a", 0, { width: 600, height: 400 }],
      ["a", 1, { width: 400, height: 600 }],
    ]);
  });

  it("tells the drawing workers which file, page and turn each page comes from", () => {
    const a = fakeFloor([{ width: 600, height: 400 }, { width: 600, height: 400 }]);
    const input = {
      pages: [
        { key: "a:1", kind: "pdf", floorId: "a", sourcePageIndex: 1, turn: 90 },
        { key: "gone:0", kind: "pdf", floorId: "gone", sourcePageIndex: 0 },
      ],
      floorDocs: new Map([["a", a]]),
      fingerprint: "test",
    } satisfies Parameters<typeof createSheetDocument>[0];
    const sheet = createSheetDocument(input);
    expect(sheet.previewSourceAt(1)).toEqual({ doc: a, page: 2, rot: 90 });
    expect(sheet.previewSourceAt(2)).toBeNull();
    expect(sheet.previewSourceAt(3)).toBeNull();
    expect(sheet.keepPreviews).toBe(true);
    expect(createSheetDocument({ ...input, keepPreviews: false }).keepPreviews).toBe(false);
  });

  it("draws blank pages at their size or their source page's size, and photos over white", async () => {
    const a = fakeFloor([{ width: 500, height: 700 }]);
    const drawImage = vi.fn();
    const image = { source: {} as CanvasImageSource, width: 800, height: 600 };
    const sheet = createSheetDocument({
      pages: [
        { key: "a:1000", kind: "blank", floorId: "a", widthPt: 200, heightPt: 100 },
        { key: "a:1001", kind: "blank", floorId: "a", sourcePageIndex: 0 },
        { key: "p:0", kind: "image", floorId: "p", turn: 270 },
      ],
      floorDocs: new Map([["a", a]]),
      floorImages: new Map([["p", image]]),
      fingerprint: "drawn",
    });
    const sized = await sheet.getPage(1);
    expect(sized.getViewport({ scale: 1 })).toMatchObject({ width: 200, height: 100 });
    const fromSource = await sheet.getPage(2);
    expect(fromSource.getViewport({ scale: 1 })).toMatchObject({ width: 500, height: 700 });
    const photo = await sheet.getPage(3);
    // A photo of 800 x 600 CSS px is 600 x 450 points; turned 270 it stands up.
    expect(photo.rotate).toBe(270);
    expect(photo.getViewport({ scale: 1 })).toMatchObject({ width: 450, height: 600 });
    const ctx = {
      canvas: { width: 450, height: 600 },
      save: vi.fn(),
      restore: vi.fn(),
      setTransform: vi.fn(),
      fillRect: vi.fn(),
      transform: vi.fn(),
      drawImage,
      fillStyle: "",
    };
    const task = (photo as unknown as { render: (o: unknown) => { promise: Promise<void> } }).render({
      canvasContext: ctx,
      viewport: photo.getViewport({ scale: 1 }),
    });
    await task.promise;
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 450, 600);
    expect(drawImage).toHaveBeenCalledWith(image.source, 0, 0, 600, 450);
    const text = await (photo as unknown as { getTextContent: () => Promise<{ items: unknown[] }> }).getTextContent();
    expect(text.items).toEqual([]);
  });
});

describe("readPageGeometry", () => {
  it("gives the upright box (the file's /Rotate kept, the view turn taken off)", async () => {
    const a = fakeFloor([{ width: 600, height: 400, rotate: 90 }]);
    const sheet = createSheetDocument({
      pages: [{ key: "a:0", kind: "pdf", floorId: "a", sourcePageIndex: 0, turn: 270 }],
      floorDocs: new Map([["a", a]]),
      fingerprint: "geometry",
    });
    await expect(readPageGeometry(sheet, 1)).resolves.toEqual({ widthPt: 400, heightPt: 600, pageRotation: 90, turn: 270 });
  });
});
