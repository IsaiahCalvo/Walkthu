import "server-only";

import ExcelJS from "exceljs";
import { loadWorkbook } from "@/vendor/survey-viewer/src/utils/excel/loadWorkbook.js";
import { excelCellWords } from "@/vendor/survey-viewer/src/utils/excel/excel-cell-words.ts";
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

/**
 * What the person sees in a cell: "2:30 PM" or "50%", not the number Excel
 * keeps under it. A plain number keeps all its digits (a serial number), and
 * null stands for a formula that failed (#REF!), which says nothing.
 */
function sheetCellWords(cell: ExcelJS.Cell): string | null {
  const own = cell.isMerged ? cell.master : cell;
  // ExcelJS leaves a formula's answer out of `value` when it is 0 or FALSE.
  const held: unknown = own.result ?? own.value;
  if (held === null || held === undefined) return "";
  if (typeof held === "number" && /^general$/i.test(own.numFmt || "General")) return String(Number(held.toPrecision(15)));
  if (typeof held === "number" || held instanceof Date) return excelCellWords(own);
  if (typeof held === "boolean") return held ? "TRUE" : "FALSE";
  if (typeof held !== "object") return String(held);
  if ("error" in held) return null;
  // Words with more than one look, on their own or as a link.
  const words = "text" in held ? held.text : held;
  if (words && typeof words === "object" && "richText" in words) {
    return (words.richText as ExcelJS.RichText[]).map((run) => run.text).join("");
  }
  return typeof words === "string" ? words : "";
}

/** The Nodes sheet's rows (header first) as text, or null when it has none. */
export async function readNodeSheet(bytes: ArrayBuffer): Promise<unknown[][] | null> {
  const book = await loadWorkbook(ExcelJS, bytes);
  const sheet = book.getWorksheet(SHEET_NAME);
  if (!sheet) return null;
  const table: unknown[][] = [];
  sheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
    const line: (string | null)[] = [];
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      line[colNumber - 1] = sheetCellWords(cell);
    });
    table[rowNumber - 1] = line;
  });
  return table;
}

/** A cell or a range in a formula, not one on another sheet or part of a name. */
const REFERENCE = /(?<![A-Za-z0-9_.!'"$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?::(\$?)([A-Z]{1,3})(\$?)(\d+))?(?![A-Za-z0-9_(!])/g;

const letterOf = (column: number): string =>
  (column > 26 ? letterOf(Math.floor((column - 1) / 26)) : "") + String.fromCharCode(65 + ((column - 1) % 26));
const numberOf = (letters: string) => [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0);

/** A formula of someone's own, after the rows and columns it reads have moved. */
export function movedFormula(formula: string, rowTo: (row: number, end?: boolean) => number, columnTo: (column: number) => number): string {
  const column = (letters: string) => letterOf(columnTo(numberOf(letters)));
  // Words in quotes are not references.
  return formula.split(/("(?:[^"]|"")*")/).map((part, index) => index % 2 ? part : part.replace(
    REFERENCE,
    (_all, a: string, col: string, b: string, row: string, c?: string, endCol?: string, d?: string, endRow?: string) => {
      if (!endCol || !endRow) return `${a}${column(col)}${b}${rowTo(Number(row))}`;
      if (row === endRow) return `${a}${column(col)}${b}${rowTo(Number(row))}:${c}${column(endCol)}${d}${rowTo(Number(row))}`;
      // A range down the list keeps its top and still ends at the list's end.
      return `${a}${column(col)}${b}${row}:${c}${column(endCol)}${d}${rowTo(Number(endRow), true)}`;
    },
  )).join("");
}

/** Where a list whose id column was deleted is kept. */
export const OLD_SHEET_NAME = "Nodes (old)";

const headersOf = (sheet: ExcelJS.Worksheet) =>
  Array.from({ length: sheet.columnCount }, (_, index) => sheet.getRow(1).getCell(index + 1).text.trim());

type Kept = { value: ExcelJS.CellValue; formula?: string; result?: unknown; style: Partial<ExcelJS.Style>; note?: string | ExcelJS.Comment };

/**
 * The workbook with its Nodes sheet written from `rows`. Given the workbook
 * as it is in OneDrive, only Walkthru's own columns change. Sheets and
 * columns someone added stay, and so do the colours, notes and widths: a
 * row's go along when the row moves (`from` is the row each one came from).
 */
