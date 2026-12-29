// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { PdfEngine, PdfiumNative } from "@embedpdf/engines/pdfium";
import { init } from "@embedpdf/pdfium";
import JSZip from "jszip";
import { PDFDocument, StandardFonts, degrees } from "pdf-lib";
import { expect, it } from "vitest";
import type { CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { cutRedactions } from "@/vendor/survey-viewer/src/utils/cutRedactions.js";
import { parseImportKvjob } from "./import-kvjob";
import { cutJobFile } from "./job-file";
import { marksLeftOutWarning } from "./kvjob-redactions";
import { writeWalkPackageZip, type WalkPackageZipInput } from "./walk-package-zip";

// A walk's drawn marks and redactions in its job file (KAL-1000). The pages
// below are really cut, with the PDF code the app uses.

const createEngine = async () => {
  const wasm = readFileSync(createRequire(import.meta.url).resolve("@embedpdf/pdfium/pdfium.wasm"));
  const pdfium = await init({ wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer });
  return new PdfEngine(new PdfiumNative(pdfium, { fontFallback: undefined }), {
    imageConverter: async () => { throw new Error("no pictures"); },
  });
};
const cut: typeof cutRedactions = (pdf, pages) => cutRedactions(pdf, pages, { createEngine });

async function wordsOf(pdf: Uint8Array): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: pdf.slice(), verbosity: 0 }).promise;
  const { items } = await (await doc.getPage(1)).getTextContent();
  return items.map((item) => ("str" in item ? item.str : "")).join(" ").trim();
}

const at = (xPct: number, yPct: number) => ({ xPct, yPct });
const ring = (l: number, t: number, r: number, b: number) => [at(l, t), at(r, t), at(r, b), at(l, b), at(l, t)];
const stroke = (points: ReturnType<typeof at>[], extra: object) => ({
  points, geometry: { type: "centerline", segments: [points] }, color: "#112233", opacity: 1, widthPx: 4, ...extra,
}) as unknown as CanonicalAnnotationStroke;
const mark = (id: string, value: CanonicalAnnotationStroke, pageIndex = 0, kind = "pen") => ({
  id, floor_id: "f1", page_index: pageIndex, kind, stroke: value, created_at: "2026-12-24T00:00:00Z", deleted_at: null,
});

/** Page 1 is saved sideways: 600 x 400 with /Rotate 90, so it shows 400 wide and 600 tall. */
async function walk(overrides: Partial<WalkPackageZipInput> = {}): Promise<WalkPackageZipInput> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const first = doc.addPage([600, 400]);
  first.drawText("SECRET", { x: 60, y: 300, size: 20, font });
  first.drawText("PUBLIC", { x: 60, y: 100, size: 20, font });
  first.setRotation(degrees(90));
  doc.addPage([600, 400]).drawText("SECOND", { x: 60, y: 200, size: 20, font });
  const pdf = await doc.save();
  // SECRET shows at x 0.75, running down the page from y 0.1 to 0.25.
  const [l, t, r, b] = [0.7, 0.08, 0.85, 0.3];
  return {
    walk: { id: "walk-1", name: "Walk" },
    floors: [{ id: "f1", name: "Plan", level_index: 0, active_asset_id: "a", floor_assets: [{ id: "a", format: "pdf", storage_path: "p", width: null, height: null }] }],
    pageOrder: null,
    // A Node is saved from the page with no turn: this one shows at 0.25, 0.1. Marks are saved as they show.
    nodes: [{ id: "n1", floorId: "f1", nodeTypeId: "cam", title: "C-1", pageIndex: 0, xPct: 0.1, yPct: 0.75 }],
    marks: [
      mark("hide", stroke(ring(l, t, r, b), { textMarkup: { kind: "redact", text: "SECRET", quads: [[at(l, t), at(r, t), at(l, b), at(r, b)]] } })),
      mark("note", stroke([at(0.72, 0.1)], { text: { kind: "text", value: "SECRET is 4471", fontSizePx: 14 } })),
      mark("box", stroke(ring(0.1, 0.2, 0.3, 0.6), { shape: { kind: "rect" }, lineStyle: "dashed" })),
      mark("words", stroke(ring(0.1, 0.7, 0.2, 0.8), { textMarkup: { kind: "highlight", text: "PUBLIC", quads: [[at(0.1, 0.7), at(0.2, 0.7), at(0.1, 0.8), at(0.2, 0.8)]] } })),
      mark("link", stroke(ring(0.1, 0.1, 0.2, 0.2), { link: { kind: "page", floorId: "f1", pageIndex: 0 } }), 1),
    ],
    categories: [{ id: "cam", name: "Camera" }],
    pageLocations: [],
    download: async () => pdf,
    exportedAt: "2026-12-24T00:00:00.000Z",
    ...overrides,
  };
}

async function open(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  return {
    pkg: JSON.parse(await zip.file("package.json")!.async("string")),
    page: (name: string) => zip.file(`pages/${name}.pdf`)!.async("uint8array"),
  };
}

