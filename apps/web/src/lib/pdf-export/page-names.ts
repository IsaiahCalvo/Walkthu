import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFString, type PDFDocument } from "pdf-lib";

// A PDF can name its own pages ("A-101", "iv"). The file keeps the names by
// place, not by page: once a page moved, went or was added, every sheet after
// it carried its neighbour's name.

const N = PDFName.of.bind(PDFName);
/** A page's own name, or null for one that has none. */
export type PageName = string | null;

const roman = (value: number) => {
  let left = value;
  let out = "";
  for (const [size, sign] of [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]] as const) {
    for (; left >= size; left -= size) out += sign;
  }
  return out;
};
const letters = (value: number) => String.fromCharCode(97 + ((value - 1) % 26)).repeat(Math.ceil(value / 26));

/** The name each page has in the file as it came, or null when it names none beyond 1, 2, 3. */
export function readPageNames(doc: PDFDocument): PageName[] | null {
  const starts: Array<[at: number, label: PDFDict]> = [];
  const seen = new Set<unknown>();
  const walk = (value: unknown) => {
    const node = doc.context.lookup(value as PDFDict);
    if (!(node instanceof PDFDict) || seen.has(node)) return;
    seen.add(node);
    const pairs = doc.context.lookup(node.get(N("Nums")));
    for (let index = 0; pairs instanceof PDFArray && index + 1 < pairs.size(); index += 2) {
      const at = doc.context.lookup(pairs.get(index));
      const label = doc.context.lookup(pairs.get(index + 1));
      if (at instanceof PDFNumber && label instanceof PDFDict) starts.push([at.asNumber(), label]);
    }
    const kids = doc.context.lookup(node.get(N("Kids")));
    if (kids instanceof PDFArray) kids.asArray().forEach(walk);
  };
  walk(doc.catalog.get(N("PageLabels")));
  if (!starts.length) return null;
  starts.sort((a, b) => a[0] - b[0]);
  const names = doc.getPages().map((_, index): PageName => {
    const start = starts.findLast(([at]) => at <= index);
    if (!start) return null;
    const [at, label] = start;
    const before = doc.context.lookup(label.get(N("P")));
    const first = doc.context.lookup(label.get(N("St")));
    const style = doc.context.lookup(label.get(N("S")));
    const count = Math.max(1, (first instanceof PDFNumber ? first.asNumber() : 1) + index - at);
    const said = before instanceof PDFString || before instanceof PDFHexString ? before.decodeText() : "";
    const how = style instanceof PDFName ? style.decodeText() : "";
    const number = how === "D" ? String(count)
      : how.toLowerCase() === "r" ? (how === "R" ? roman(count).toUpperCase() : roman(count))
        : how.toLowerCase() === "a" ? (how === "A" ? letters(count).toUpperCase() : letters(count)) : "";
    const name = said + number;
    return name && name !== String(index + 1) ? name : null;
  });
  return names.some(Boolean) ? names : null;
}

/** Gives each page of the finished file its name; one without a name goes by its number. */
export function writePageNames(doc: PDFDocument, names: readonly PageName[] | null) {
  if (!names?.some(Boolean)) {
    doc.catalog.delete(N("PageLabels"));
    return;
  }
  const nums = doc.context.obj([]);
  for (let index = 0; index < doc.getPageCount(); index += 1) {
    const name = names[index];
    if (!name && index > 0 && !names[index - 1]) continue; // the one before counts on
    nums.push(PDFNumber.of(index));
    nums.push(doc.context.obj(name ? { P: PDFHexString.fromText(name) } : { S: "D", St: index + 1 }));
  }
  doc.catalog.set(N("PageLabels"), doc.context.obj({ Nums: nums }));
}
