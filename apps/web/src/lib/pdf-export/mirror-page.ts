import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFStream,
  type PDFDocument,
  type PDFPage,
} from "pdf-lib";
import { displayedPageBox, normalizePageRotation } from "./coordinate-space";
const name = PDFName.of;
function numbers(array: PDFArray | undefined) {
  if (!array) return null;
  const result = array
    .asArray()
    .map((value) => (value instanceof PDFNumber ? value.asNumber() : NaN));
  return result.every(Number.isFinite) ? result : null;
}

// Reflect the existing AP through a new Form rather than changing a shared
// source Form. Its own Matrix is applied exactly once by the Do operator.
function reflectAppearance(
  doc: PDFDocument,
  value: unknown,
  flipX: boolean,
  flipY: boolean,
): unknown {
  const object = value instanceof PDFRef ? doc.context.lookup(value) : value;
  if (object instanceof PDFStream) {
    const box = numbers(object.dict.lookupMaybe(name("BBox"), PDFArray));
    if (!box || box.length !== 4) return value;
    const m = numbers(object.dict.lookupMaybe(name("Matrix"), PDFArray)) ?? [
      1, 0, 0, 1, 0, 0,
    ];
    if (m.length !== 6) return value;
    const corners = [
      [box[0], box[1]],
      [box[2], box[1]],
      [box[2], box[3]],
      [box[0], box[3]],
    ].map(([x, y]) => ({
      x: m[0] * x + m[2] * y + m[4],
      y: m[1] * x + m[3] * y + m[5],
    }));
    const left = Math.min(...corners.map((p) => p.x)),
      right = Math.max(...corners.map((p) => p.x)),
      bottom = Math.min(...corners.map((p) => p.y)),
      top = Math.max(...corners.map((p) => p.y));
    const ref = value instanceof PDFRef ? value : doc.context.register(object);
    const wrapper = doc.context.flateStream(
      `q ${flipX ? -1 : 1} 0 0 ${flipY ? -1 : 1} ${flipX ? left + right : 0} ${flipY ? bottom + top : 0} cm /Original Do Q`,
      {
        Type: "XObject",
        Subtype: "Form",
        BBox: [left, bottom, right, top],
        Resources: { XObject: { Original: ref } },
      },
    );
    return doc.context.register(wrapper);
  }
  if (object instanceof PDFDict) {
    const states = doc.context.obj({});
    for (const [key, appearance] of object.entries())
      states.set(
        key,
        reflectAppearance(doc, appearance, flipX, flipY) as PDFRef,
      );
    return states;
  }
  return value;
}
export function mirrorPdfPage(
  doc: PDFDocument,
  page: PDFPage,
  mirrorH: boolean,
  mirrorV: boolean,
) {
  if (!mirrorH && !mirrorV) return;
  const rotation = normalizePageRotation(page.getRotation().angle),
    sideways = rotation === 90 || rotation === 270;
  const flipX = sideways ? mirrorV : mirrorH,
    flipY = sideways ? mirrorH : mirrorV;
  const box = displayedPageBox(page.getMediaBox(), page.getCropBox()),
    cx = 2 * (box.xPt ?? 0) + box.widthPt,
    cy = 2 * (box.yPt ?? 0) + box.heightPt;
  const point = (x: number, y: number) => ({
    x: flipX ? cx - x : x,
    y: flipY ? cy - y : y,
  });
  page.node.normalize();
  page.node.wrapContentStreams(
    doc.context.register(
      doc.context.flateStream(
        `q ${flipX ? -1 : 1} 0 0 ${flipY ? -1 : 1} ${flipX ? cx : 0} ${flipY ? cy : 0} cm`,
      ),
    ),
    doc.context.register(doc.context.flateStream("Q")),
  );
  const annots = page.node.lookupMaybe(name("Annots"), PDFArray);
  for (const raw of annots?.asArray() ?? []) {
    const annotation = doc.context.lookup(raw);
    if (!(annotation instanceof PDFDict)) continue;
    const rect = numbers(annotation.lookupMaybe(name("Rect"), PDFArray));
    if (rect?.length === 4) {
      const a = point(rect[0], rect[1]),
        b = point(rect[2], rect[3]);
      annotation.set(
        name("Rect"),
        doc.context.obj([
          Math.min(a.x, b.x),
          Math.min(a.y, b.y),
          Math.max(a.x, b.x),
          Math.max(a.y, b.y),
        ]),
      );
    }
    const reflectCoordinates = (array: PDFArray) => {
      const coords = numbers(array);
      if (!coords || coords.length % 2) return;
      for (let index = 0; index < coords.length; index += 2) {
        const next = point(coords[index], coords[index + 1]);
        array.set(index, PDFNumber.of(next.x));
        array.set(index + 1, PDFNumber.of(next.y));
      }
    };
    for (const key of ["L", "CL", "Vertices", "QuadPoints"]) {
      const array = annotation.lookupMaybe(name(key), PDFArray);
      if (array) reflectCoordinates(array);
    }
    for (const value of annotation
      .lookupMaybe(name("InkList"), PDFArray)
      ?.asArray() ?? []) {
      const array = doc.context.lookup(value);
      if (array instanceof PDFArray) reflectCoordinates(array);
    }
    const insets = numbers(annotation.lookupMaybe(name("RD"), PDFArray));
    if (insets?.length === 4) {
      if (flipX) [insets[0], insets[2]] = [insets[2], insets[0]];
      if (flipY) [insets[1], insets[3]] = [insets[3], insets[1]];
      annotation.set(name("RD"), doc.context.obj(insets));
    }
    const ap = annotation.lookupMaybe(name("AP"), PDFDict);
    if (ap) {
      const reflected = doc.context.obj({});
      for (const [key, value] of ap.entries())
        reflected.set(
          key,
          reflectAppearance(doc, value, flipX, flipY) as PDFRef,
        );
      annotation.set(name("AP"), reflected);
    }
  }
}
