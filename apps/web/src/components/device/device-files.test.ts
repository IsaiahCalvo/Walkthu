import { PDFDocument } from "pdf-lib";
import { expect, it, vi } from "vitest";
import { UNREADABLE_VISIO } from "@/lib/plan-file-words";
import { DAMAGED_PDF, EMPTY_FILE, LOCKED_PDF, isPlanPick, keepPickedPdf, planAsPdf, refusalFor, skippedFilesText } from "./device-files";
import { fileAddress, fileIdFromLocation } from "./file-address";

const ID = "11111111-1111-4111-8111-111111111111";

it("names one skipped file and counts several", () => {
  expect(skippedFilesText([])).toBeNull();
  expect(skippedFilesText([{ name: "a.docx" }])).toBe("Only PDFs, photos, Excel workbooks and Visio drawings can be added. “a.docx” was skipped.");
  expect(skippedFilesText([{ name: "old.xls" }])).toBe("“old.xls” is the old .xls kind. Save it from Excel as .xlsx and try that copy.");
  expect(skippedFilesText([{ name: "a.docx" }, { name: "b.txt" }])).toBe("Only PDFs, photos, Excel workbooks and Visio drawings can be added. 2 files were skipped.");
  for (const name of ["PLAN.PDF", "plan.png", "site.HEIC", "rooms.vsdx", "doors.xlsx"]) expect(isPlanPick({ name, type: "" }), name).toBe(true);
  expect(isPlanPick({ name: "a.docx", type: "" })).toBe(false);
});

it("turns a file away only for what is wrong with the file", () => {
  expect(refusalFor({ name: "PasswordException" })).toBe(LOCKED_PDF);
  expect(refusalFor({ name: "InvalidPDFException" })).toBe(DAMAGED_PDF);
  // The reader itself failed to load: that says nothing about the file.
  expect(refusalFor(new TypeError("Failed to fetch dynamically imported module"))).toBeNull();
});

it("refuses an empty file and one that only has a PDF's name", async () => {
  expect(await keepPickedPdf(new File([], "a.pdf"))).toEqual({ ok: false, reason: EMPTY_FILE });
  expect(await keepPickedPdf(new File(["hello"], "a.pdf"))).toEqual({ ok: false, reason: DAMAGED_PDF });
});

it("makes a photo a one-page PDF, and says why one it can't read is left out", async () => {
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 1, height: 1, close() {} })));
  const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (letter) => letter.charCodeAt(0));
  const made = await planAsPdf(new File([png], "Level 1.png", { type: "image/png" }));
  if ("error" in made) throw new Error(made.error);
  expect([made.file.name, made.file.type]).toEqual(["Level 1.pdf", "application/pdf"]);
  expect((await PDFDocument.load(await made.file.arrayBuffer())).getPageCount()).toBe(1);

  const kept = new File(["%PDF-1.7"], "Lobby.pdf");
  expect(await planAsPdf(kept)).toEqual({ file: kept });
  expect(await planAsPdf(new File([], "a.png"))).toEqual({ error: EMPTY_FILE });
  expect(await planAsPdf(new File(["not a drawing"], "a.vsdx"))).toEqual({ error: UNREADABLE_VISIO });
  vi.unstubAllGlobals();
});

it("keeps the open file in the address, beside what is already there", () => {
  expect(fileAddress("https://x.test/?view=a#top", ID)).toBe(`/?view=a&file=${ID}#top`);
  expect(fileAddress(`https://x.test/try?file=${ID}`, null)).toBe("/try");
  expect(fileIdFromLocation(`?file=${ID.toUpperCase()}`)).toBe(ID);
  expect(fileIdFromLocation("?file=../../etc")).toBeNull();
});
