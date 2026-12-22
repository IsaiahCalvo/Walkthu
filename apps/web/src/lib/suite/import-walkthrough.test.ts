import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { importPlotWalkthrough, importSuiteWalkthrough } from "./import-walkthrough";
import { parseImportKvjob } from "./import-kvjob";

const mocks = vi.hoisted(() => ({
  download: vi.fn(), rpc: vi.fn(), invoke: vi.fn(), insert: vi.fn(), update: vi.fn(),
  first: vi.fn(), second: vi.fn(), rename: vi.fn(), remove: vi.fn(), link: vi.fn(),
}));
vi.mock("./suite-transfer", async (load) => ({
  ...await load<typeof import("./suite-transfer")>(), downloadSuiteTransfer: mocks.download,
}));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    schema: () => ({ rpc: mocks.rpc }),
    functions: { invoke: mocks.invoke },
    from: (table: string) => ({
      insert: (rows: unknown) => mocks.insert(table, rows),
      update: (rows: unknown) => ({ eq: (key: string, value: string) => mocks.update(table, rows, key, value) }),
    }),
  }),
}));
vi.mock("@/lib/upload-flow", () => ({
  uploadAndCreateWalkthrough: mocks.first, uploadFloorPlanToWalkthrough: mocks.second,
}));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({
  deleteWalkthroughsAction: mocks.remove, renameWalkthroughAction: mocks.rename,
}));
vi.mock("./project-client", () => ({ linkProjectWalk: mocks.link }));

const id = "00000000-0000-4000-8000-000000000001";

async function packageBlob(sourceApp: "survey" | "plot", path = "package.json") {
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 300]);
  pdf.addPage([350, 400]);
  const zip = new JSZip();
  zip.file("pages/plan.pdf", await pdf.save());
  zip.file(path, JSON.stringify({
    sourceApp, format: "kalvoe.job", version: 1, job: { name: "School" },
    pages: [
      { file: "pages/plan.pdf", title: "Site plan", pageId: "one", pageIndex: 0 },
      { file: "pages/plan.pdf", title: "Site plan", pageId: "two", pageIndex: 1 },
    ],
    items: [{
      pageId: "two", tag: "CAM-1", position: { x: 0.25, y: 0.8 },
      suiteId: id, library: { categoryName: "Camera" }, location: "Lobby",
    }],
  }));
  return new Blob([await zip.generateAsync({ type: "arraybuffer" })]);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({ data: true });
  mocks.insert.mockResolvedValue({ error: null });
  mocks.update.mockResolvedValue({ error: null });
  mocks.first.mockResolvedValue({ ok: true, walkthroughId: "walk", floorId: "first" });
  mocks.second.mockResolvedValue({ ok: true, walkthroughId: "walk", floorId: "second" });
  mocks.rename.mockResolvedValue({ ok: true });
  mocks.remove.mockResolvedValue({ ok: true });
  mocks.link.mockResolvedValue(undefined);
});

it.each(["survey", "plot"] as const)("splits a multipage %s PDF into editable floors and preserves node positions", async (source) => {
  const blob = await packageBlob(source, source === "plot" ? "manifest.json" : "package.json");
  const job = await parseImportKvjob(blob);
  expect(job.pages.map(({ title }) => title)).toEqual(["Site plan · Page 1", "Site plan · Page 2"]);
  const secondPdf = await PDFDocument.load(await job.pages[1].file.arrayBuffer());
  expect(secondPdf.getPageCount()).toBe(1);
  expect(secondPdf.getPage(0).getWidth()).toBe(350);

  mocks.download.mockResolvedValue({ blob });
  await expect(importSuiteWalkthrough(id, id, "signed-in-user")).resolves.toBe("walk");
  expect(mocks.first).toHaveBeenCalledOnce();
  expect(mocks.second).toHaveBeenCalledWith(expect.objectContaining({ levelIndex: 1, floorName: "Site plan · Page 2" }));
  expect(mocks.insert).toHaveBeenCalledWith("nodes", [expect.objectContaining({
    owner_id: "signed-in-user", floor_id: "second", page_index: 0, title: "CAM-1",
    x_pct: 0.25, y_pct: 0.8, suite_device_id: id, location: "Lobby",
  })]);
  expect(mocks.link).toHaveBeenCalledWith(id, "walk");
});

