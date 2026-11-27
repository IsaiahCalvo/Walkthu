import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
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
          { id: TYPE_ID, name: "Camera", color: "#2563EB", fill_color: "#1D4ED8" },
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
      color: "#1D4ED8",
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
});
