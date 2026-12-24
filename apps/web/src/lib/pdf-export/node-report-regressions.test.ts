import {
  degrees,
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFString,
  StandardFonts,
} from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import { toCanonical, type PageRotation } from "@walkthrough/shared";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import { pctPointToPdfPoint } from "./coordinate-space";
import { fetchConfirmedFloorNodeSnapshot, mapFloorNodesToExportAnnotations, type FloorExportNodeRecord } from "./node-snapshot";
import type { PdfSnapshotFetch } from "./snapshot-stream";

const WALK = "00000000-0000-4000-8000-000000000010";
const FLOOR = "00000000-0000-4000-8000-000000000020";
const NODE = "00000000-0000-4000-8000-000000000030";
const OTHER = "00000000-0000-4000-8000-000000000040";

function node(overrides: Partial<FloorExportNodeRecord> = {}): FloorExportNodeRecord {
  return {
    id: NODE, walkthroughId: WALK, floorId: FLOOR, pageIndex: 0,
    title: "Lobby Door", xPct: 0.35, yPct: 0.45, categoryName: null,
    color: "#2563EB", building: null, wing: null, floorLabel: null, location: null,
    ...overrides,
  };
}

function pdfCommands(stream: PDFRawStream) {
  return new TextDecoder().decode(decodePDFRawStream(stream).decode());
}

function paintedText(stream: unknown) {
  if (!(stream instanceof PDFRawStream)) throw new Error("Expected a PDF content stream");
  return Array.from(pdfCommands(stream).matchAll(/<([\da-f]+)>\s*Tj/gi), ([, value]) =>
    value!.match(/../g)!.map((pair) => pair.toLowerCase() === "85" ? "…" : String.fromCharCode(parseInt(pair, 16))).join(""),
  );
}

async function bake(nodes: FloorExportNodeRecord[], rotation = 0) {
  const source = await PDFDocument.create();
  source.addPage([612, 792]).setRotation(degrees(rotation));
  const bytes = await bakeAnnotationsIntoPdf(await source.save(), mapFloorNodesToExportAnnotations(nodes, FLOOR));
  return PDFDocument.load(bytes as Uint8Array);
}

describe("Download PDF Node notes (#663)", () => {
  it("reads only this plan's Nodes' latest saved notes and prints CSV-style text after the plan", async () => {
    const plain = 'Check strike & hinge - café "ok" <i>x</i>';
    const nextLine = "Line two & <u>three</u>";
    const fetchImpl = vi.fn<PdfSnapshotFetch>(async (url) => {
      if (url.pathname.endsWith("/nodes")) {
        return Response.json([{
          id: NODE, walkthrough_id: WALK, floor_id: FLOOR,
          page_index: 0, title: "Lobby Door", x_pct: 0.35, y_pct: 0.45,
        }]);
      }
      if (url.pathname.endsWith("/notes")) {
        expect(url.searchParams.get("walkthrough_id")).toBe(`eq.${WALK}`);
        expect(url.searchParams.get("node_id")).toBe(`in.(${NODE})`);
        expect(url.searchParams.get("deleted_at")).toBe("is.null");
        expect(url.searchParams.get("order")).toMatch(/^updated_at.desc/);
        return Response.json([
          { node_id: NODE, text: JSON.stringify({ type: "doc", content: [plain, nextLine].map((text) => ({
            type: "paragraph", content: [{ type: "text", text }],
          })) }) },
          { node_id: NODE, text: "stale copy" },
          { node_id: OTHER, text: "unrelated note" },
        ]);
      }
      return Response.json([]);
    });
    const nodes = await fetchConfirmedFloorNodeSnapshot({
      transport: { supabaseUrl: "https://example.invalid", publishableKey: "pub", accessToken: "auth", fetchImpl },
      walkthroughId: WALK, floorId: FLOOR, signal: new AbortController().signal, includeNotes: true,
    });

    const doc = await bake(nodes);
    expect(doc.getPageCount()).toBe(2);
    const stream = doc.getPage(1).node.Contents() as PDFArray;
    const text = stream.asArray().flatMap((ref) => paintedText(doc.context.lookup(ref)));
    expect(text).toEqual(["Node notes", "Page 1 | Lobby Door", plain, nextLine]);
  });

  it("continues long notes on new pages without losing their last line", async () => {
    const doc = await bake([node({ note: `${"Check door frame\n".repeat(75)}End of note` })]);
    expect(doc.getPageCount()).toBe(3);
    const stream = doc.getPage(2).node.Contents() as PDFArray;
    const text = stream.asArray().flatMap((ref) => paintedText(doc.context.lookup(ref)));
    expect(text.at(-1)).toBe("End of note");
    expect((await bake([node()])).getPageCount()).toBe(1);
  });
});

