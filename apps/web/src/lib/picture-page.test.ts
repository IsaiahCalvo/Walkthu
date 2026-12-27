import { decodePDFRawStream, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { addPicturePage, jpegOrientation } from "./picture-page";

/** The head of a JPEG 8 wide and 4 high, with the turn a camera writes. */
function jpeg(turn: number | null, little = false) {
  const u16 = (n: number) => (little ? [n & 255, n >> 8] : [n >> 8, n & 255]);
  const u32 = (n: number) => (little ? [...u16(n), 0, 0] : [0, 0, ...u16(n)]);
  const tiff = [...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8), ...u16(1),
    ...u16(0x0112), ...u16(3), ...u32(1), ...u16(turn ?? 1), 0, 0, ...u32(0)];
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const size = [0xff, 0xc0, 0, 17, 8, 0, 4, 0, 8, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([
    0xff, 0xd8,
    ...(turn === null ? [] : [0xff, 0xe1, 0, exif.length + 2, ...exif]),
    ...size, 0xff, 0xd9,
  ]);
}

async function placed(turn: number | null) {
  const doc = await PDFDocument.create();
  const page = await addPicturePage(doc, jpeg(turn), "jpeg");
  const read = await PDFDocument.load(await doc.save());
  const stream = read.context.enumerateIndirectObjects().map(([, object]) => object)
    .find((object) => object instanceof PDFRawStream && !object.dict.has(PDFName.of("Subtype"))) as PDFRawStream;
  const words = new TextDecoder().decode(decodePDFRawStream(stream).decode());
  const matrix = words.match(/([-\d. ]+) cm/)![1]!.trim().split(/\s+/).map(Number);
  // Where the stored picture's top left and top right corners land.
  const at = (u: number, v: number) => [matrix[0]! * u + matrix[2]! * v + matrix[4]!, matrix[1]! * u + matrix[3]! * v + matrix[5]!];
  return { size: [page.getWidth(), page.getHeight()], topLeft: at(0, 1), topRight: at(1, 1) };
}

describe("a picture as a page", () => {
  it("reads the turn a camera wrote, in either byte order", () => {
    expect(jpegOrientation(jpeg(null))).toBe(1);
    expect(jpegOrientation(jpeg(6))).toBe(6);
    expect(jpegOrientation(jpeg(8, true))).toBe(8);
    expect(jpegOrientation(jpeg(77))).toBe(1);
  });

  it("is three quarters of a point to a pixel, the way up the viewer shows it", async () => {
    expect(await placed(null)).toEqual({ size: [6, 3], topLeft: [0, 3], topRight: [6, 3] });
    // Held upright: the stored top edge is the right edge.
    expect(await placed(6)).toEqual({ size: [3, 6], topLeft: [3, 6], topRight: [3, 0] });
    expect(await placed(8)).toEqual({ size: [3, 6], topLeft: [0, 0], topRight: [0, 6] });
    expect(await placed(3)).toEqual({ size: [6, 3], topLeft: [6, 0], topRight: [0, 0] });
  });
});
