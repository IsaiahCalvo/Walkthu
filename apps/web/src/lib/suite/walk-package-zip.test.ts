import JSZip from "jszip";
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, degrees } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { PageOrderReference } from "@/lib/page-order";
import { ownerLockedPdf, passwordPdf } from "@/test/owner-locked-pdf";
import { broughtPageClientId } from "./brought-media";
import { writeWalkPackageZip, type WalkPackageZipInput } from "./walk-package-zip";

// A 1x1 PNG.
const PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0),
);
const ASSET_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

async function twoPagePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([1224, 792]);
  const second = doc.addPage([792, 612]);
  second.setRotation(degrees(90));
  return doc.save();
}

async function input(overrides: Partial<WalkPackageZipInput> = {}): Promise<WalkPackageZipInput> {
  const files: Record<string, Uint8Array> = {
    "w/a.pdf": await twoPagePdf(),
    "w/b.png": PNG,
    "w/c.heic": new Uint8Array([1, 2, 3]),
  };
  return {
    walk: { id: "walk-1", name: "Collier NYC" },
    floors: [
      { id: "f2", name: "Roof", level_index: 2, active_asset_id: "c", floor_assets: [{ id: "c", format: "heic", storage_path: "w/c.heic", width: 400, height: 300 }] },
      { id: "f1", name: "Level 1", level_index: 0, active_asset_id: ASSET_A, floor_assets: [
        { id: "old", format: "pdf", storage_path: "w/old.pdf", width: null, height: null },
        { id: ASSET_A, format: "pdf", storage_path: "w/a.pdf", width: null, height: null },
      ] },
      { id: "f3", name: "Site", level_index: 1, active_asset_id: "b", floor_assets: [{ id: "b", format: "png", storage_path: "w/b.png", width: 1, height: 1 }] },
      { id: "f4", name: "Empty", level_index: 3, active_asset_id: null, floor_assets: [] },
    ],
    pageOrder: null,
    nodes: [
      { id: "n1", floorId: "f1", nodeTypeId: "cam", title: "C-1", pageIndex: 1, xPct: 0.1, yPct: 0.2, suiteDeviceId: "s1" },
      { id: "n2", floorId: "f3", nodeTypeId: "cam", title: "C-2", pageIndex: 0, xPct: 0.5, yPct: 0.5, suiteDeviceId: "s2" },
    ],
    categories: [{ id: "cam", name: "Camera" }],
    pageLocations: [],
    download: async (path) => files[path] ?? null,
    exportedAt: "2026-11-17T12:00:00.000Z",
    ...overrides,
  };
}

async function open(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const pkg = JSON.parse(await zip.file("package.json")!.async("string"));
  const library = JSON.parse(await zip.file("library.json")!.async("string"));
  return { zip, pkg, library };
}