describe("Download PDF with more Nodes than labels fit (#725)", () => {
  it("numbers the ones with no room and names them in a Node key, so no label covers another", async () => {
    // 7 rows of 15, about 40 px apart, as reported.
    const nodes = Array.from({ length: 105 }, (_, i) =>
      node({
        id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
        title: `Camera ${i + 1}`,
        location: "North lobby",
        xPct: 0.06 + (i % 15) * 0.06,
        yPct: 0.12 + Math.floor(i / 15) * 0.05,
      }),
    );
    const doc = await bake(nodes);
    const labels = doc.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray).asArray()
      .map((ref) => doc.context.lookup(ref, PDFDict))
      .filter((dict) => dict.lookup(PDFName.of("Subtype")) === PDFName.of("FreeText"));
    expect(labels).toHaveLength(105);
    const boxes = labels.map((dict) =>
      dict.lookup(PDFName.of("Rect"), PDFArray).asArray().map((part) => (part as PDFNumber).asNumber()),
    );
    const covered = boxes.filter(([a, b, c, d], i) =>
      boxes.some(([x, y, r, t], j) => i !== j && a! < r! - 0.5 && c! > x! + 0.5 && b! < t! - 0.5 && d! > y! + 0.5),
    );
    expect(covered).toEqual([]);

    const painted = labels.map((dict) =>
      paintedText(dict.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N")))[0]!,
    );
    const key = doc.getPages().slice(1).flatMap((page) =>
      (page.node.Contents() as PDFArray).asArray().flatMap((ref) => paintedText(doc.context.lookup(ref))),
    );
    expect(key.slice(0, 2)).toEqual(["Node key", "Page 1"]);
    painted.forEach((text, i) => {
      if (/^\d+$/.test(text)) expect(key).toContain(`${text}. Camera ${i + 1}, North lobby`);
      else expect(text).toBe(`Camera ${i + 1}`);
    });
    expect(painted.some((text) => /^\d+$/.test(text))).toBe(true);
  });
});

