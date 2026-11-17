import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const getCurrentUser = vi.fn(async (): Promise<{ id: string } | null> => ({ id: "user-1" }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => getCurrentUser() }));

const suiteOn = vi.fn(() => true);
vi.mock("@/lib/release-channel", () => ({ isWebFeatureOn: () => suiteOn() }));

type Result = { data: unknown; error: unknown };
const tables: Record<string, Result | ((columns: string) => Result)> = {};

/** A Supabase query that answers with its table's rows, whatever the filters. */
function query(table: string) {
  let columns = "";
  const answer = (): Result => {
    const entry = tables[table];
    return typeof entry === "function" ? entry(columns) : (entry ?? { data: [], error: null });
  };
  const chain: Record<string, unknown> = {
    select: (picked: string) => ((columns = picked), chain),
    eq: () => chain,
    is: () => chain,
    in: () => chain,
    order: () => chain,
    maybeSingle: async () => answer(),
    then: (resolve: (value: Result) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(answer()).then(resolve, reject),
  };
  return chain;
}

let pdfBytes: Uint8Array;
const download = vi.fn(async (path: string) => ({ path, data: new Blob([pdfBytes as BlobPart]), error: null }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: (table: string) => query(table),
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
  tables.page_locations = { data: [{ floor_id: "f1", page_index: 0, building: "Main", wing: null, floor_label: "1" }], error: null };
  // The library id column is missing: the Category still goes by its name.
  tables.node_types = (columns) => columns.includes("library_entry_id")
    ? { data: null, error: { message: "column node_types.library_entry_id does not exist" } }
    : { data: [{ id: "cam", name: "Camera" }], error: null };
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
    expect(zip.file("pages/P01.pdf")).not.toBeNull();
  });

  it("is not there without the suite flag", async () => {
    suiteOn.mockReturnValue(false);
    expect((await GET(new Request("http://localhost/x"), { params })).status).toBe(404);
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