it("rolls the new walk back if an editable node cannot be saved", async () => {
  mocks.download.mockResolvedValue({ blob: await packageBlob("survey") });
  mocks.insert.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: "failure" } });
  await expect(importSuiteWalkthrough(id, id, "signed-in-user")).rejects.toThrow(/editable nodes/);
  expect(mocks.link).not.toHaveBeenCalled();
  expect(mocks.remove).toHaveBeenCalledWith(["walk"]);
});


afterEach(() => vi.unstubAllGlobals());

it("uses the signed Plot cloud file when there is no suite transfer, and imports the selected background PDF page", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 300]);
  pdf.addPage([350, 400]);
  const bytes = await pdf.save();
  const drawing = JSON.stringify({
    kind: "plot.plt", version: 2, project: { name: "School drawing" },
    files: { f1: Buffer.from(bytes).toString("base64") },
    sections: [{ sheets: [
      { name: "Cover", viewport: { underlay: null } },
      { id: "b02", name: "First floor", viewport: { underlay: {
        source: { kind: "pdf", mimeType: "application/pdf", bytesBase64: "plot-file:f1", page: 2 },
        placement: { xIn: 2, yIn: 1, widthIn: 20, heightIn: 10 },
      } } },
    ] }],
    stencil: { blocks: [{ id: "dome", categoryId: "camera" }, { id: "box", categoryId: null }], categories: [{ id: "camera", name: "Camera" }] },
    devices: [
      { id: "native-1", suiteId: id, name: "CAM-1", blockId: "dome", fields: { location: "Lobby" }, placement: { kind: "placed", sheetId: "b02", xIn: 7, yIn: 9 } },
      { id: "native-2", name: "BOX-1", blockId: "box", placement: { kind: "placed", sheetId: "b02", xIn: 40, yIn: 1 } },
      { id: "native-3", name: "OLD-1", blockId: "dome", status: "remove", placement: { kind: "placed", sheetId: "b02", xIn: 7, yIn: 9 } },
      { id: "native-4", name: "CAM-2", blockId: "dome", placement: { kind: "unplaced" } },
    ],
  });
  const jobs = { eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: { name: "School drawing" } }) };
  mocks.rpc.mockResolvedValueOnce({ data: true }).mockReturnValueOnce(jobs);
  const url = "http://localhost/job.plt?sig=example";
  mocks.invoke.mockResolvedValueOnce({ data: { stored: true, bytes: new Blob([drawing]).size, url } });
  const fetch = vi.fn(async () => new Response(drawing));
  vi.stubGlobal("fetch", fetch);

  const jobId = "00000000-0000-4000-8000-000000000002";
  await expect(importPlotWalkthrough(id, jobId, "signed-in-user")).resolves.toBe("walk");
  expect(jobs.eq.mock.calls).toEqual([["project_id", id], ["id", jobId]]);
  expect(mocks.invoke).toHaveBeenCalledWith("plot-job-file", { body: { op: "download", jobId } });
  expect(fetch).toHaveBeenCalledWith(url, { cache: "no-store", redirect: "error" });
  expect(mocks.download).not.toHaveBeenCalled();

  const { file } = mocks.first.mock.calls[0][0] as { file: File };
  const imported = await PDFDocument.load(await file.arrayBuffer());
  expect(imported.getPageCount()).toBe(1);
  expect(imported.getPage(0).getWidth()).toBe(350);
  // Its devices come along as nodes, placed on the plan page (#1004); a
  // removed or unplaced one stays behind, as in Plot's own export.
  expect(mocks.insert).toHaveBeenCalledWith("node_types", expect.objectContaining({ name: "Camera" }));
  expect(mocks.insert).toHaveBeenCalledWith("nodes", [
    expect.objectContaining({ title: "CAM-1", floor_id: "first", x_pct: 0.25, y_pct: 0.8, suite_device_id: id, location: "Lobby" }),
    expect.objectContaining({ title: "BOX-1", x_pct: 1, y_pct: 0, node_type_id: null, suite_device_id: null }),
  ]);
  expect(mocks.rename).toHaveBeenCalledWith({ walkthroughId: "walk", name: "School drawing" });
  expect(mocks.link).toHaveBeenCalledWith(id, "walk");
});