describe("PDF Node label placement (#658)", () => {
  it("fits a long label even when its letter pairs would normally be kerned", async () => {
    const doc = await bake([node({ title: "AV".repeat(100) })]);
    const label = doc.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray).lookup(1, PDFDict);
    const stream = label.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N"));
    const [text] = paintedText(stream);
    const rect = label.lookup(PDFName.of("Rect"), PDFArray);
    const boxWidth = rect.lookup(2, PDFNumber).asNumber() - rect.lookup(0, PDFNumber).asNumber();
    const font = doc.embedStandardFont(StandardFonts.HelveticaBold);
    const glyphAdvances = Array.from(text!).reduce((sum, char) => sum + font.widthOfTextAtSize(char, 8.5), 0);
    expect(text).toMatch(/^AV.*…$/u);
    expect(glyphAdvances).toBeLessThanOrEqual(boxWidth - 2 * 8.5 * 0.55 + 0.001);
  });

  it.each([0, 90])("fits both long lines and keeps nearby pins and labels clear on a %s° page", async (rotation) => {
    const title = 'LongNode-Ünï_&_"Q"_<tag>_'.repeat(10).slice(0, 190);
    const location = "Mechanical room ".repeat(9).slice(0, 120).trim();
    const doc = await bake([
      node({ title, location, xPct: 0.35, yPct: 0.45 }),
      node({ id: OTHER, title: "Camera", location: "Hall", xPct: 0.40, yPct: 0.45 }),
    ], rotation);
    const page = doc.getPage(0);
    const annots = page.node.lookup(PDFName.of("Annots"), PDFArray).asArray()
      .map((ref) => doc.context.lookup(ref, PDFDict));
    const [firstPin, firstLabel, secondPin, secondLabel] = annots as [PDFDict, PDFDict, PDFDict, PDFDict];
    const rect = (dict: PDFDict) => dict.lookup(PDFName.of("Rect"), PDFArray).asArray()
      .map((part) => (part as PDFNumber).asNumber());
    const intersects = ([a, b, c, d]: number[], [x, y, r, t]: number[]) =>
      a! < r! && c! > x! && b! < t! && d! > y!;
    for (const label of [firstLabel, secondLabel]) {
      expect(intersects(rect(label), rect(firstPin))).toBe(false);
      expect(intersects(rect(label), rect(secondPin))).toBe(false);
    }
    expect(intersects(rect(firstLabel), rect(secondLabel))).toBe(false);
    const contents = firstLabel.lookup(PDFName.of("Contents")) as PDFString | PDFHexString;
    expect(contents.decodeText()).toBe(`${title}\n${location}`);
    const stream = firstLabel.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N"));
    const lines = paintedText(stream);
    expect(lines).toEqual([expect.stringMatching(/^LongNode.*…$/u), expect.stringMatching(/^Mechanical room.*…$/u)]);
    const box = rect(firstLabel);
    const width = rotation === 0 ? box[2]! - box[0]! : box[3]! - box[1]!;
    expect(width).toBeLessThanOrEqual(220);
    expect(doc.embedStandardFont(StandardFonts.HelveticaBold).widthOfTextAtSize(lines[0]!, 8.5)).toBeLessThan(width);
    expect(doc.embedStandardFont(StandardFonts.Helvetica).widthOfTextAtSize(lines[1]!, 8.5 * 0.86)).toBeLessThan(width);
  });
});

describe("Download PDF with Nodes on a sheet stored sideways (KAL-1005)", () => {
  it.each<PageRotation>([0, 90, 180, 270])("puts the Node where it was dropped on a %s° page", async (rotation) => {
    const size = rotation % 180 ? { width: 792, height: 612 } : { width: 612, height: 792 };
    const dropped = { xPct: 0.3, yPct: 0.15 };
    // What the plan saves when a person drops a Node there.
    const saved = toCanonical({
      pageIndex: 0,
      pxX: dropped.xPct * size.width,
      pxY: dropped.yPct * size.height,
      pageRect: size,
      rotation,
    });
    const doc = await bake([node({ xPct: saved.xPct, yPct: saved.yPct })], rotation);
    const boxes = doc.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray).asArray()
      .map((ref) => doc.context.lookup(ref, PDFDict))
      .map((dict) => dict.lookup(PDFName.of("Rect"), PDFArray).asArray().map((part) => (part as PDFNumber).asNumber()));
    const [pin, label] = boxes;
    const spot = pctPointToPdfPoint(dropped, { widthPt: 612, heightPt: 792 }, rotation);
    expect((pin![0]! + pin![2]!) / 2).toBeCloseTo(spot.x, 0);
    expect((pin![1]! + pin![3]!) / 2).toBeCloseTo(spot.y, 0);
    // The name sits beside its Node, not where the Node would be on an upright sheet.
    const gap = Math.hypot(
      Math.max(label![0]! - spot.x, 0, spot.x - label![2]!),
      Math.max(label![1]! - spot.y, 0, spot.y - label![3]!),
    );
    expect(gap).toBeLessThan(30);
  });
});
