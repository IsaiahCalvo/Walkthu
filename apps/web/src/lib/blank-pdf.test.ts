import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { BLANK_PAGE_SIZES, buildBlankPdf, clampBlankPages, paperMarks, uniqueDocumentName } from "./blank-pdf";

it("makes a PDF with the pages, size and turn asked for", async () => {
  const file = await buildBlankPdf({ title: "Notes", sizeId: "tabloid", orientation: "landscape", pages: 3, paper: "grid" });
  const doc = await PDFDocument.load(await file.arrayBuffer());
  expect(file.name).toBe("Notes.pdf");
  expect(doc.getTitle()).toBe("Notes");
  expect(doc.getPageCount()).toBe(3);
  expect(doc.getPage(2).getSize()).toEqual({ width: 1224, height: 792 });
});

it("offers Survey's seven sizes, and spaces paper as Survey does", () => {
  expect(BLANK_PAGE_SIZES.map((size) => size.id)).toEqual(["letter", "legal", "tabloid", "arch-d", "a4", "a3", "a1"]);
  expect(paperMarks("blank", 612, 792)).toEqual([]);
  expect(paperMarks("lined", 612, 792)[0]).toEqual({ x1: 36, y1: 720, x2: 576, y2: 720 });
  expect(paperMarks("dots", 1728, 2592)[0]).toEqual({ x1: 36, y1: 36, x2: 36, y2: 36 });
});

it("keeps the page count and the name in bounds", () => {
  expect([clampBlankPages(""), clampBlankPages("0"), clampBlankPages("2.6"), clampBlankPages(900)]).toEqual([1, 1, 3, 100]);
  expect(uniqueDocumentName("", ["blank document.PDF", "Blank document 2"])).toBe("Blank document 3");
});
