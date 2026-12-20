import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import { mapFloorNodesToExportAnnotations, type FloorExportNodeRecord } from "./node-snapshot";
import { buildAnnotatedPdfBlob } from "./download-export";
import { loadWalkNote, type WalkNoteClient } from "../walk-note";

// KAL-960: the walk's own note (the Notes panel) is in the PDF export, before
// the Node notes. Grok's tester pass 1218D found it in no export.
const WALK = "00000000-0000-4000-8000-000000000010";
const FLOOR = "00000000-0000-4000-8000-000000000020";

function node(overrides: Partial<FloorExportNodeRecord> = {}): FloorExportNodeRecord {
  return {
    id: "00000000-0000-4000-8000-000000000030", walkthroughId: WALK, floorId: FLOOR, pageIndex: 0,
    title: "Lobby Door", xPct: 0.35, yPct: 0.45, categoryName: null,
    color: "#2563EB", building: null, wing: null, floorLabel: null, location: null,
    note: "Needs a maglock",
    ...overrides,
  };
}

function pageText(doc: PDFDocument, index: number) {
  const contents = doc.getPage(index).node.Contents();
  const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
  return refs.flatMap((ref) => {
    const stream = doc.context.lookup(ref as never);
    if (!(stream instanceof PDFRawStream)) return [];
    const commands = new TextDecoder().decode(decodePDFRawStream(stream).decode());
    return Array.from(commands.matchAll(/<([\da-f]+)>\s*Tj/gi), ([, value]) =>
      value!.match(/../g)!.map((pair) => String.fromCharCode(parseInt(pair, 16))).join(""));
  });
}

async function plan() {
  const source = await PDFDocument.create();
  source.addPage([612, 792]);
  return source.save();
}

describe("the walk note in the PDF export (KAL-960)", () => {
  it("prints a Walk notes page before the Node notes", async () => {
    const bytes = await bakeAnnotationsIntoPdf(await plan(), mapFloorNodesToExportAnnotations([node()], FLOOR), {
      walkNote: "Scope: cameras on every door.\nAsk Dana for the riser key.",
    });
    const doc = await PDFDocument.load(bytes as Uint8Array);
    expect(doc.getPageCount()).toBe(3);
    expect(pageText(doc, 1)).toEqual(["Walk notes", "Scope: cameras on every door.", "Ask Dana for the riser key."]);
    expect(pageText(doc, 2)[0]).toBe("Node notes");
  });

  it("prints the walk note alone when no Node has one, and nothing when it is blank", async () => {
    const alone = await PDFDocument.load(await bakeAnnotationsIntoPdf(await plan(), {}, { walkNote: "Back door is locked." }) as Uint8Array);
    expect(alone.getPageCount()).toBe(2);
    expect(pageText(alone, 1)).toEqual(["Walk notes", "Back door is locked."]);
    const blank = await PDFDocument.load(await bakeAnnotationsIntoPdf(await plan(), {}, { walkNote: "   " }) as Uint8Array);
    expect(blank.getPageCount()).toBe(1);
  });

  it("hands the walk note from the request to the baker", async () => {
    const seen: unknown[] = [];
    await buildAnnotatedPdfBlob(
      { sourceUrl: "", sourceBytes: await plan(), annotationsByPage: {}, fileName: "Walk", walkNote: "Hello" },
      fetch as never,
      async (...args) => {
        seen.push(args[5]);
        return { bytes: new Uint8Array([37]), audit: { written: 0, removed: 0, updated: 0, totalConsidered: 0, bySubtype: {} } } as never;
      },
    );
    expect(seen).toEqual(["Hello"]);
  });
});

describe("loadWalkNote", () => {
  function client(rows: unknown, error: unknown = null, calls: string[] = []): WalkNoteClient {
    const query: Record<string, unknown> = {};
    for (const step of ["select", "eq", "is", "order"]) {
      query[step] = (...args: unknown[]) => { calls.push(`${step}:${args.join(",")}`); return query; };
    }
    query.limit = () => Object.assign(query, { then: (resolve: (value: unknown) => void) => resolve({ data: rows, error }) });
    return { from: () => query as never };
  }

  it("reads the note with no node and no floor, as plain words", async () => {
    const calls: string[] = [];
    const text = JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Walk note" }] }] });
    expect(await loadWalkNote(client([{ text }], null, calls), WALK)).toBe("Walk note");
    expect(calls).toContain("is:node_id,");
    expect(calls).toContain("is:floor_id,");
  });

  it("leaves the note out when it can't be read", async () => {
    expect(await loadWalkNote(client(null, { message: "denied" }), WALK)).toBe("");
    expect(await loadWalkNote(client([]), WALK)).toBe("");
  });
});