export async function writeNodeSheet(
  rows: string[][],
  existing?: { bytes: ArrayBuffer; from: (number | null)[] } | null,
): Promise<Uint8Array> {
  const book = existing ? await loadWorkbook(ExcelJS, existing.bytes) : new ExcelJS.Workbook();
  let found = book.getWorksheet(SHEET_NAME);
  if (found && !headersOf(found).includes(SHEET_COLUMNS[0])) {
    // Without the ids no row can be told from another. What stands there is
    // kept on a sheet of its own, and the list starts afresh.
    let name = OLD_SHEET_NAME;
    for (let copy = 2; book.getWorksheet(name); copy += 1) name = `${OLD_SHEET_NAME} ${copy}`;
    found.name = name;
    found = undefined;
  }
  // The same sheet, so it keeps its place among any sheets someone added.
  const sheet = found ?? book.addWorksheet(SHEET_NAME, { views: [{ state: "frozen", ySplit: 1 }] });
  const lines = [[...SHEET_COLUMNS] as string[], ...rows];
  const from = [found ? 1 : null, ...(existing?.from ?? [])];

  // Where each column goes: Walkthru's first, then the others as they stood.
  const before = found ? sheet.rowCount : 0;
  const headers = found ? headersOf(sheet) : [];
  const widest = headers.length;
  const oldOf: (number | null)[] = SHEET_COLUMNS.map((name) => headers.indexOf(name) + 1 || null);
  for (let column = 1; column <= widest; column += 1) if (!oldOf.includes(column)) oldOf.push(column);
  const columnTo = (column: number) => oldOf.indexOf(column) + 1 || column;
  const lastBefore = from.reduce<number>((last, row) => Math.max(last, row ?? 0), 1);
  const rowTo = (row: number, end = false) => {
    if (end) return row >= 2 && row >= lastOfNodes ? row + (lastOfNodesNow - lastOfNodes) : row;
    const at = from.indexOf(row);
    return at >= 0 ? at + 1 : row > lastBefore ? row + (lines.length - before) : row;
  };
  // The nodes' rows end here, before and now; what is typed below has no id.
  const nodeRows = rows.filter((row) => row[0]).length;
  const lastOfNodesNow = nodeRows + 1;
  const lastOfNodes = from.slice(1, nodeRows + 1).reduce<number>((last, row) => Math.max(last, row ?? 0), 1);

  const kept = from.map((row) => row === null ? null : {
    height: sheet.getRow(row).height,
    hidden: sheet.getRow(row).hidden,
    cells: oldOf.map((column): Kept | null => {
      if (column === null) return null;
      const cell = sheet.getRow(row).getCell(column);
      return { value: cell.value, formula: cell.formula, result: cell.result, style: cell.style, note: cell.note };
    }),
  });
  const widths = oldOf.map((column) => (column === null ? undefined : sheet.getColumn(column).width));

  lines.forEach((line, index) => {
    const was = kept[index];
    const row = sheet.getRow(index + 1);
    // Setting values replaces the whole row, cells past the last column too.
    row.values = line;
    if (!was) return;
    if (was.height) row.height = was.height;
    row.hidden = was.hidden;
    was.cells.forEach((cell, at) => {
      if (!cell) return;
      const target = row.getCell(at + 1);
      if (at >= SHEET_COLUMNS.length) {
        target.value = cell.formula
          ? ({ formula: movedFormula(cell.formula, rowTo, columnTo), result: cell.result } as ExcelJS.CellFormulaValue)
          : cell.value;
      }
      target.style = cell.style;
      if (cell.note) target.note = cell.note;
    });
  });
  if (before > lines.length) sheet.spliceRows(lines.length + 1, before - lines.length);
  if (found) {
    widths.forEach((width, index) => {
      sheet.getColumn(index + 1).width = width ?? (index < SHEET_COLUMNS.length ? WIDTHS[SHEET_COLUMNS[index]!] : undefined);
    });
  } else {
    SHEET_COLUMNS.forEach((header, index) => {
      sheet.getColumn(index + 1).width = WIDTHS[header];
    });
    sheet.getRow(1).font = { bold: true };
    sheet.getColumn(SHEET_COLUMNS.indexOf("Notes") + 1).alignment = { wrapText: true, vertical: "top" };
  }
  // The id ties a row to its node. Hidden, so nobody types over it.
  sheet.getColumn(1).hidden = true;
  const buffer = await book.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}
