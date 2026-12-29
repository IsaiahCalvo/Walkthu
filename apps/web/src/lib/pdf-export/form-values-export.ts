import { PDFAcroCheckBox, PDFCheckBox, PDFName, type PDFDocument } from "pdf-lib";
import type { FormValueRow } from "@/lib/form-values";
import { applyFormFieldValuesToPdfDoc, fontsForAnswers } from "@/vendor/survey-viewer/src/utils/pdfFormFieldExport.js";

/**
 * Writes typed values into the PDF's own fields, which stay fields: whoever
 * gets the file can still correct a typo. Survey's writer does the work.
 */
export async function writeFormValues(pdfDoc: PDFDocument, rows: readonly FormValueRow[]): Promise<void> {
  const answers = rows.map((row) => ({ ...row, pageNumber: 0 }));
  applyFormFieldValuesToPdfDoc(pdfDoc, answers, { fallbacks: (await fontsForAnswers(pdfDoc, answers)) as never[] });
  tickOneOfSeveral(pdfDoc, rows);
}

/**
 * Boxes that share a name stand for different answers ("Yes", "No"). Survey's
 * writer ticks or clears the field as a whole, so the last box would win.
 */
function tickOneOfSeveral(pdfDoc: PDFDocument, rows: readonly FormValueRow[]) {
  const ticked = new Set(rows.filter((row) => row.value === true).map((row) => row.fieldId));
  if (!ticked.size) return;
  for (const field of pdfDoc.getForm().getFields()) {
    if (!(field instanceof PDFCheckBox) || !(field.acroField instanceof PDFAcroCheckBox)) continue;
    const boxes = field.acroField.getWidgets();
    if (boxes.length < 2) continue;
    const chosen = boxes.find((box) => {
      const ref = pdfDoc.context.getObjectRef(box.dict);
      return ref && ticked.has(`${ref.objectNumber}R${ref.generationNumber || ""}`);
    });
    const answer = chosen?.getOnValue();
    if (!answer) continue;
    field.acroField.dict.set(PDFName.of("V"), answer);
    for (const box of boxes) box.setAppearanceState(box.getOnValue() === answer ? answer : PDFName.of("Off"));
  }
}