describe("writeWalkPackageZip", () => {
  it("writes package.json, library.json and one file a page, floors in level order", async () => {
    const { zip, pkg, library } = await open((await writeWalkPackageZip(await input())).bytes);
    expect(Object.keys(zip.files).sort()).toEqual([
      "library.json", "package.json", "pages/P01.pdf", "pages/P02.pdf", "pages/P03.pdf", "pages/P04.heic",
    ]);
    expect(pkg.pages.map((p: { title: string; widthPt: number; heightPt: number }) => [p.title, p.widthPt, p.heightPt])).toEqual([
      ["Level 1, page 1", 1224, 792],
      ["Level 1, page 2", 792, 612],
      ["Site", 0.75, 0.75],
      ["Roof", 400, 300],
    ]);
    expect(pkg.items.map((i: { tag: string; pageId: string }) => [i.tag, i.pageId])).toEqual([["C-1", "P02"], ["C-2", "P03"]]);
    expect(library).toEqual([{ entryId: "walkthru-category:Camera", kind: "category", name: "Camera", scope: "mine" }]);
    // Each page file is one page, and keeps the PDF's own turn.
    const second = await PDFDocument.load(await zip.file("pages/P02.pdf")!.async("uint8array"));
    expect(second.getPageCount()).toBe(1);
    expect(second.getPage(0).getRotation().angle).toBe(90);
    expect(pkg.notes).toEqual([
      'P03 ("Site") is a PNG picture, not a PDF. It is saved here as a one-page PDF the size of the picture (three quarters of a point to a pixel, as Walkthru shows it).',
      'P04 ("Roof") is a HEIC picture, not a PDF. It is saved as it is: pages/P04.heic.',
    ]);
  });

  it("names the page of the job a plan came from, but not once its file has more pages (KAL-1055)", async () => {
    const from = { app: "plot", jobId: "job-1", nativeId: "sheet-1", part: "plan" } as const;
    const base = await input();
    const floors = base.floors.map((floor) => ({ ...floor, client_id: broughtPageClientId(from) }));
    const { pkg } = await open((await writeWalkPackageZip({ ...base, floors })).bytes);
    expect(pkg.pages.map((page: { title: string; cameFrom?: unknown }) => [page.title, page.cameFrom])).toEqual([
      ["Level 1, page 1", undefined], ["Level 1, page 2", undefined], ["Site", from], ["Roof", from],
    ]);
  });

  it("sends a page of a linked set without the pages it links to (KAL-1055)", async () => {
    const set = await PDFDocument.create();
    const sheets = [0, 1, 2].map(() => set.addPage([612, 396]));
    const font = await set.embedFont("Helvetica");
    sheets.forEach((page, i) => page.drawText(`Sheet ${i}`, { font }));
    for (const page of sheets) {
      page.node.set(PDFName.of("Annots"), set.context.obj(sheets.filter((other) => other !== page).map((other) =>
        set.context.register(set.context.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 0, 9, 9], Dest: [other.ref, "Fit"] })))));
    }
    const bytes = await set.save();
    const out = await writeWalkPackageZip(await input({ download: async (path) => (path === "w/a.pdf" ? bytes : null) }));
    const { zip, pkg } = await open(out.bytes);
    expect(pkg.pages).toHaveLength(3);
    for (const page of pkg.pages) {
      const alone = await PDFDocument.load(await zip.file(page.file)!.async("uint8array"));
      const drawings = alone.context.enumerateIndirectObjects().filter(([, one]) => one instanceof PDFRawStream && !one.dict.has(PDFName.of("Type")));
      expect(drawings).toHaveLength(1);
    }
  });

  it("names a duplicated walk's pages and walk after the first one (KAL-1055)", async () => {
    const base = await input();
    const floors = base.floors.map((floor) => (floor.id === "f3" ? floor : { ...floor, copied_from: `first-${floor.id}` }));
    const { pkg } = await open((await writeWalkPackageZip({ ...base, floors, walk: { ...base.walk, copiedFrom: "walk-0" } })).bytes);
    expect(pkg.job.copiedFrom).toBe("walk-0");
    expect(pkg.pages.map((page: { source: { nativeId: string } }) => page.source.nativeId)).toEqual([
      "first-f1:0", "first-f1:1", "f3:0", "first-f2:0",
    ]);
    expect("copiedFrom" in (await open((await writeWalkPackageZip(base)).bytes)).pkg.job).toBe(false);
  });

  it("follows the page order: moved, deleted, turned, copied and blank pages", async () => {
    const order: PageOrderReference[] = [
      { floorId: "f1", assetId: ASSET_A, pageIndex: 1_000_002, sourcePageIndex: 0, blank: true, widthPt: 612, heightPt: 792 },
      { floorId: "f1", assetId: ASSET_A, pageIndex: 1, rotation: 90 },
      { floorId: "f1", assetId: ASSET_A, pageIndex: 1_000_001, sourcePageIndex: 0 },
      { floorId: "f1", assetId: ASSET_A, pageIndex: 0, hidden: true },
    ];
    const nodes = [
      { id: "n1", floorId: "f1", nodeTypeId: "cam", title: "On copy", pageIndex: 1_000_001, xPct: 0.1, yPct: 0.2 },
      { id: "n2", floorId: "f1", nodeTypeId: "cam", title: "On deleted", pageIndex: 0, xPct: 0.5, yPct: 0.5 },
    ];
    const result = await writeWalkPackageZip(await input({ pageOrder: order, nodes }));
    const { zip, pkg } = await open(result.bytes);
    expect(pkg.pages.slice(0, 3).map((p: { title: string; widthPt: number; source: { nativeId: string } }) => [p.source.nativeId, p.widthPt])).toEqual([
      ["f1:1000002", 612],
      ["f1:1", 792],
      ["f1:1000001", 1224],
    ]);
    expect(pkg.items).toEqual([expect.objectContaining({ tag: "On copy", pageId: "P03", suiteId: "n1" })]);
    expect(result.left).toEqual({ plainNodes: 0, noPage: 1, covered: 0, plans: 0 });
    const turned = await PDFDocument.load(await zip.file("pages/P02.pdf")!.async("uint8array"));
    expect(turned.getPage(0).getRotation().angle).toBe(180);
  });

  it("makes a blank page the shape its neighbour shows: turned, and cut", async () => {
    const doc = await PDFDocument.load(await twoPagePdf());
    doc.getPage(0).setCropBox(100, 50, 400, 300);
    const bytes = await doc.save();
    const base = await input();
    const { zip, pkg } = await open((await writeWalkPackageZip({
      ...base,
      download: async (path) => (path === "w/a.pdf" ? bytes : base.download(path)),
      pageOrder: [
        { floorId: "f1", assetId: ASSET_A, pageIndex: 0 },
        { floorId: "f1", assetId: ASSET_A, pageIndex: 1_000_001, sourcePageIndex: 0, blank: true },
        { floorId: "f1", assetId: ASSET_A, pageIndex: 1 },
        { floorId: "f1", assetId: ASSET_A, pageIndex: 1_000_002, sourcePageIndex: 1, blank: true },
      ],
    })).bytes);
    const pages = pkg.pages as { file: string; widthPt: number; heightPt: number }[];
    expect(pages.slice(0, 4).map(({ widthPt, heightPt }) => [widthPt, heightPt])).toEqual([[400, 300], [400, 300], [792, 612], [612, 792]]);
    const blank = await PDFDocument.load(await zip.file(pages[3]!.file)!.async("uint8array"));
    expect(blank.getPage(0).getSize()).toEqual({ width: 612, height: 792 });
  });

  it("leaves marks on a hidden layer out and says how many, but keeps a hidden redaction", async () => {
    const point = (xPct: number, yPct: number) => ({ xPct, yPct });
    const line = [point(0.1, 0.1), point(0.4, 0.4)];
    const mark = (id: string, layerId: string | undefined, extra: object = {}) => ({
      id, floor_id: "f1", page_index: 0, kind: "pen", created_at: "2026-12-24T00:00:00Z", deleted_at: null,
      stroke: { points: line, geometry: { type: "centerline", segments: [line] }, color: "#112233", opacity: 1, widthPx: 4, layerId, ...extra },
    }) as unknown as NonNullable<WalkPackageZipInput["marks"]>[number];
    const box = [point(0.1, 0.1), point(0.3, 0.1), point(0.1, 0.2), point(0.3, 0.2)];
    const redaction = { textMarkup: { kind: "redact", text: "", quads: [box] } };
    const layers = { layers: [{ id: "default", name: "Layer 1", visible: true }, { id: "l2", name: "Private", visible: false }], pdfOpacity: 1 };
    const shown = await writeWalkPackageZip(await input({ marks: [mark("m1", undefined), mark("m2", "l2")], layers }));
    expect(shown.package.notes).toContain("1 mark is on a hidden layer, so it is left out.");
    expect(JSON.stringify(shown.package)).toContain("m1");
    expect(JSON.stringify(shown.package)).not.toContain("m2");
    const cut = await writeWalkPackageZip(await input({ marks: [mark("r", "l2", redaction)], layers, listRedactions: true }));
    expect(cut.toCut).toBe(1);
  });

  it("sends a plan its maker locked against changes, never as scrambled pages", async () => {
    const base = await input();
    const result = await writeWalkPackageZip({ ...base, download: async (path) => (path === "w/a.pdf" ? ownerLockedPdf() : base.download(path)) });
    expect(result.left.plans).toBe(0);
    expect(result.package.pages[0]).toMatchObject({ widthPt: 400, heightPt: 300 });
    const { zip } = await open(result.bytes);
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const doc = await pdfjs.getDocument({ data: await zip.file(result.package.pages[0]!.file)!.async("uint8array"), verbosity: 0 }).promise;
    const { items } = await (await doc.getPage(1)).getTextContent();
    expect(items.map((item) => ("str" in item ? item.str : "")).join("")).toBe("LOBBY");
  });

  it("leaves out and counts a plan that needs a password to open", async () => {
    const base = await input();
    const result = await writeWalkPackageZip({ ...base, download: async (path) => (path === "w/a.pdf" ? passwordPdf() : base.download(path)) });
    expect(result.left.plans).toBe(1);
    expect(result.package.pages).toHaveLength(2);
  });

  it("carries what was typed into a PDF's form fields", async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 400]);
    doc.getForm().createTextField("name").addToPage(page, { x: 20, y: 340, width: 200, height: 20 });
    const file = await doc.save();
    const read = await PDFDocument.load(file);
    const field = read.getForm().getTextField("name").acroField.getWidgets()[0]!;
    const formValues = [
      { assetId: ASSET_A, fieldId: `${read.context.getObjectRef(field.dict)!.objectNumber}R`, fieldName: "name", fieldType: "Tx", value: "Ana Ruiz" },
    ];
    const { zip } = await open((await writeWalkPackageZip(await input({ formValues, download: async () => file }))).bytes);
    const out = await PDFDocument.load(await zip.file("pages/P01.pdf")!.async("uint8array"));
    const widget = out.getPage(0).node.Annots()!.lookup(0, PDFDict);
    const filled = widget.lookupMaybe(PDFName.of("Parent"), PDFDict) ?? widget;
    expect(filled.lookup(PDFName.of("V"), PDFHexString).decodeText()).toBe("Ana Ruiz");
  });

  it("still writes the package when a drawing can't be read", async () => {
    const { pkg } = await open((await writeWalkPackageZip(await input({ download: async () => null }))).bytes);
    expect(pkg.pages).toEqual([]);
    expect(pkg.notes).toContain('The drawing for "Level 1" is locked or could not be read, so its pages are left out.');
  });

  it("names a renamed walk's pages after the walk when it has one plan (#376)", async () => {
    const one = (await input()).floors.filter((floor) => floor.id === "f1")
      .map((floor) => ({ ...floor, name: "Collier-NYC-plan" }));
    const { pkg } = await open((await writeWalkPackageZip(await input({
      walk: { id: "walk-1", name: "Collier NYC lobby" },
      floors: one,
      nodes: [],
    }))).bytes);
    expect(pkg.pages.map((p: { title: string }) => p.title)).toEqual(["Collier NYC lobby, page 1", "Collier NYC lobby, page 2"]);
  });
});
