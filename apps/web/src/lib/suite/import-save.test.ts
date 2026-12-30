import JSZip from "jszip";
import { beforeEach, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { fewAtOnce, importLocalWalkthrough, leftOutSentence, markBatches, pagePlace } from "./import-walkthrough";
import { strokeFromMarkup } from "./import-marks";
import { broughtMarkId, broughtPage } from "./brought-media";
import { normalizeAnnotationMutation } from "@/lib/annotation-mutation";
import { noteToPlainText } from "@/lib/node-list-export";
import { writeWalkPackageZip } from "./walk-package-zip";

const mocks = vi.hoisted(() => ({
  insert: vi.fn(), update: vi.fn(), first: vi.fn(), next: vi.fn(), remove: vi.fn(),
  library: vi.fn(), media: vi.fn(), audio: vi.fn(), note: vi.fn(), walkNote: vi.fn(), marks: vi.fn(), rename: vi.fn(),
}));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    schema: () => ({ from: () => {
      const found: Record<string, unknown> = { insert: async () => ({ error: null }) };
      for (const step of ["select", "eq", "is"]) found[step] = () => found;
      found.then = (done: (value: unknown) => void) => done(mocks.library());
      return found;
    } }),
    from: (table: string) => ({
      insert: (rows: unknown) => mocks.insert(table, rows),
      update: (row: unknown) => { mocks.update(table, row); return { eq: async () => ({ error: null }) }; },
    }),
  }),
}));
vi.mock("@/lib/upload-flow", () => ({ uploadAndCreateWalkthrough: mocks.first, uploadFloorPlanToWalkthrough: mocks.next }));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({
  deleteWalkthroughsAction: mocks.remove, renameWalkthroughAction: mocks.rename,
}));
vi.mock("@/lib/pin-media", () => ({ uploadPinMedia: mocks.media }));
vi.mock("@/lib/pin-audio", async (load) => ({ ...await load<typeof import("@/lib/pin-audio")>(), uploadPinAudio: mocks.audio }));
vi.mock("@/app/actions/node-actions", () => ({ upsertNodeNotesAction: mocks.note, upsertWalkthroughNotesAction: mocks.walkNote }));
vi.mock("@/app/actions/annotation-actions", () => ({ mutateSavedAnnotationsAction: mocks.marks }));

const FLOOR = "20000000-0000-4000-8000-000000000001";
const WALK = "10000000-0000-4000-8000-000000000001";
const SUITE = "00000000-0000-4000-8000-000000000001";
const rowsOf = (table: string) => mocks.insert.mock.calls.filter(([name]) => name === table).flatMap(([, rows]) => rows);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.insert.mockResolvedValue({ error: null });
  mocks.library.mockReturnValue({ data: [], error: null });
  mocks.first.mockResolvedValue({ ok: true, walkthroughId: WALK, floorId: FLOOR });
  mocks.next.mockImplementation(async ({ levelIndex }) => ({ ok: true, floorId: `floor-${levelIndex}` }));
  mocks.remove.mockResolvedValue({ ok: true });
  for (const save of [mocks.media, mocks.audio, mocks.note, mocks.walkNote, mocks.marks, mocks.rename]) save.mockResolvedValue({ ok: true });
});

const point = (xPct: number, yPct: number) => ({ xPct, yPct });
const line = [point(0.1, 0.2), point(0.3, 0.4)];

/** A walk's own job file, as Walkthru writes it. */
async function walkPackage() {
  const plan = await PDFDocument.create();
  plan.addPage([600, 400]);
  const bytes = await plan.save();
  const asset = { id: "asset", format: "pdf", storage_path: "plan.pdf", width: null, height: null };
  const node = { floorId: "f1", pageIndex: 0, nodeTypeId: "camera", building: "Main", wing: "East", floorLabel: "1" };
  const { bytes: zip } = await writeWalkPackageZip({
    walk: { id: WALK, name: "School", note: "Ask for the key" },
    floors: [{ id: "f1", name: "First floor", level_index: 0, active_asset_id: "asset", floor_assets: [asset] }],
    pageOrder: null,
    nodes: [
      { ...node, id: "n1", title: "CAM-1", xPct: 0.25, yPct: 0.75, suiteDeviceId: SUITE, location: "Lobby", notes: ["Mount high", "Paint it"] },
      { ...node, id: "n2", title: "CAM-2", xPct: 0.5, yPct: 0.5, suiteDeviceId: null },
    ],
    categories: [{ id: "camera", name: "Camera" }],
    pageLocations: [{ floorId: "f1", pageIndex: 0, building: "Main", wing: "East", floorLabel: "1" }],
    media: [
      { id: "m1", nodeId: "n1", kind: "photo", capturedAtMs: 1, storagePath: "a/one.jpg" },
      { id: "m2", nodeId: "n1", kind: "video", capturedAtMs: 2, storagePath: "a/two.mp4" },
      { id: "m3", nodeId: "n1", kind: "audio", capturedAtMs: 3, storagePath: "a/three.webm" },
    ],
    marks: [{
      id: "a1", floor_id: "f1", page_index: 0, created_at: "2026-12-01T00:00:00Z", deleted_at: null,
      stroke: { points: line, geometry: { type: "centerline", segments: [line] }, color: "#1122cc", opacity: 1, widthPx: 2, shape: { kind: "line" } },
    }],
    download: async (path) => (path === "plan.pdf" ? bytes : new TextEncoder().encode(path)),
  });
  return new Blob([zip as Uint8Array<ArrayBuffer>]);
}

