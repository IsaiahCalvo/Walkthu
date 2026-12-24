import { expect, it } from "vitest";
import { DAMAGED_PDF, EMPTY_FILE, LOCKED_PDF, isPdfPick, keepPickedPdf, refusalFor, skippedFilesText } from "./device-files";
import { fileAddress, fileIdFromLocation } from "./file-address";

const ID = "11111111-1111-4111-8111-111111111111";

it("names one skipped file and counts several", () => {
  expect(skippedFilesText([])).toBeNull();
  expect(skippedFilesText([{ name: "a.docx" }])).toBe("Only PDFs can be added. “a.docx” was skipped.");
  expect(skippedFilesText([{ name: "a.docx" }, { name: "b.txt" }])).toBe("Only PDFs can be added. 2 files were skipped.");
  expect(isPdfPick({ name: "PLAN.PDF", type: "" })).toBe(true);
  expect(isPdfPick({ name: "plan.png", type: "image/png" })).toBe(false);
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

it("keeps the open file in the address, beside what is already there", () => {
  expect(fileAddress("https://x.test/?view=a#top", ID)).toBe(`/?view=a&file=${ID}#top`);
  expect(fileAddress(`https://x.test/try?file=${ID}`, null)).toBe("/try");
  expect(fileIdFromLocation(`?file=${ID.toUpperCase()}`)).toBe(ID);
  expect(fileIdFromLocation("?file=../../etc")).toBeNull();
});
