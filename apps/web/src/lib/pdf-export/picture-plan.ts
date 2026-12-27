import { PDFDocument } from "pdf-lib";
import { heicPhotoToJpeg } from "@/lib/heic-photo";
import { addPicturePage } from "@/lib/picture-page";
import { PdfExportError } from "./errors";

/** A plan that is a photo or a picture, as a PDF its marks can be written into. */
export async function picturePlanPdf(bytes: Uint8Array, format: string): Promise<Uint8Array> {
  try {
    let source = bytes;
    if (format === "heic" || format === "heif") {
      const jpeg = await heicPhotoToJpeg(new File([bytes as BlobPart], "plan.heic", { type: "image/heic" }));
      source = new Uint8Array(await jpeg.arrayBuffer());
    }
    const doc = await PDFDocument.create();
    await addPicturePage(doc, source, format === "png" ? "png" : "jpeg");
    return await doc.save({ addDefaultPage: false });
  } catch (cause) {
    throw new PdfExportError("The picture could not be read.", { cause });
  }
}
