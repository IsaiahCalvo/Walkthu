import "server-only";

import ExcelJS from "exceljs";
import { SHEET_COLUMNS, SHEET_NAME } from "./node-sheet-sync";

const WIDTHS: Record<(typeof SHEET_COLUMNS)[number], number> = {
  "Walkthru id": 38,
  Node: 28,
  Category: 20,
  Plan: 22,
  Page: 8,
  Building: 16,
  Wing: 12,
  Floor: 12,
  Location: 22,
  Notes: 60,
};

/** The Nodes sheet's rows (header first) as text, or null when it has none. */
export async function readNodeSheet(bytes: ArrayBuffer): Promise<unknown[][] | null> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes);
  const sheet = book.getWorksheet(SHEET_NAME);
  if (!sheet) return null;
  const table: unknown[][] = [];
  sheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
    const line: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      line[colNumber - 1] = cell.text ?? "";
    });
    table[rowNumber - 1] = line;
  });
  return table;
}

/**
 * The workbook with its Nodes sheet written from `rows`. Given the workbook
 * as it is in OneDrive, only the Nodes sheet changes: sheets someone added
 * stay.
 */
export async function writeNodeSheet(
  rows: string[][],
  existing?: ArrayBuffer | null,
): Promise<Uint8Array> {
  const book = new ExcelJS.Workbook();
  if (existing) await book.xlsx.load(existing);
  // The same sheet, emptied, so it keeps its place among any sheets someone added.
  const sheet =
    book.getWorksheet(SHEET_NAME) ??
    book.addWorksheet(SHEET_NAME, { views: [{ state: "frozen", ySplit: 1 }] });
  const lines = [[...SHEET_COLUMNS], ...rows];
  const before = sheet.rowCount;
  lines.forEach((line, index) => {
    // Setting values replaces the whole row, cells past the last column too.
    sheet.getRow(index + 1).values = line;
  });
  if (before > lines.length) sheet.spliceRows(lines.length + 1, before - lines.length);
  SHEET_COLUMNS.forEach((header, index) => {
    sheet.getColumn(index + 1).width = WIDTHS[header];
  });
  // The id ties a row to its node. Hidden, so nobody types over it.
  sheet.getColumn(1).hidden = true;
  sheet.getRow(1).font = { bold: true };
  sheet.getColumn(SHEET_COLUMNS.indexOf("Notes") + 1).alignment = { wrapText: true, vertical: "top" };
  const buffer = await book.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}
