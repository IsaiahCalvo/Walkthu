import {
  concatTransformationMatrix,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  type PDFDocument,
  type PDFPage,
} from "pdf-lib";

/** A picture's page is three quarters of a point to a pixel, as the viewer shows it. */
export const PICTURE_PT_PER_PX = 0.75;

const ORIENTATION_TAG = 0x0112;

/**
 * The turn a camera wrote into a JPEG (EXIF orientation, 1 to 8). Browsers
 * apply it when they show the picture; a PDF does not.
 */
export function jpegOrientation(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 2; at + 4 <= bytes.length && bytes[at] === 0xff && bytes[at + 1] !== 0xda; ) {
    const end = at + 2 + view.getUint16(at + 2);
    if (end > bytes.length || end < at + 4) break;
    // "Exif\0\0", then a TIFF block that says its own byte order.
    if (bytes[at + 1] === 0xe1 && end - at >= 24 && view.getUint32(at + 4) === 0x45786966) {
      const tiff = at + 10;
      const little = view.getUint16(tiff) === 0x4949;
      const list = tiff + view.getUint32(tiff + 4, little);
      const count = list + 2 <= end ? view.getUint16(list, little) : 0;
      for (let index = 0; index < count && list + 14 + index * 12 <= end; index += 1) {
        const entry = list + 2 + index * 12;
        if (view.getUint16(entry, little) !== ORIENTATION_TAG) continue;
        const turn = view.getUint16(entry + 8, little);
        return turn >= 1 && turn <= 8 ? turn : 1;
      }
    }
    at = end;
  }
  return 1;
}

/** Puts a picture's unit square on a page of w by h points, the way up it is shown. */
function placement(turn: number, w: number, h: number): [number, number, number, number, number, number] {
  switch (turn) {
    case 2: return [-w, 0, 0, h, w, 0];
    case 3: return [-w, 0, 0, -h, w, h];
    case 4: return [w, 0, 0, -h, 0, h];
    case 5: return [0, -h, -w, 0, w, h];
    case 6: return [0, -h, w, 0, 0, h];
    case 7: return [0, h, w, 0, 0, 0];
    case 8: return [0, h, -w, 0, w, 0];
    default: return [w, 0, 0, h, 0, 0];
  }
}

/** Adds one page that is the picture, the size and way up the viewer shows it. */
export async function addPicturePage(doc: PDFDocument, bytes: Uint8Array, format: "png" | "jpeg"): Promise<PDFPage> {
  const turn = format === "jpeg" ? jpegOrientation(bytes) : 1;
  const image = format === "png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  const [across, down] = turn >= 5 ? [image.height, image.width] : [image.width, image.height];
  const page = doc.addPage([across * PICTURE_PT_PER_PX, down * PICTURE_PT_PER_PX]);
  const { width, height } = page.getSize();
  const name = page.node.newXObject("Picture", image.ref);
  page.pushOperators(
    pushGraphicsState(),
    concatTransformationMatrix(...placement(turn, width, height)),
    drawObject(name),
    popGraphicsState(),
  );
  return page;
}
