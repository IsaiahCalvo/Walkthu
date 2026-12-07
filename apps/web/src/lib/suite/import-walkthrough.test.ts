import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { beforeEach, expect, it, vi } from "vitest";
import { importSuiteWalkthrough } from "./import-walkthrough";
import { parseImportKvjob } from "./import-kvjob";

const mocks = vi.hoisted(() => ({
  download: vi.fn(), rpc: vi.fn(), insert: vi.fn(), update: vi.fn(),
  first: vi.fn(), second: vi.fn(), rename: vi.fn(), remove: vi.fn(), link: vi.fn(),
}));
vi.mock("./suite-transfer", async (load) => ({
  ...await load<typeof import("./suite-transfer")>(), downloadSuiteTransfer: mocks.download,
}));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    schema: () => ({ rpc: mocks.rpc }),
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
