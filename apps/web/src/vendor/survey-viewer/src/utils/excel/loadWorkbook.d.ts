import type { Workbook } from "exceljs";

/** A workbook read from a file's bytes, one from another program than Excel too. */
export function loadWorkbook(ExcelJS: { Workbook: new () => Workbook }, data: Uint8Array | ArrayBuffer): Promise<Workbook>;
