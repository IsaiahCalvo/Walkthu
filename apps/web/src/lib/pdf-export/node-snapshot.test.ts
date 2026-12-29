import { describe, expect, it } from "vitest";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import {
  fetchConfirmedFloorNodeSnapshot,
  formatNodeExportLabel,
  mapFloorNodesToExportAnnotations,
  mergeExportAnnotationsByPage,
} from "./node-snapshot";
import type { PdfSnapshotFetch } from "./snapshot-stream";

const WALKTHROUGH_ID = "00000000-0000-4000-8000-000000000010";
const FLOOR_ID = "00000000-0000-4000-8000-000000000020";
const NODE_ID = "00000000-0000-4000-8000-000000000030";
const TYPE_ID = "00000000-0000-4000-8000-000000000040";

function jsonStreamResponse(payload: unknown, status = 200) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === "content-length" ? String(bytes.byteLength) : null,
    },
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    }),
  };
}

describe("Walkthru PDF export Nodes (#369)", () => {
  it("fetches nodes, node types, and page locations, falling back to page Building/Wing/Floor", async () => {
    const fetchImpl: PdfSnapshotFetch = async (url) => {
      if (url.pathname.endsWith("/nodes")) {
        return jsonStreamResponse([
          {
            id: NODE_ID,
            walkthrough_id: WALKTHROUGH_ID,
            floor_id: FLOOR_ID,
            node_type_id: TYPE_ID,
            title: "Camera 1",
            page_index: 0,
            x_pct: 0.4,
            y_pct: 0.5,
            building: null,
            wing: null,
            floor_label: null,
            location: "Lobby 101",
          },
        ]);
      }
      if (url.pathname.endsWith("/node_types")) {
        return jsonStreamResponse([
          { id: TYPE_ID, name: "Camera", color: "#2563EB", fill_color: "#FFFFFF" },
        ]);
      }
      if (url.pathname.endsWith("/page_locations")) {
        return jsonStreamResponse([
          {
            floor_id: FLOOR_ID,
            page_index: 0,
            building: "Zephyr Hall",
            wing: "North",
            floor_label: "Level 1",
          },
        ]);
      }
      return jsonStreamResponse([], 404);
    };

    const nodes = await fetchConfirmedFloorNodeSnapshot({
      transport: {
        supabaseUrl: "https://example.supabase.co",
        publishableKey: "pub",
        accessToken: "tok",
        fetchImpl,
      },
      walkthroughId: WALKTHROUGH_ID,
      floorId: FLOOR_ID,
      signal: new AbortController().signal,
    });

    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({
      id: NODE_ID,
      title: "Camera 1",
      categoryName: "Camera",
      color: "#2563EB",
      building: "Zephyr Hall",
      wing: "North",
      floorLabel: "Level 1",
      location: "Lobby 101",
    });

    // Title already contains "Camera" so it isn't duplicated as "Camera 1 (Camera)".
    expect(formatNodeExportLabel(nodes[0]!)).toBe(
      "Camera 1\nZephyr Hall · North · Level 1 · Lobby 101",
    );
  });

  it("bakes Node markers, names, categories, and Building/Wing/Floor into real PDF bytes (#369)", async () => {
    const sourcePdf = await PDFDocument.create();
    sourcePdf.addPage([792, 612]);
    const sourceBytes = await sourcePdf.save();

    const nodeAnnotations = mapFloorNodesToExportAnnotations(
      [
        {
          id: NODE_ID,
          walkthroughId: WALKTHROUGH_ID,
          floorId: FLOOR_ID,
          pageIndex: 0,
          title: "Front Entry",
          xPct: 0.35,
          yPct: 0.45,
          categoryName: "Door",
          color: "#DC2626",
          building: "Zephyr Hall",
          wing: "North",
          floorLabel: "Level 1",
          location: null,
        },
      ],
      FLOOR_ID,
    );

    const merged = mergeExportAnnotationsByPage({}, nodeAnnotations);
    const baked = await bakeAnnotationsIntoPdf(sourceBytes, merged, { returnAudit: true });
    expect("audit" in baked).toBe(true);
    const { bytes, audit } = baked as { bytes: Uint8Array; audit: { written: number; bySubtype: Record<string, number> } };

    expect(audit.written).toBe(2);
    expect(audit.bySubtype.Circle).toBe(1);
    expect(audit.bySubtype.FreeText).toBe(1);

    const text = new TextDecoder("latin1").decode(bytes);
    expect(text).toContain("Front Entry (Door)");
    expect(text).toContain("Zephyr Hall");
    expect(text).toContain("North");
    expect(text).toContain("Level 1");
  });

  it("draws true colored circular pins and compact FreeText labels with /AP streams on ARCH D sheets (#435)", async () => {
    const sourcePdf = await PDFDocument.create();
    // 36x24" ARCH D sheet (2592 x 1728 pt)
    sourcePdf.addPage([2592, 1728]);
    const sourceBytes = await sourcePdf.save();

    const nodeAnnotations = mapFloorNodesToExportAnnotations(
      [
        {
          id: NODE_ID,
          walkthroughId: WALKTHROUGH_ID,
          floorId: FLOOR_ID,
          pageIndex: 0,
          title: "Node 1",
          xPct: 0.25,
          yPct: 0.35,
          categoryName: "Camera",
          color: "#FFFFFF",
          building: "East Building",
          wing: null,
          floorLabel: "First Floor",
          location: null,
        },
      ],
      FLOOR_ID,
    );

    const baked = await bakeAnnotationsIntoPdf(sourceBytes, nodeAnnotations, { returnAudit: true });
    const { bytes } = baked as { bytes: Uint8Array };
    const doc = await PDFDocument.load(bytes);
    const page = doc.getPage(0);
    const annots = page.node.lookup(PDFName.of("Annots"), PDFArray);
    expect(annots.size()).toBe(2);

    const dicts = [0, 1].map((i) => doc.context.lookup(annots.get(i), PDFDict));
    const circle = dicts.find((d) => d.get(PDFName.of("Subtype"))?.toString() === "/Circle")!;
    const label = dicts.find((d) => d.get(PDFName.of("Subtype"))?.toString() === "/FreeText")!;
    expect(circle).toBeTruthy();
    expect(label).toBeTruthy();

    const readRect = (dict: PDFDict) => {
      const arr = dict.lookup(PDFName.of("Rect"), PDFArray);
      const nums = [0, 1, 2, 3].map((i) => (arr.get(i) as PDFNumber).asNumber());
      return { width: nums[2]! - nums[0]!, height: nums[3]! - nums[1]! };
    };
    const readRgb = (dict: PDFDict, key: string) => {
      const arr = dict.lookup(PDFName.of(key), PDFArray);
      return [0, 1, 2].map((i) => (arr.get(i) as PDFNumber).asNumber());
    };

    const circleRect = readRect(circle);
    // True circle (width === height), not an ellipse on a 3:2 sheet.
    expect(Math.abs(circleRect.width - circleRect.height)).toBeLessThan(0.05);
    expect(circleRect.width).toBeGreaterThanOrEqual(14);
    expect(circleRect.width).toBeLessThanOrEqual(26);
    // A ring that isn't white even if white was passed in, round a white middle, as on the page.
    expect(readRgb(circle, "C").every((c) => c > 0.94)).toBe(false);
    expect(readRgb(circle, "IC")).toEqual([1, 1, 1]);
    expect(circle.lookup(PDFName.of("AP"), PDFDict).get(PDFName.of("N"))).toBeTruthy();

    const labelRect = readRect(label);
    // Compact label box, not a huge ~377x83 pt empty white rectangle.
    expect(labelRect.width).toBeLessThan(200);
    expect(labelRect.height).toBeLessThan(50);
    expect(label.lookup(PDFName.of("AP"), PDFDict).get(PDFName.of("N"))).toBeTruthy();
  });

  it("keeps emoji in category names and pin glyphs instead of rendering ?? or E (#522)", async () => {
    const sourcePdf = await PDFDocument.create();
    sourcePdf.addPage([792, 612]);
    const sourceBytes = await sourcePdf.save();

    const nodeAnnotations = mapFloorNodesToExportAnnotations(
      [
        {
          id: NODE_ID,
          walkthroughId: WALKTHROUGH_ID,
          floorId: FLOOR_ID,
          pageIndex: 0,
          title: "Node 2",
          xPct: 0.4,
          yPct: 0.5,
          categoryName: "🚧📷 Edge1130b",
          color: "#DC2626",
          building: null,
          wing: null,
          floorLabel: null,
          location: null,
        },
      ],
      FLOOR_ID,
    );

    const pageAnnots = nodeAnnotations[1]!;
    const pinAnnot = pageAnnots.find((a) => a.type === "circle");
    expect(pinAnnot?.type === "circle" ? pinAnnot.pinMarker?.look.glyph : null).toBe("🚧");

    const drawnTexts: string[] = [];
    class FakeOffscreenCanvas {
      width: number;
      height: number;
      constructor(width: number, height: number) {
        this.width = width;
        this.height = height;
      }
      getContext() {
        const w = this.width;
        const h = this.height;
        return {
          font: "",
          fillStyle: "",
          textAlign: "left",
          textBaseline: "alphabetic",
          scale() {},
          measureText(text: string) {
            return { width: Array.from(text).length * 8 };
          },
          fillText(text: string) {
            drawnTexts.push(text);
          },
          getImageData() {
            return { data: new Uint8ClampedArray(w * h * 4) };
          },
        };
      }
    }
    const prevOffscreenCanvas = globalThis.OffscreenCanvas;
    (globalThis as unknown as { OffscreenCanvas: unknown }).OffscreenCanvas = FakeOffscreenCanvas;
    try {
      const baked = await bakeAnnotationsIntoPdf(sourceBytes, nodeAnnotations, { returnAudit: true });
      const { bytes } = baked as { bytes: Uint8Array };
      const doc = await PDFDocument.load(bytes);
      const page = doc.getPage(0);
      const annots = page.node.lookup(PDFName.of("Annots"), PDFArray);
      const dicts = [0, 1].map((i) => doc.context.lookup(annots.get(i), PDFDict));
      const circle = dicts.find((d) => d.get(PDFName.of("Subtype"))?.toString() === "/Circle")!;
      const label = dicts.find((d) => d.get(PDFName.of("Subtype"))?.toString() === "/FreeText")!;

      expect(circle.lookup(PDFName.of("Contents"), PDFHexString).decodeText()).toBe("🚧");
      expect(label.lookup(PDFName.of("Contents"), PDFHexString).decodeText()).toBe(
        "Node 2 (🚧📷 Edge1130b)",
      );

      const circleAp = circle.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N"));
      if (!(circleAp instanceof PDFRawStream)) throw new Error("Expected circle Form appearance");
      const circleCommands = new TextDecoder().decode(decodePDFRawStream(circleAp).decode());
      expect(circleCommands).toContain("/Glyphs Do");
      expect(circleCommands).not.toContain("<3f>");

      const labelAp = label.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N"));
      if (!(labelAp instanceof PDFRawStream)) throw new Error("Expected label Form appearance");
      const labelCommands = new TextDecoder().decode(decodePDFRawStream(labelAp).decode());
      expect(labelCommands).toContain("/Glyphs Do");
      expect(labelCommands).not.toContain("<3f3f");

      expect(drawnTexts).toContain("🚧");
      expect(drawnTexts).toContain("Node 2 (🚧📷 Edge1130b)");
    } finally {
      (globalThis as unknown as { OffscreenCanvas: unknown }).OffscreenCanvas = prevOffscreenCanvas;
    }
  });
});