it("ties each imported Category to My library, so Survey matches it by its library id (KAL-1017)", async () => {
  mocks.library.mockReturnValue({ data: [{ id: "my-camera", name: "Camera" }], error: null });
  await importLocalWalkthrough(await walkPackage(), "user");
  expect(rowsOf("node_types")).toMatchObject([{ name: "Camera", library_entry_id: "my-camera" }]);
});

it("still imports when the library can't be read", async () => {
  mocks.library.mockReturnValue({ data: null, error: { message: "no" } });
  await expect(importLocalWalkthrough(await walkPackage(), "user")).resolves.toBe(WALK);
  expect(rowsOf("node_types")[0]).not.toHaveProperty("library_entry_id");
});

it("reads a walk's own job file back with every field (#743, #798)", async () => {
  const said = vi.fn();
  await expect(importLocalWalkthrough(await walkPackage(), "user", undefined, said)).resolves.toBe(WALK);
  expect(said).not.toHaveBeenCalled();
  expect(rowsOf("page_locations")).toEqual([
    { owner_id: "user", walkthrough_id: WALK, floor_id: FLOOR, page_index: 0, building: "Main", wing: "East", floor_label: "1" },
  ]);
  // The database copies the page's place onto each new node, so it has to be there first.
  const tables = mocks.insert.mock.calls.map(([table]) => table);
  expect(tables.indexOf("page_locations")).toBeLessThan(tables.indexOf("nodes"));
  const nodes = rowsOf("nodes") as { id: string }[];
  expect(nodes).toMatchObject([
    { title: "CAM-1", x_pct: 0.25, y_pct: 0.75, suite_device_id: SUITE, location: "Lobby", node_type_id: rowsOf("node_types")[0].id },
    { title: "CAM-2", x_pct: 0.5, y_pct: 0.5 },
  ]);
  expect(rowsOf("node_types")).toMatchObject([{ name: "Camera" }]);
  expect(mocks.note).toHaveBeenCalledOnce();
  expect(mocks.note.mock.calls[0][0].nodeId).toBe(nodes[0].id);
  expect(noteToPlainText(mocks.note.mock.calls[0][0])).toMatch(/^Mount high\s+Paint it$/);
  expect(noteToPlainText(mocks.walkNote.mock.calls[0][0])).toBe("Ask for the key");
  expect(mocks.media.mock.calls.map(([{ nodeId, file }]) => [nodeId, file.name, file.type])).toEqual([
    [nodes[0].id, "m1.jpg", "image/jpeg"], [nodes[0].id, "m2.mp4", "video/mp4"],
  ]);
  expect(mocks.audio.mock.calls.map(([{ nodeId, fileName, fileType }]) => [nodeId, fileName, fileType])).toEqual([
    [nodes[0].id, "m3.webm", "audio/webm"],
  ]);
  const saved = normalizeAnnotationMutation(mocks.marks.mock.calls[0][0]);
  expect(saved.ok && saved.value.operations).toMatchObject([
    { type: "create", floorId: FLOOR, pageIndex: 0, stroke: { points: line, color: "#1122cc", shape: { kind: "line" } } },
  ]);
});

