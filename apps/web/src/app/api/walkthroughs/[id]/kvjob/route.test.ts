import { query, type QueryFixtures } from "./query-fixture";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, OPTIONS } from "./route";

const getCurrentUser = vi.fn(async (): Promise<{ id: string } | null> => ({ id: "user-1" }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => getCurrentUser() }));

const suiteOn = vi.fn(() => true);
vi.mock("@/lib/release-channel", () => ({ isWebFeatureOn: () => suiteOn() }));

const tables: QueryFixtures = {};

let pdfBytes: Uint8Array;
const download = vi.fn(async (path: string) => ({ path, data: new Blob([pdfBytes as BlobPart]), error: null }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: (table: string) => query(tables, table),
    storage: { from: () => ({ download }) },
  })),
}));

const params = Promise.resolve({ id: "walk-1" });

beforeEach(async () => {
  vi.clearAllMocks();
  suiteOn.mockReturnValue(true);
  const doc = await PDFDocument.create();
  doc.addPage([1224, 792]);
  pdfBytes = await doc.save();
  tables.walkthroughs = { data: { id: "walk-1", name: "Collier NYC", address: null, page_order: null }, error: null };
  tables.floors = {
    data: [{ id: "f1", name: "Level 1", level_index: 0, active_asset_id: "a1", floor_assets: [
      { id: "a1", kind: "pdf", format: "pdf", storage_path: "u/w/a1.pdf", width: null, height: null, deleted_at: null },
    ] }],
    error: null,
  };
  tables.nodes = (columns) => columns.includes("suite_device_id")
    ? { data: [{ id: "n1", suite_device_id: "s1", building: null, wing: null, floor_label: "1", location: "Lobby" }], error: null }
    : { data: [
      { id: "n1", floor_id: "f1", node_type_id: "cam", title: "C-1-01", page_index: 0, x_pct: 0.25, y_pct: 0.5, updated_at: "", created_during_recording_id: null },
      { id: "n2", floor_id: "f1", node_type_id: null, title: "Plain", page_index: 0, x_pct: 0.5, y_pct: 0.5, updated_at: "", created_during_recording_id: null },
    ], error: null };
  tables.notes = {
    data: [
      { id: "note-1", node_id: "n1", text: "Active note", deleted_at: null },
      { id: "note-2", node_id: "n1", text: "Deleted note", deleted_at: "2026-12-01T00:00:00Z" },
      { id: "note-3", node_id: null, floor_id: null, text: "Walk note", deleted_at: null },
    ],
    error: null,
  };
  tables.page_locations = { data: [{ floor_id: "f1", page_index: 0, building: "Main", wing: null, floor_label: "1" }], error: null };
  // The library id column is missing: the Category still goes by its name.
  tables.node_types = (columns) => columns.includes("library_entry_id")
    ? { data: null, error: { message: "column node_types.library_entry_id does not exist" } }
    : { data: [{ id: "cam", name: "Camera" }], error: null };
});

it("matches only soft-deleted rows with not is null", async () => {
  const active = { id: "active", deleted_at: null };
  const deleted = { id: "deleted", deleted_at: "2026-12-01T00:00:00Z" };
  const fixtures = { notes: { data: [active, deleted], error: null } };
  const result = await query(fixtures, "notes").not("deleted_at", "is", null);
  expect(result.data).toEqual([deleted]);
  const activeNodeNotes = await query(tables, "notes")
    .is("deleted_at", null)
    .not("node_id", "is", null);
  expect(activeNodeNotes.data).toEqual([expect.objectContaining({ id: "note-1" })]);
});

describe("Send to Plot download", () => {
  it("returns the walk as a private .kvjob attachment", async () => {
    const response = await GET(new Request("http://localhost/x"), { params });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-disposition")).toContain('filename="Collier NYC.kvjob"');
    expect(download).toHaveBeenCalledWith("u/w/a1.pdf");
    const zip = await JSZip.loadAsync(new Uint8Array(await response.arrayBuffer()));
    const pkg = JSON.parse(await zip.file("package.json")!.async("string"));
    expect(pkg.sourceApp).toBe("walkthru");
    expect(pkg.pages).toEqual([expect.objectContaining({ pageId: "P01", building: "Main", floor: "1", widthPt: 1224 })]);
    expect(pkg.items).toEqual([
      expect.objectContaining({ suiteId: "s1", tag: "C-1-01", library: { categoryName: "Camera" }, location: "Lobby", position: { x: 0.25, y: 0.5 } }),
    ]);
    expect(pkg.items[0].notes).toEqual(["Active note"]);
    // The walk's own note rides on the job (KAL-960).
    expect(pkg.job.note).toBe("Walk note");
    expect(zip.file("pages/P01.pdf")).not.toBeNull();
  });

  it("exports active drawn marks with their saved IDs and page fractions", async () => {
    const mark = {
      id: "drawn-mark",
      floor_id: "f1",
      page_index: 0,
      created_at: "2026-12-01T00:00:00Z",
      deleted_at: null,
      stroke: {
        shape: { kind: "arrow" },
        color: "#112233",
        points: [{ xPct: 0.123456, yPct: 0.25 }, { xPct: 1, yPct: 0.75 }],
      },
    };
    tables.annotations = {
      data: [mark, { ...mark, id: "deleted-mark", deleted_at: mark.created_at }],
      error: null,
    };
    try {
      const response = await GET(new Request("http://localhost/x"), { params });
      expect(response.status).toBe(200);
      const zip = await JSZip.loadAsync(await response.arrayBuffer());
      const pkg = JSON.parse(await zip.file("package.json")!.async("string"));
      expect(pkg.annotations).toEqual([{
        kind: "markup", id: mark.id, pageId: "P01", shape: "arrow", color: "#112233",
        createdAt: mark.created_at, points: [{ x: 0.123456, y: 0.25 }, { x: 1, y: 0.75 }],
        style: { opacity: 1 },
      }]);
    } finally {
      delete tables.annotations;
    }
  });

  it("downloads on stable without the suite flag", async () => {
    suiteOn.mockReturnValue(false);
    expect((await GET(new Request("http://localhost/x"), { params })).status).toBe(200);
  });

  it("asks a signed-out person to sign in", async () => {
    getCurrentUser.mockResolvedValueOnce(null);
    expect((await GET(new Request("http://localhost/x"), { params })).status).toBe(401);
  });

  it("answers 404 for a walk the person can't see", async () => {
    tables.walkthroughs = { data: null, error: null };
    expect((await GET(new Request("http://localhost/x"), { params })).status).toBe(404);
  });

  it("answers 500 when the nodes can't be read", async () => {
    tables.nodes = { data: null, error: { message: "boom" } };
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnLog = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await GET(new Request("http://localhost/x"), { params })).status).toBe(500);
    errorLog.mockRestore();
    warnLog.mockRestore();
  });
});


it.each(["https://plot.kalvoe.com", "https://survey.kalvoe.com"])("allows the canonical origin %s", (origin) => {
  const response = OPTIONS(new Request("https://walkthru.kalvoe.com/api/walkthroughs/id/kvjob", {
    method: "OPTIONS", headers: { Origin: origin },
  }));
  expect(response.status).toBe(204);
  expect(response.headers.get("access-control-allow-origin")).toBe(origin);
  expect(response.headers.get("access-control-allow-headers")).toBe("Authorization");
});
