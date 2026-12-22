// Uses the Visio package reader and renderer from Plot.
import { MAX_UPLOAD_BYTES } from "@walkthrough/shared";
import { PDFDocument } from "pdf-lib";
import { visioPagePdf } from "./visio/visio-page-import";
import { readVisio } from "./visio/visio-read";

export async function importVisioFloor(file: File): Promise<File> {
  if (!/\.vsdx$/i.test(file.name) || file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Choose a Visio drawing (.vsdx) up to 50 MB.");
  }
  const { pages, masters } = readVisio(new Uint8Array(await file.arrayBuffer()), file.name);
  if (!pages.length) throw new Error("The Visio drawing has no pages.");
  const pdf = await PDFDocument.create();
  for (const page of pages) {
    const rendered = await PDFDocument.load((await visioPagePdf(page, masters)).bytes);
    const [copy] = await pdf.copyPages(rendered, [0]);
    pdf.addPage(copy);
  }
  return new File([new Uint8Array(await pdf.save())], file.name.replace(/\.vsdx$/i, ".pdf"), {
    type: "application/pdf",
  });
}
