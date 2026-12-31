import { Workbook } from "exceljs";
import { WORDS_ONLY } from "@/vendor/survey-viewer/src/utils/excel/excel-cell-words.ts";
import { excelPages } from "@/vendor/survey-viewer/src/utils/excel/excel-pages.ts";
import { UNREADABLE_EXCEL } from "./plan-file-words";
import { safeUnzip } from "@/vendor/survey-viewer/src/utils/visio/safe-unzip.ts";

const MAX_WORKBOOK_BYTES = 12 * 1024 * 1024;
const MAX_XML_BYTES = 32 * 1024 * 1024;
const MAX_PAGES = 100;

export async function excelReferencePdf(file: File): Promise<File> {
  if (file.size > MAX_WORKBOOK_BYTES) throw new Error("Choose an Excel workbook under 12 MB.");
  const bytes = await file.arrayBuffer();
  const workbook = new Workbook();
  try {
    safeUnzip(new Uint8Array(bytes), () => false, MAX_XML_BYTES);
    await workbook.xlsx.load(bytes, WORDS_ONLY);
  } catch (error) {
    throw new Error(UNREADABLE_EXCEL, { cause: error });
  }
  const pages = await excelPages(workbook, MAX_PAGES);
  return new File([new Uint8Array(pages)], file.name.replace(/\.xls[xm]$/i, ".pdf"), { type: "application/pdf" });
}
