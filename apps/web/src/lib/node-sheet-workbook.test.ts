// @vitest-environment node
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { SHEET_COLUMNS } from "./node-sheet-sync";
import { readNodeSheet, writeNodeSheet } from "./node-sheet-workbook";

const toBuffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

describe("node sheet workbook", () => {
  it("writes the Nodes sheet with a hidden id column and reads it back", async () => {
    const bytes = await writeNodeSheet([["n1", "=SUM(A1)", "Camera", "Level 1", "1", "", "", "", "Lobby", "One\nTwo"]]);
    const table = await readNodeSheet(toBuffer(bytes));
    expect(table?.[0]).toEqual([...SHEET_COLUMNS]);
    // Text that looks like a formula stays text.
    expect(table?.[1]?.slice(0, 2)).toEqual(["n1", "=SUM(A1)"]);
    expect(table?.[1]?.[9]).toBe("One\nTwo");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(toBuffer(bytes));
    expect(book.getWorksheet("Nodes")?.getColumn(1).hidden).toBe(true);
  });

  it("rewrites only the Nodes sheet: a sheet someone added stays", async () => {
    const first = await writeNodeSheet([["n1", "Old"]]);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(toBuffer(first));
    book.addWorksheet("My counts").getCell("A1").value = "kept";
    const edited = new Uint8Array((await book.xlsx.writeBuffer()) as ArrayBuffer);

    const second = await writeNodeSheet([["n1", "New"]], toBuffer(edited));
    const after = new ExcelJS.Workbook();
    await after.xlsx.load(toBuffer(second));
    expect(after.getWorksheet("My counts")?.getCell("A1").value).toBe("kept");
    const table = await readNodeSheet(toBuffer(second));
    expect(table?.length).toBe(2);
    expect(table?.[1]?.[1]).toBe("New");
  });

  it("a workbook with no Nodes sheet reads as null", async () => {
    const book = new ExcelJS.Workbook();
    book.addWorksheet("Other");
    expect(await readNodeSheet((await book.xlsx.writeBuffer()) as ArrayBuffer)).toBeNull();
  });
});