it("makes new ids each time, so a second import can't touch the first (#743)", async () => {
  const blob = await walkPackage();
  await importLocalWalkthrough(blob, "user");
  // The server gives every new walk its own id.
  mocks.first.mockResolvedValue({ ok: true, walkthroughId: "10000000-0000-4000-8000-000000000002", floorId: FLOOR });
  await importLocalWalkthrough(blob, "user");
  const ids = [
    ...rowsOf("nodes").map(({ id }: { id: string }) => id),
    ...mocks.marks.mock.calls.flatMap(([{ mutationId, operations }]) => [mutationId, operations[0].annotationId]),
  ];
  expect(new Set(ids).size).toBe(ids.length);
});

it("keeps the walk and says what was left out when a photo, note or mark fails (#743)", async () => {
  mocks.media.mockResolvedValueOnce({ ok: false, reason: "no" });
  mocks.audio.mockRejectedValue(new Error("offline"));
  mocks.note.mockResolvedValue({ ok: false, reason: "no" });
  mocks.marks.mockRejectedValue(new Error("offline"));
  const said = vi.fn();
  await expect(importLocalWalkthrough(await walkPackage(), "user", undefined, said)).resolves.toBe(WALK);
  expect(said).toHaveBeenCalledExactlyOnceWith("The import left out 2 photos or recordings, 1 mark and 1 note.");
  expect(mocks.remove).not.toHaveBeenCalled();
});

it("gives a page its devices' place when they agree, and counts the ones that differ (#743)", () => {
  const pin = (place: object) => ({ tag: "", position: { x: 0, y: 0 }, media: [], ...place });
  expect(pagePlace({ place: { floor: "1", wing: "East" }, pins: [pin({ floor: "2" }), pin({ floor: "2" })] }))
    .toEqual({ place: { building: undefined, wing: "East", floor: "2" }, differ: 0 });
  expect(pagePlace({ place: { floor: "1" }, pins: [pin({ floor: "2" }), pin({})] })).toMatchObject({ place: { floor: "1" }, differ: 1 });
  expect(pagePlace({ place: { floor: "1" }, pins: [] })).toMatchObject({ place: { floor: "1" }, differ: 0 });
  expect(leftOutSentence({ pages: 0, media: 0, marks: 0, notes: 0, places: 2 }))
    .toBe("The import left out 2 devices’ own Building, Wing or Floor.");
});

it("splits many marks into saves the server takes (#743)", () => {
  const stroke = strokeFromMarkup({
    kind: "markup", pageId: "P1", shape: "pen",
    points: Array.from({ length: 5000 }, (_, step) => ({ x: step / 5000, y: Math.random() })),
  }, { width: 600, height: 400 })!;
  const operations = Array.from({ length: 5 }, () => ({
    type: "create" as const, annotationId: crypto.randomUUID(), floorId: FLOOR, pageIndex: 0, kind: "pen" as const, stroke,
  }));
  const batches = markBatches(operations);
  expect(batches.flat()).toEqual(operations);
  for (const batch of batches) {
    expect(normalizeAnnotationMutation({ walkthroughId: WALK, mutationId: crypto.randomUUID(), operations: batch }).ok).toBe(true);
  }
});

async function pagesPackage(count: number) {
  const plan = await PDFDocument.create();
  plan.addPage([600, 400]);
  const zip = new JSZip();
  zip.file("pages/plan.pdf", await plan.save());
  zip.file("package.json", JSON.stringify({
    format: "kalvoe.job", version: 1, sourceApp: "plot", job: { name: "School" },
    pages: Array.from({ length: count }, (_, index) => ({ pageId: `P${index}`, file: "pages/plan.pdf", title: `Sheet ${index}` })),
    items: Array.from({ length: count }, (_, index) => ({ pageId: `P${index}`, tag: `CAM-${index}`, position: { x: 0.5, y: 0.5 } })),
  }));
  return new Blob([await zip.generateAsync({ type: "arraybuffer" })]);
}

it("sends pages a few at once and keeps their order (#1007)", async () => {
  let busy = 0;
  let most = 0;
  mocks.next.mockImplementation(async ({ levelIndex }) => {
    busy += 1;
    most = Math.max(most, busy);
    // Later pages finish first.
    await new Promise((resolve) => setTimeout(resolve, 20 - levelIndex));
    busy -= 1;
    return { ok: true, floorId: `floor-${levelIndex}` };
  });
  await importLocalWalkthrough(await pagesPackage(13), "user");
  expect(most).toBe(4);
  expect(mocks.next.mock.calls.map(([{ levelIndex, floorName }]) => [levelIndex, floorName]))
    .toEqual(Array.from({ length: 12 }, (_, index) => [index + 1, `Sheet ${index + 1}`]));
  expect(rowsOf("nodes").map(({ title, floor_id }: { title: string; floor_id: string }) => [title, floor_id]))
    .toEqual(Array.from({ length: 13 }, (_, index) => [`CAM-${index}`, index ? `floor-${index}` : FLOOR]));
});

