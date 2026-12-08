import { Workbook } from "exceljs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { safeUnzip } from "./visio/safe-unzip";

const MAX_WORKBOOK_BYTES = 12 * 1024 * 1024;
const MAX_XML_BYTES = 32 * 1024 * 1024;
const ROWS_PER_PAGE = 28;
const COLS_PER_PAGE = 6;

export async function excelReferencePdf(file: File): Promise<File> {
  if (file.size > MAX_WORKBOOK_BYTES) throw new Error("Choose an Excel workbook under 12 MB.");
  const bytes = await file.arrayBuffer();
  safeUnzip(new Uint8Array(bytes), () => false, MAX_XML_BYTES);
  const workbook = new Workbook();
  await workbook.xlsx.load(bytes);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const glyphs = new Set(font.getCharacterSet());
  const encode = (text: string) => Array.from(text.replace(/\s+/g, " "), (char) => glyphs.has(char.codePointAt(0)!) ? char : "?").join("");

  for (const sheet of workbook.worksheets) {
    if (!sheet.actualRowCount) continue;
    const rows = Math.ceil(sheet.rowCount / ROWS_PER_PAGE);
    const columns = Math.ceil(sheet.columnCount / COLS_PER_PAGE);
    if (pdf.getPageCount() + rows * columns > 100) throw new Error("This workbook needs more than 100 reference pages. Choose a smaller workbook.");

    for (let row = 1; row <= sheet.rowCount; row += ROWS_PER_PAGE) {
      for (let column = 1; column <= sheet.columnCount; column += COLS_PER_PAGE) {
        const page = pdf.addPage([792, 612]);
        page.drawText(encode(`${sheet.name} · rows ${row}–${Math.min(row + ROWS_PER_PAGE - 1, sheet.rowCount)}`), { x: 26, y: 580, font, size: 12 });
        for (let index = 0; index < ROWS_PER_PAGE && row + index <= sheet.rowCount; index++) {
          const line = sheet.getRow(row + index);
          for (let cell = 0; cell < COLS_PER_PAGE && column + cell <= sheet.columnCount; cell++) {
            const x = 26 + cell * 123;
            const y = 551 - index * 19;
            page.drawRectangle({ x, y: y - 5, width: 123, height: 19, borderWidth: 0.35, borderColor: rgb(0.7, 0.7, 0.7) });
            const text = encode(line.getCell(column + cell).text).slice(0, 90);
            let visible = text;
            while (visible && font.widthOfTextAtSize(visible, 8) > 115) visible = visible.slice(0, -1);
            if (visible) page.drawText(visible, { x: x + 4, y, size: 8, font });
          }
        }
      }
    }
  }
  if (!pdf.getPageCount()) throw new Error("The workbook has no cells to import.");
  return new File([new Uint8Array(await pdf.save())], file.name.replace(/\.xls[xm]$/i, ".pdf"), { type: "application/pdf" });
}
