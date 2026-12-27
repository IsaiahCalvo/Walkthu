// @vitest-environment node
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { SHEET_COLUMNS } from "./node-sheet-sync";
import { movedFormula, readNodeSheet, writeNodeSheet } from "./node-sheet-workbook";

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

    const second = await writeNodeSheet([["n1", "New"]], { bytes: toBuffer(edited), from: [2] });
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

  const edit = async (bytes: Uint8Array, change: (sheet: ExcelJS.Worksheet) => void) => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(toBuffer(bytes));
    change(book.getWorksheet("Nodes")!);
    return (await book.xlsx.writeBuffer()) as ArrayBuffer;
  };
  const open = async (bytes: Uint8Array) => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(toBuffer(bytes));
    return book;
  };

  it("keeps the columns, colours and widths someone added, with their own row", async () => {
    const first = await writeNodeSheet([["n1", "A"], ["n2", "B"]]);
    const edited = await edit(first, (sheet) => {
      sheet.getCell("K1").value = "Cost";
      sheet.getCell("K2").value = 125;
      sheet.getCell("K3").value = { formula: "K2*2+LEN(B3)", result: 251 };
      sheet.getCell("B4").value = "Total";
      sheet.getCell("K4").value = { formula: "SUM(K2:K3)", result: 376 };
      sheet.getCell("B3").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFF00" } };
      sheet.getColumn(2).width = 44;
    });
    // B sorts first now, a third node came, and the total stays at the foot.
    const second = await open(await writeNodeSheet([["n2", "0 B"], ["n1", "A"], ["n3", "C"], ["", "Total"]], { bytes: edited, from: [3, 2, null, 4] }));
    const sheet = second.getWorksheet("Nodes")!;
    expect([1, 2, 3, 4, 5].map((row) => sheet.getCell(row, 2).text)).toEqual(["Node", "0 B", "A", "C", "Total"]);
    expect(sheet.getCell("K1").value).toBe("Cost");
    expect(sheet.getCell("K2").formula).toBe("K3*2+LEN(B2)");
    expect(sheet.getCell("K3").value).toBe(125);
    expect(sheet.getCell("K4").value).toBeNull();
    expect(sheet.getCell("K5").formula).toBe("SUM(K2:K4)");
    expect(sheet.getCell("B2").fill).toMatchObject({ fgColor: { argb: "FFFFFF00" } });
    expect(sheet.getCell("B3").fill).toBeUndefined();
    expect(sheet.getColumn(2).width).toBe(44);
    expect(sheet.getColumn(1).hidden).toBe(true);
  });

  it("puts Walkthru's columns first again after someone's own column went between them", async () => {
    const edited = await edit(await writeNodeSheet([["n1", "A", "Camera"]]), (sheet) => {
      sheet.spliceColumns(3, 0, ["Mine", { formula: "D2", result: "Camera" }]);
    });
    const sheet = (await open(await writeNodeSheet([["n1", "A", "Camera"]], { bytes: edited, from: [2] }))).getWorksheet("Nodes")!;
    expect(sheet.getCell("C1").value).toBe("Category");
    expect(sheet.getCell("K1").value).toBe("Mine");
    expect(sheet.getCell("K2").formula).toBe("C2");
  });

  it("keeps a list whose id column was deleted on a sheet of its own", async () => {
    const edited = await edit(await writeNodeSheet([["n1", "A"]]), (sheet) => {
      sheet.getCell("K2").value = "mine";
      sheet.spliceColumns(1, 1);
    });
    const book = await open(await writeNodeSheet([["n1", "A"]], { bytes: edited, from: [null] }));
    expect(book.getWorksheet("Nodes")?.getCell("A2").value).toBe("n1");
    expect(book.getWorksheet("Nodes (old)")?.getCell("J2").value).toBe("mine");
  });

  it("moves only real references in a formula", () => {
    const moved = (formula: string) => movedFormula(formula, (row) => row + 1, (column) => column);
    expect(moved('IF($K$2>1,"K2 is big",LOG10(K2))')).toBe('IF($K$3>1,"K2 is big",LOG10(K3))');
    expect(moved("Mine!A2+Sheet1!B$3")).toBe("Mine!A2+Sheet1!B$3");
  });
});
