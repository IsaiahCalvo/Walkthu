import { describe, expect, it } from "vitest";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString, decodePDFRawStream, degrees } from "pdf-lib";
import type { MarkLink } from "@/lib/survey-tool-marks";
import { assembleFloorExportAnnotations, type FloorExportAnnotationRecord } from "./assemble-floor-export";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import { joinPlanPdfs } from "./join-plans";

const floorId = "00000000-0000-4000-8000-000000000020";
const otherFloor = "00000000-0000-4000-8000-000000000021";

function link(target: MarkLink): FloorExportAnnotationRecord {
  const points = [[0.1, 0.1], [0.4, 0.1], [0.4, 0.2], [0.1, 0.2], [0.1, 0.1]].map(([xPct, yPct]) => ({ xPct: xPct!, yPct: yPct! }));
  return {
    id: "00000000-0000-4000-8000-000000000001",
    walkthroughId: "00000000-0000-4000-8000-000000000010",
    floorId,
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points,
      geometry: { type: "centerline", segments: [points] },
      color: "#0066d4",
      opacity: 1,
      widthPx: 4,
      shape: { kind: "rect", fillColor: "#0078d7", fillOpacity: 0.3 },
      link: target,
    },
    revision: 1,
  };
}

async function exported(target: MarkLink) {
  const source = await PDFDocument.create();
  source.addPage([600, 800]);
  source.addPage([600, 800]).setRotation(degrees(90));
  const bytes = (await bakeAnnotationsIntoPdf(
    await source.save(),
    assembleFloorExportAnnotations([link(target)], floorId),
  )) as Uint8Array;
  const doc = await PDFDocument.load(bytes);
  const annots = doc.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
  expect(annots.size()).toBe(1);
  const dict = annots.lookup(0, PDFDict);
  return { doc, dict, action: dict.lookupMaybe(PDFName.of("A"), PDFDict) };
}
const text = (dict: PDFDict, key: string) => dict.lookup(PDFName.of(key))?.toString();

describe("hyperlinks in exported PDFs", () => {
  it("writes a real link to a website: its border, never the screen's fill", async () => {
    const { dict, action } = await exported({ kind: "url", href: "https://example.com/a_(b)" });
    expect(text(dict, "Subtype")).toBe("/Link");
    expect(text(dict, "Rect")).toBe("[ 60 640 240 720 ]");
    expect(text(dict, "QuadPoints")).toBe("[ 60 720 240 720 60 640 240 640 ]");
    expect(dict.lookup(PDFName.of("BS"), PDFDict).toString()).toContain("/W 3");
    expect(action!.lookup(PDFName.of("URI"), PDFString).decodeText()).toBe("https://example.com/a_(b)");
    const drawing = dict.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
    const words = new TextDecoder().decode(decodePDFRawStream(drawing).decode());
    expect(words).toContain("1.5 78.5 m");
    expect(words).not.toMatch(/\bf\b|\brg\b/);
  });

  it("goes to a page, and to an area of a turned one", async () => {
    const page = await exported({ kind: "page", floorId, pageIndex: 1, style: "none" });
    expect(text(page.action!, "D")).toBe(`[ ${page.doc.getPage(1).ref} /Fit ]`);
    expect(page.dict.has(PDFName.of("AP"))).toBe(false);
    const area = await exported({ kind: "area", floorId, pageIndex: 1, rect: { x: 0, y: 0, width: 0.5, height: 0.25 }, style: "dashed" });
    // Turned a quarter, the top left of what is seen is the page's own bottom left.
    expect(text(area.action!, "D")).toBe(`[ ${area.doc.getPage(1).ref} /FitR 0 0 150 400 ]`);
    expect(area.dict.lookup(PDFName.of("BS"), PDFDict).toString()).toContain("/S /D");
  });

  it("keeps the box and opens nothing for a page of another plan when the plan goes out alone", async () => {
    const { dict, action } = await exported({ kind: "page", floorId: otherFloor, pageIndex: 0, style: "underline" });
    expect(text(dict, "Subtype")).toBe("/Link");
    expect(action).toBeUndefined();
  });

  it("opens the other plan's page in the file of a whole walk", async () => {
    const plan = await PDFDocument.create();
    plan.addPage([600, 800]);
    const other = await PDFDocument.create();
    other.addPage([500, 500]);
    other.addPage([600, 800]).setRotation(degrees(90));
    const part = (await bakeAnnotationsIntoPdf(
      await plan.save(),
      assembleFloorExportAnnotations([
        link({ kind: "area", floorId: otherFloor, pageIndex: 1, rect: { x: 0, y: 0, width: 0.5, height: 0.25 }, style: "box" }),
      ], floorId),
      { pageLayout: { floorId, assetId: "a", order: [], numbers: [1], walkPages: { [`${floorId}:0`]: 1, [`${otherFloor}:0`]: 2, [`${otherFloor}:1`]: 3 } } },
    )) as Uint8Array;
    const doc = await PDFDocument.load(await joinPlanPdfs([
      { bytes: part, name: "A", positions: [1] },
      { bytes: await other.save(), name: "B", positions: [2, 3] },
    ]));
    const annots = doc.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
    const action = annots.lookup(0, PDFDict).lookup(PDFName.of("A"), PDFDict);
    expect(text(action, "D")).toBe(`[ ${doc.getPage(2).ref} /FitR 0 0 150 400 ]`);
  });
});
