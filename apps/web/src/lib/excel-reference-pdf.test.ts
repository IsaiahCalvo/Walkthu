// @vitest-environment node
import { Workbook } from "exceljs";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { excelCellWords } from "@/vendor/survey-viewer/src/utils/excel/excel-cell-words.ts";
import { excelReferencePdf } from "./excel-reference-pdf";

function cellWith(value: unknown, numFmt?: string) {
  const cell = new Workbook().addWorksheet("s").getCell("A1");
  cell.value = value as never;
  if (numFmt) cell.numFmt = numFmt;
  return excelCellWords(cell);
}
const asFile = async (book: Workbook) => new File([await book.xlsx.writeBuffer()], "sheet.xlsx");

describe("excel cells read as Excel shows them", () => {
  const day = new Date(Date.UTC(2026, 11, 1, 15, 4, 9));
  it.each([
    [day, "m/d/yyyy", "12/1/2026"],
    [day, "yyyy\\-mm\\-dd", "2026-12-01"],
    [day, "d-mmm-yy", "1-Dec-26"],
    [day, "dddd, mmmm dd, yyyy", "Tuesday, December 01, 2026"],
    [day, "h:mm AM/PM", "3:04 PM"],
    [day, "m/d/yy hh:mm:ss", "12/1/26 15:04:09"],
    [day, undefined, "12/1/2026"],
    [1249.5, "$#,##0.00", "$1,249.50"],
    [1249.5, "\"$\"#,##0", "$1,250"],
    [-12, "#,##0.00;(#,##0.00)", "(12.00)"],
    [-12, "0.0", "-12.0"],
    [0.256, "0%", "26%"],
    [7, "000", "007"],
    [1.5, "#.##", "1.5"],
    [3, "[$€-2] #,##0.00", "€ 3.00"],
    [0, "_($* #,##0.00_);_($* (#,##0.00);_($* \"-\"??_);_(@_)", "$-"],
    [0.1 + 0.2, undefined, "0.3"],
    [true, undefined, "TRUE"],
    [{ formula: "A2*2", result: 2499 }, "$#,##0.00", "$2,499.00"],
    [{ formula: "1/0", result: { error: "#DIV/0!" } }, undefined, "#DIV/0!"],
    ["Room 101", undefined, "Room 101"],
  ])("%s in %s reads %s", (value, format, words) => {
    expect(cellWith(value, format)).toBe(words);
  });
});

describe("a workbook as pages", () => {
  it("leaves hidden sheets out and keeps a sheet a little too wide on one page", async () => {
    const book = new Workbook();
    const sheet = book.addWorksheet("Cameras");
    for (let row = 1; row <= 20; row++) sheet.addRow(Array.from({ length: 9 }, (_, at) => `Cell ${row}-${at}`));
    for (let column = 1; column <= 9; column++) sheet.getColumn(column).width = 18;
    const hidden = book.addWorksheet("Hidden");
    hidden.addRow(["secret"]);
    hidden.state = "hidden";
    const pdf = await PDFDocument.load(await (await excelReferencePdf(await asFile(book))).arrayBuffer());
    expect(pdf.getPageCount()).toBe(1);
  });

  it("opens a sheet formatted down to its end, with a drop-down list on whole columns", async () => {
    const book = new Workbook();
    const sheet = book.addWorksheet("Cameras");
    sheet.addRow(["Tag", "Location"]);
    sheet.addRow(["C-1-01", "Lobby"]);
    sheet.getCell(1048576, 16384).border = { bottom: { style: "thin" } };
    const files = unzipSync(new Uint8Array(await book.xlsx.writeBuffer()));
    const list = '<dataValidations count="1"><dataValidation type="list" sqref="A2:XFD1048576"><formula1>"Dome,PTZ"</formula1></dataValidation></dataValidations>';
    const name = "xl/worksheets/sheet1.xml";
    files[name] = strToU8(strFromU8(files[name]!).replace("</sheetData>", `</sheetData>${list}`));
    const pdf = await PDFDocument.load(await (await excelReferencePdf(new File([new Uint8Array(zipSync(files))], "sheet.xlsx"))).arrayBuffer());
    expect(pdf.getPageCount()).toBe(1);
  });

  it("says so when the file can't be read", async () => {
    await expect(excelReferencePdf(new File(["not a workbook"], "sheet.xlsx"))).rejects.toThrow("can’t read that workbook");
  });

  it("opens one another program wrote its own way", async () => {
    const book = new Workbook();
    book.addWorksheet("Doors").addRows([["Door", "Lock"], ["101", "Mortise"]]);
    const files = unzipSync(new Uint8Array(await book.xlsx.writeBuffer()));
    const change = (name: string, work: (xml: string) => string) => { files[name] = strToU8(work(strFromU8(files[name]))); };
    const prefix = (xml: string) => xml.replace(/<(\/?)(?=[a-zA-Z])/g, "<$1x:").replace(" xmlns=", " xmlns:x=");
    change("xl/workbook.xml", prefix);
    change("xl/worksheets/sheet1.xml", (xml) => prefix(xml.replace(/(<(?:c|row)[^>]*?) r="[A-Z]*\d+"/g, "$1")));
    const pdf = await PDFDocument.load(await (await excelReferencePdf(new File([zipSync(files) as BlobPart], "doors.xlsx"))).arrayBuffer());
    expect(pdf.getPageCount()).toBe(1);
  });

  it("names a password or the old kind when Excel wrapped the file", async () => {
    const wrapped = new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])], "sheet.xlsx");
    await expect(excelReferencePdf(wrapped)).rejects.toThrow("has a password or is the old .xls kind");
  });
});
