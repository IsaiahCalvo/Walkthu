import JSZip from "jszip";
import { PDFDocument, degrees } from "pdf-lib";
import { expect, it } from "vitest";
import { parseImportKvjob } from "./import-kvjob";
import { strokeFromMarkup, type ImportMarkup } from "./import-marks";

const SUITE = "00000000-0000-4000-8000-000000000001";

async function pdfOf(...widths: number[]) {
  const pdf = await PDFDocument.create();
  for (const width of widths) pdf.addPage([width, 400]);
  return pdf.save();
}

async function job(files: Record<string, Uint8Array | string>, manifest: Record<string, unknown>) {
  const zip = new JSZip();
  for (const [path, bytes] of Object.entries(files)) zip.file(path, bytes);
  zip.file("package.json", JSON.stringify({
    format: "kalvoe.job", version: 1, sourceApp: "plot", job: { name: "School" }, ...manifest,
  }));
  return new Blob([await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" })]);
}

const widthOf = async (file: File) => (await PDFDocument.load(await file.arrayBuffer())).getPage(0).getWidth();
const item = (extra: Record<string, unknown>) => ({
  pageId: "P1", tag: "CAM-1", position: { x: 0.5, y: 0.5 }, suiteId: SUITE, library: { categoryName: "Camera" }, ...extra,
});

it("brings a Plot device's notes, place and photos (#743)", async () => {
  const { pages, leftOut } = await parseImportKvjob(await job({
    "pages/one.pdf": await pdfOf(200),
    "media/photo.jpg": new Uint8Array([1, 2, 3]),
    "media/clip.webm": new Uint8Array([4]),
  }, {
    pages: [{ pageId: "P1", file: "pages/one.pdf", title: "First floor", pageIndex: 0, building: "Main", wing: "East", floor: "1" }],
    items: [item({ building: "Annex", floor: "M1", location: "Lobby", notes: "Mount high", description: "Dome", checklist: { summary: "Done" }, mediaIds: ["m1"] })],
    media: [
      { mediaId: "m1", kind: "photo", file: "media/photo.jpg" },
      { mediaId: "m2", kind: "audio", file: "media/clip.webm", suiteId: SUITE },
    ],
  }));
  expect(leftOut).toEqual({ pages: 0, media: 0, marks: 0 });
  expect(pages[0].place).toEqual({ building: "Main", wing: "East", floor: "1" });
  const [pin] = pages[0].pins;
  expect(pin).toMatchObject({
    tag: "CAM-1", suiteId: SUITE, categoryName: "Camera", building: "Annex", floor: "M1", location: "Lobby",
    note: "Dome\n\nMount high\n\nChecklist: Done",
  });
  expect(pin.media.map(({ kind, file }) => [kind, file.name, file.type, file.size])).toEqual([
    ["photo", "photo.jpg", "image/jpeg", 3], ["audio", "clip.webm", "audio/webm", 1],
  ]);
});

it("counts what can't come across instead of refusing the job (#743)", async () => {
  const { pages, leftOut } = await parseImportKvjob(await job({
    "pages/one.pdf": await pdfOf(200), "pages/two.webp": new Uint8Array([1]), "secret.jpg": new Uint8Array([1]),
  }, {
    pages: [
      { pageId: "P1", file: "pages/one.pdf", title: "One" },
      { pageId: "P2", file: "pages/two.webp", title: "Two" },
    ],
    items: [item({ mediaIds: ["gone", "outside", "other"] }), item({ pageId: "P2", tag: "CAM-2" })],
    media: [
      { mediaId: "gone", kind: "photo", file: "media/gone.jpg" },
      { mediaId: "outside", kind: "photo", file: "media/../secret.jpg" },
      { mediaId: "other", kind: "document", file: "media/a.pdf" },
    ],
    annotations: [
      { kind: "markup", pageId: "P1", shape: "star", points: [{ x: 0, y: 0 }] },
      { kind: "markup", pageId: "P1", shape: "line", points: [{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.1 }] },
      { tag: "BOX-1", typeName: "Box", pageId: "P1", position: { x: 0.2, y: 0.3 } },
    ],
  }));
  expect(leftOut).toEqual({ pages: 1, media: 3, marks: 2 });
  expect(pages).toHaveLength(1);
  // A Plot device with no Category is a plain node, not a mark.
  expect(pages[0].pins.map(({ tag, categoryName }) => [tag, categoryName])).toEqual([["CAM-1", "Camera"], ["BOX-1", undefined]]);
  expect(pages[0].marks).toEqual([]);
});

it.each(["../pages/one.pdf", "pages/../one.pdf", "media/one.pdf", "pages//one.pdf"])("refuses a page outside pages/: %s", async (file) => {
  await expect(parseImportKvjob(await job({ "pages/one.pdf": await pdfOf(200) }, {
    pages: [{ pageId: "P1", file, title: "One" }],
  }))).rejects.toThrow(/job file is damaged/);
});

it("says a job file from a newer app is newer, not damaged (KAL-1017)", async () => {
  await expect(parseImportKvjob(await job({}, { version: 2 }))).rejects.toThrow(/newer version/);
});

it("reads an older package that counts pages across the job (#743)", async () => {
  const files = { "pages/a.pdf": await pdfOf(100), "pages/b.pdf": await pdfOf(200, 300) };
  const { pages } = await parseImportKvjob(await job(files, {
    pages: [
      { pageId: "P1", file: "pages/a.pdf", title: "A", pageIndex: 0 },
      { pageId: "P3", file: "pages/b.pdf", title: "B", pageIndex: 2 },
      { pageId: "P2", file: "pages/b.pdf", title: "B", pageIndex: 1 },
    ],
  }));
  expect(await Promise.all(pages.map(({ file }) => widthOf(file)))).toEqual([100, 300, 200]);
  // Pages picked out of a longer file keep their own numbers.
  const picked = await parseImportKvjob(await job(files, {
    pages: [{ pageId: "P1", file: "pages/b.pdf", title: "B", pageIndex: 1 }],
  }));
  expect(await widthOf(picked.pages[0].file)).toBe(300);
});

const PAGE = { width: 600, height: 400 };
const mark = (shape: ImportMarkup["shape"], points: number[][], text?: string): ImportMarkup =>
  ({ kind: "markup", pageId: "P1", shape, points: points.map(([x, y]) => ({ x, y })), text, color: "#1122cc" });

it.each([
  ["line", [[0.1, 0.1], [0.4, 0.4]], "line", 2],
  ["arrow", [[0.1, 0.1], [0.4, 0.4]], "arrow", 2],
  ["polyline", [[0.1, 0.1], [0.4, 0.4], [0.5, 0.2]], "polyline", 3],
  ["polygon", [[0.1, 0.1], [0.4, 0.4], [0.5, 0.2]], "polygon", 4],
  ["pen", [[0.1, 0.1], [0.4, 0.4], [0.5, 0.2]], undefined, 3],
  ["rectangle", [[0.4, 0.4], [0.1, 0.1]], "rect", 5],
  ["rectangle", [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4], [0.1, 0.4]], "rect", 5],
  ["ellipse", [[0.1, 0.1], [0.4, 0.4]], "ellipse", 33],
  ["cloud", [[0.1, 0.1], [0.4, 0.4]], "rect", 5],
] as const)("makes a Walkthru mark of a %s (#743)", (shape, points, kind, count) => {
  const stroke = strokeFromMarkup(mark(shape, points.map((p) => [...p])), PAGE);
  expect(stroke?.shape?.kind).toBe(kind);
  expect(stroke?.points).toHaveLength(count);
  expect(stroke?.color).toBe("#1122cc");
  expect(stroke?.lineStyle).toBe(shape === "cloud" ? "cloud" : undefined);
});

it("keeps the words and the spot of a text and a callout (#743)", () => {
  const text = strokeFromMarkup(mark("text", [[0.2, 0.3]], "Move this"), PAGE);
  expect(text?.text).toMatchObject({ kind: "text", value: "Move this" });
  expect(text?.points[0]).toEqual({ xPct: 0.2, yPct: 0.3 });
  const callout = strokeFromMarkup(mark("callout", [[0.1, 0.1], [0.2, 0.2], [0.3, 0.3]], "Here"), PAGE);
  expect(callout?.text?.kind).toBe("callout");
  expect(callout?.points[0]).toEqual({ xPct: 0.3, yPct: 0.3 });
  expect(callout?.geometry.type === "centerline" && callout.geometry.segments[1][0]).toEqual({ xPct: 0.1, yPct: 0.1 });
});

it("keeps a turned page's own turn, so its spots still fit (#743)", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 400]).setRotation(degrees(90));
  const { pages } = await parseImportKvjob(await job({ "pages/one.pdf": await pdf.save() }, {
    sourceApp: "walkthru", pages: [{ pageId: "P1", file: "pages/one.pdf", title: "One" }], items: [item({ position: { x: 0.1, y: 0.2 } })],
  }));
  expect((await PDFDocument.load(await pages[0].file.arrayBuffer())).getPage(0).getRotation().angle).toBe(90);
  expect(pages[0].pins[0].position).toEqual({ x: 0.1, y: 0.2 });
});

