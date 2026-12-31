import ExcelJS from "exceljs";
import { loadWorkbook } from "@/vendor/survey-viewer/src/utils/excel/loadWorkbook.js";
import { excelPages } from "@/vendor/survey-viewer/src/utils/excel/excel-pages.ts";
import { LOCKED_OR_OLD_EXCEL, UNREADABLE_EXCEL } from "./plan-file-words";
import { safeUnzip } from "@/vendor/survey-viewer/src/utils/visio/safe-unzip.ts";

const MAX_WORKBOOK_BYTES = 12 * 1024 * 1024;
const MAX_XML_BYTES = 32 * 1024 * 1024;
const MAX_PAGES = 100;

export async function excelReferencePdf(file: File): Promise<File> {
  if (file.size > MAX_WORKBOOK_BYTES) throw new Error("Choose an Excel workbook under 12 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let workbook: ExcelJS.Workbook;
  try {
    safeUnzip(bytes, () => false, MAX_XML_BYTES);
    workbook = await loadWorkbook(ExcelJS, bytes);
  } catch (error) {
    // Excel keeps a workbook with a password, and the old .xls kind, in another wrapper.
    const wrapped = bytes[0] === 0xd0 && bytes[1] === 0xcf;
    throw new Error(wrapped ? LOCKED_OR_OLD_EXCEL : UNREADABLE_EXCEL, { cause: error });
  }
  const pages = await excelPages(workbook, MAX_PAGES);
  return new File([new Uint8Array(pages)], file.name.replace(/\.xls[xm]$/i, ".pdf"), { type: "application/pdf" });
}