it("cuts what a redaction hides out of the page before the file goes out", async () => {
  const listed = await writeWalkPackageZip({ ...(await walk()), listRedactions: true });
  expect(listed.toCut).toBe(1);
  expect(listed.left.covered).toBe(1);
  expect(marksLeftOutWarning(String(listed.left.covered))).toBe("1 mark is under a redaction, so it was left out of the job file.");
  expect((await open(listed.bytes)).pkg.redactions).toEqual([{ file: "pages/P01.pdf", boxes: [expect.any(Object)] }]);

  const { pkg, page } = await open(await cutJobFile(listed.bytes, cut));
  expect(await wordsOf(await page("P01"))).toBe("PUBLIC");
  expect(await wordsOf(await page("P02"))).toBe("SECOND");
  expect(pkg).not.toHaveProperty("redactions");
  expect(JSON.stringify(pkg)).not.toMatch(/SECRET|4471|redact"/);
  expect(pkg.annotations.map(({ id, shape }: { id: string; shape: string }) => [id, shape]))
    .toEqual([["box", "rectangle"], ["words", "highlight"], ["link", "link"]]);
  expect(pkg.notes).toEqual(["1 mark is under a redaction, so it is left out."]);
});

it("sends no file when a redaction can't be cut", async () => {
  const { bytes } = await writeWalkPackageZip({ ...(await walk()), listRedactions: true });
  await expect(cutJobFile(bytes, async () => { throw new Error("Could not apply redactions on page 1."); })).rejects.toThrow(/redactions/);
});

it("leaves the page blank, and says so, for a reader that can't cut", async () => {
  const { bytes, toCut } = await writeWalkPackageZip(await walk());
  const { pkg, page } = await open(bytes);
  expect(toCut).toBe(0);
  expect(pkg).not.toHaveProperty("redactions");
  expect(JSON.stringify(pkg)).not.toMatch(/SECRET|4471/);
  expect(await wordsOf(await page("P01"))).toBe("");
  const blank = (await PDFDocument.load(await page("P01"))).getPage(0);
  expect([blank.getWidth(), blank.getHeight(), blank.getRotation().angle]).toEqual([600, 400, 90]);
  expect(await wordsOf(await page("P02"))).toBe("SECOND");
  expect(pkg.notes[0]).toMatch(/^P01 .*has redactions, so its drawing is left out/);
});

it("puts devices and marks where they are on a sheet saved sideways", async () => {
  const { pkg } = await open((await writeWalkPackageZip(await walk())).bytes);
  expect(pkg.items[0].position).toEqual({ x: 0.1, y: 0.75 });
  const [box, , link] = pkg.annotations;
  expect(box.points[0].x).toBeCloseTo(0.2);
  expect(box.points[0].y).toBeCloseTo(0.9);
  expect(box.style).toEqual({ width: 3, opacity: 1, dash: "dashed" });
  expect(link).toMatchObject({ pageId: "P02", link: { kind: "page", pageId: "P01" } });
});

it("brings a device and a mark back to the same spot when the file is opened in Walkthru", async () => {
  const { bytes } = await writeWalkPackageZip(await walk());
  const { pages: [page] } = await parseImportKvjob(new Blob([bytes as Uint8Array<ArrayBuffer>]));
  expect(page.pins[0].position.x).toBeCloseTo(0.1);
  expect(page.pins[0].position.y).toBeCloseTo(0.75);
  const xs = page.marks[0].stroke.points.map((point) => point.xPct);
  const ys = page.marks[0].stroke.points.map((point) => point.yPct);
  expect([Math.min(...xs), Math.max(...xs)]).toEqual([expect.closeTo(0.1), expect.closeTo(0.3)]);
  expect([Math.min(...ys), Math.max(...ys)]).toEqual([expect.closeTo(0.2), expect.closeTo(0.6)]);
});

it("counts pins afresh and stacks marks as the walk shows them", async () => {
  const pin = (n: number, createdAt: number, stackOrder?: number) => mark(`pin-${n}`, stroke(ring(0.3, 0.3, 0.4, 0.4), {
    shape: { kind: "ellipse", fillColor: "#2f9e44" }, ...(stackOrder ? { stackOrder } : {}),
    counter: { seriesId: "s", createdAt, seriesStart: 1, displayNumber: 9, pointerAngle: 225 },
  }));
  const { pkg } = await open((await writeWalkPackageZip(await walk({ marks: [pin(1, 1, 5), pin(2, 2)] }))).bytes);
  expect(pkg.annotations.map(({ id, text }: { id: string; text: string }) => [id, text])).toEqual([["pin-2", "2"], ["pin-1", "1"]]);
});

it("keeps each page's scale and how each Category is drawn", async () => {
  const scale = { ptPerUnit: 9, unit: "ft" as const, label: `1/8" = 1'` };
  const look = { color: "#0891b2", fillColor: "#ffffff", glyph: "CA" };
  const spot = [at(0, 0), at(0, 0)];
  const { bytes } = await writeWalkPackageZip(await walk({
    marks: [mark("scale", stroke(spot, { opacity: 0, pageScale: scale }), 1)],
    categories: [{ id: "cam", name: "Camera", look }],
  }));
  const { pkg } = await open(bytes);
  expect(pkg.pages[0]).not.toHaveProperty("scale");
  // 1/8 inch on the paper for each real foot: 1 to 96.
  expect(pkg.pages[1].inPerRealIn).toBeCloseTo(1 / 96);
  const job = await parseImportKvjob(new Blob([bytes as Uint8Array<ArrayBuffer>]));
  expect(job.pages.map((page) => page.scale)).toEqual([undefined, scale]);
  expect(job.looks?.get("Camera")).toEqual(look);
});
