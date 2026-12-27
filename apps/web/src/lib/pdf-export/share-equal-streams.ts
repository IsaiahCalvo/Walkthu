import { PDFArray, PDFDict, PDFRawStream, PDFRef, type PDFContext, type PDFObject } from "pdf-lib";

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, index) => byte === b[index]);

/**
 * Keeps one copy of each picture, font and block of page art that a joined
 * PDF holds more than once. The sheets of one job repeat their title block, so
 * a 21-sheet job joined as it comes is eight times the size it needs to be.
 */
export function shareEqualStreams(context: PDFContext): void {
  // A picture can name another stream (its see-through mask), so two pictures
  // may only become equal once their masks are shared.
  for (;;) {
    const groups = new Map<string, { ref: PDFRef; bytes: Uint8Array }[]>();
    const shared = new Map<PDFRef, PDFRef>();
    for (const [ref, object] of context.enumerateIndirectObjects()) {
      if (!(object instanceof PDFRawStream)) continue;
      const bytes = object.getContents();
      const key = `${bytes.length} ${object.dict}`;
      const group = groups.get(key);
      const twin = group?.find((entry) => sameBytes(entry.bytes, bytes));
      if (twin) shared.set(ref, twin.ref);
      else if (group) group.push({ ref, bytes });
      else groups.set(key, [{ ref, bytes }]);
    }
    if (shared.size === 0) return;
    const point = (value: PDFObject | undefined) => (value instanceof PDFRef ? shared.get(value) : undefined);
    const walk = (object: PDFObject) => {
      if (object instanceof PDFRawStream) walk(object.dict);
      else if (object instanceof PDFDict) {
        for (const [name, value] of object.entries()) {
          const kept = point(value);
          if (kept) object.set(name, kept);
          else walk(value);
        }
      } else if (object instanceof PDFArray) {
        object.asArray().forEach((value, index) => {
          const kept = point(value);
          if (kept) object.set(index, kept);
          else walk(value);
        });
      }
    };
    for (const [ref, object] of context.enumerateIndirectObjects()) if (!shared.has(ref)) walk(object);
    for (const ref of shared.keys()) context.delete(ref);
  }
}