it("waits for the pages still going up before it takes a failed import back (#1007)", async () => {
  let busy = 0;
  mocks.next.mockImplementation(async ({ levelIndex }) => {
    busy += 1;
    await new Promise((resolve) => setTimeout(resolve, levelIndex === 2 ? 1 : 20));
    busy -= 1;
    return levelIndex === 2 ? { ok: false, reason: "Upload failed" } : { ok: true, floorId: `floor-${levelIndex}` };
  });
  mocks.remove.mockImplementation(async () => {
    expect(busy).toBe(0);
    return { ok: true };
  });
  await expect(importLocalWalkthrough(await pagesPackage(13), "user")).rejects.toThrow("Upload failed");
  expect(mocks.remove).toHaveBeenCalledExactlyOnceWith([WALK]);
  // Nothing new started after the failure.
  expect(mocks.next).toHaveBeenCalledTimes(4);
  expect(rowsOf("nodes")).toEqual([]);
});

it("gives results in order and none for an empty list (#1007)", async () => {
  await expect(fewAtOnce([], async () => 1)).resolves.toEqual([]);
  await expect(fewAtOnce([3, 2, 1], async (ms) => new Promise((resolve) => setTimeout(() => resolve(ms), ms)))).resolves.toEqual([3, 2, 1]);
});

it("refuses a page over 50 MB before anything is sent (#1078)", async () => {
  const blob = await pagesPackage(2);
  const size = vi.spyOn(File.prototype, "size", "get").mockReturnValue(51 * 1024 * 1024);
  await expect(importLocalWalkthrough(blob, "user")).rejects.toThrow("Sheet 0 is over 50 MB, the most Walkthru can take.");
  size.mockRestore();
  expect(mocks.first).not.toHaveBeenCalled();
});

it("keeps an import that is cut short plain to see, and says how far it has got (KAL-1017)", async () => {
  const said: string[] = [];
  await importLocalWalkthrough(await pagesPackage(6), "user", undefined, undefined, (words) => said.push(words));
  const names = mocks.rename.mock.calls.map(([{ name }]) => name as string);
  expect(names).toHaveLength(2);
  expect(names[0]).toBe(`${names[1]} (importing)`);
  // The real name comes after everything that can be lost on the way.
  expect(mocks.rename.mock.invocationCallOrder[1]).toBeGreaterThan(Math.max(...mocks.next.mock.invocationCallOrder, ...mocks.insert.mock.invocationCallOrder));
  expect(said[0]).toBe("Adding page 1 of 6…");
  expect(said).toContain("Adding page 6 of 6…");
  expect(said.at(-1)).toBe("Adding photos, notes and marks…");
});

it("keeps each photo's and mark's id from the job file, so the way back finds them (KAL-1055)", async () => {
  await importLocalWalkthrough(await walkPackage(), "user");
  expect(mocks.media.mock.calls.map(([{ fromMediaId }]) => fromMediaId)).toEqual(["m1", "m2"]);
  expect(mocks.audio.mock.calls.map(([{ fromMediaId }]) => fromMediaId)).toEqual(["m3"]);
  const saved = normalizeAnnotationMutation(mocks.marks.mock.calls[0][0]);
  expect(saved.ok && saved.value.operations).toMatchObject([{ annotationId: await broughtMarkId(WALK, "a1") }]);
});

it("keeps the page of the job each plan came from with its floor (KAL-1055)", async () => {
  const zip = await JSZip.loadAsync(await walkPackage());
  const pkg = JSON.parse(await zip.file("package.json")!.async("string"));
  const [page] = pkg.pages;
  pkg.pages.push({ ...page, pageId: "P02", title: "Second floor", source: { app: "walkthru", nativeId: "f2:0" } });
  zip.file("package.json", JSON.stringify(pkg));
  await importLocalWalkthrough(new Blob([await zip.generateAsync({ type: "arraybuffer" })]), "user");
  const from = (nativeId: string) => ({ app: "walkthru", jobId: WALK, nativeId });
  expect(mocks.update.mock.calls.filter(([name]) => name === "floors").map(([, row]) => broughtPage(row.client_id))).toEqual([from(page.source.nativeId)]);
  expect(mocks.next.mock.calls.map(([{ cameFrom }]) => cameFrom)).toEqual([from("f2:0")]);
});
