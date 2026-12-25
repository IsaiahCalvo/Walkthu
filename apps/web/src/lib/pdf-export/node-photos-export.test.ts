import { decodePDFRawStream, PDFArray, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import { mapFloorNodesToExportAnnotations, type FloorExportNodeRecord } from "./node-snapshot";
import { assertCombinedPdfExportSnapshotBounds } from "./snapshot-budget";

const WALK = "00000000-0000-4000-8000-000000000010";
const FLOOR = "00000000-0000-4000-8000-000000000020";
// A 40 x 30 red JPEG.
const JPEG = Uint8Array.from(atob("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAeACgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDn6KKK8k/QAooooAKKKKACiiigAooooAKKKKAP/9k="), (char) => char.charCodeAt(0));

function node(overrides: Partial<FloorExportNodeRecord> = {}): FloorExportNodeRecord {
  return {
    id: "00000000-0000-4000-8000-000000000030", walkthroughId: WALK, floorId: FLOOR, pageIndex: 0,
    title: "CAM1", xPct: 0.35, yPct: 0.45, categoryName: null,
    color: "#2563EB", building: null, wing: null, floorLabel: null, location: null,
    ...overrides,
  };
}

async function bake(nodes: FloorExportNodeRecord[]) {
  const source = await PDFDocument.create();
  source.addPage([612, 792]);
  const annotations = mapFloorNodesToExportAnnotations(nodes, FLOOR);
  assertCombinedPdfExportSnapshotBounds(annotations, []);
  const bytes = await bakeAnnotationsIntoPdf(await source.save(), annotations);
  return PDFDocument.load(bytes as Uint8Array);
}

function paintedText(doc: PDFDocument, pageIndex: number) {
  const contents = doc.getPage(pageIndex).node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents];
  return streams.flatMap((stream) => {
    if (!(stream instanceof PDFRawStream)) return [];
    const commands = new TextDecoder().decode(decodePDFRawStream(stream).decode());
    return Array.from(commands.matchAll(/<([\da-f]+)>\s*Tj/gi), ([, value]) =>
      value!.match(/../g)!.map((pair) => String.fromCharCode(parseInt(pair, 16))).join(""));
  });
}

function jpegImagesOn(doc: PDFDocument, pageIndex: number) {
  const resources = doc.getPage(pageIndex).node.Resources();
  const xobjects = resources?.lookup(PDFName.of("XObject"));
  if (!xobjects || !("entries" in xobjects)) return 0;
  return (xobjects as unknown as { entries(): [PDFName, unknown][] }).entries().filter(([, ref]) => {
    const stream = doc.context.lookup(ref as never);
    return stream instanceof PDFRawStream && stream.dict.get(PDFName.of("Filter"))?.toString() === "/DCTDecode";
  }).length;
}

describe("Download PDF Node photos (#844)", () => {
  it("draws a Node's photo under its note, after the plan", async () => {
    const doc = await bake([node({ note: "Check the lens", photos: [{ jpeg: JPEG, width: 40, height: 30 }] })]);
    expect(doc.getPageCount()).toBe(2);
    expect(jpegImagesOn(doc, 0)).toBe(0);
    expect(jpegImagesOn(doc, 1)).toBe(1);
  });

  it("lists a Node that has photos and no note", async () => {
    const doc = await bake([node({ photos: [{ jpeg: JPEG, width: 40, height: 30 }, { jpeg: JPEG, width: 40, height: 30 }] })]);
    expect(doc.getPageCount()).toBe(2);
    expect(jpegImagesOn(doc, 1)).toBe(2);
  });

  it("says when photos are left out", async () => {
    const doc = await bake([node({ photosLeftOut: 2 })]);
    expect(doc.getPageCount()).toBe(2);
    expect(paintedText(doc, 1).join(" ")).toContain("2 more photos are not in this file.");
  });

  it("keeps many photos on pages of their own", async () => {
    const photos = Array.from({ length: 4 }, () => ({ jpeg: JPEG, width: 30, height: 40 }));
    const nodes = Array.from({ length: 6 }, (_, index) =>
      node({ id: `00000000-0000-4000-8000-0000000001${String(index).padStart(2, "0")}`, title: `CAM${index}`, photos }),
    );
    const doc = await bake(nodes);
    let drawn = 0;
    for (let index = 1; index < doc.getPageCount(); index += 1) drawn += jpegImagesOn(doc, index);
    // pdf-lib embeds each photo once per page it is drawn on.
    expect(drawn).toBeGreaterThanOrEqual(6);
    expect(doc.getPageCount()).toBeGreaterThan(2);
  });

  // KAL-1005: a photo with no room went to the next page with no name on it.
  it("names the Node on every page its photos are on, and keeps a name with its first photo", async () => {
    const photo = { jpeg: JPEG, width: 40, height: 30 };
    const nodes = [9, 2, 1].map((count, index) =>
      node({
        id: `00000000-0000-4000-8000-0000000003${String(index).padStart(2, "0")}`,
        title: `Door ${index + 1}`,
        note: "Check the lens",
        photos: Array.from({ length: count }, () => photo),
      }));
    const doc = await bake(nodes);
    const pages = Array.from({ length: doc.getPageCount() - 1 }, (_, index) => ({
      text: paintedText(doc, index + 1),
      photos: jpegImagesOn(doc, index + 1),
    }));
    expect(pages.length).toBeGreaterThan(2);
    for (const page of pages) {
      expect(page.photos).toBeGreaterThan(0);
      // Under the page's heading, the first line is a name.
      expect(page.text[1]).toMatch(/Door \d/);
      expect(page.text.at(-1)).not.toMatch(/Door \d$/);
    }
    expect(pages.flatMap((page) => page.text)).toContain("Door 1, continued");
    expect(pages.flatMap((page) => page.text)).not.toContain("Door 2, continued");
  });

  it("does not count photo bytes against the snapshot size limit", () => {
    const big = { jpeg: new Uint8Array(3 * 1024 * 1024), width: 1400, height: 1000 };
    const nodes = Array.from({ length: 4 }, (_, index) =>
      node({ id: `00000000-0000-4000-8000-0000000002${String(index).padStart(2, "0")}`, photos: [big] }));
    expect(() => assertCombinedPdfExportSnapshotBounds(mapFloorNodesToExportAnnotations(nodes, FLOOR), [])).not.toThrow();
  });
});