it("names the page that is over 50 MB, and leaves out a photo that is (#1078)", async () => {
  const big = new Uint8Array(50 * 1024 * 1024 + 1);
  await expect(parseImportKvjob(await job({ "pages/one.pdf": big }, {
    pages: [{ pageId: "P1", file: "pages/one.pdf", title: "First floor" }],
  }))).rejects.toThrow("First floor is over 50 MB, the most Walkthru can take.");
  const { pages, leftOut } = await parseImportKvjob(await job({ "pages/one.pdf": await pdfOf(200), "media/a.mp4": big }, {
    pages: [{ pageId: "P1", file: "pages/one.pdf", title: "First floor" }],
    items: [item({ mediaIds: ["m1"] })], media: [{ mediaId: "m1", kind: "video", file: "media/a.mp4" }],
  }));
  expect(pages[0].pins[0].media).toEqual([]);
  expect(leftOut.media).toBe(1);
}, 30_000);

it("remembers which page of the job each plan is (KAL-1055)", async () => {
  const pages = [
    { pageId: "P1", file: "pages/one.pdf", title: "First floor", pageIndex: 0, source: { app: "plot", nativeId: "sheet-1" } },
    { pageId: "P2", file: "pages/one.pdf", title: "Second floor", pageIndex: 1 },
  ];
  const files = { "pages/one.pdf": await pdfOf(200, 300) };
  const read = await parseImportKvjob(await job(files, { job: { name: "School", suiteJobId: "job-1" }, pages, items: [] }));
  expect(read.pages.map((page) => page.cameFrom)).toEqual([{ app: "plot", jobId: "job-1", nativeId: "sheet-1" }, undefined]);
  // A job file with no id of its own can't be named.
  const nameless = await parseImportKvjob(await job(files, { pages, items: [] }));
  expect(nameless.pages.map((page) => page.cameFrom)).toEqual([undefined, undefined]);
});
