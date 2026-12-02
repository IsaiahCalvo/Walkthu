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
  download.mockImplementation(async (path: string) => ({ path, data: new Blob([pdfBytes as BlobPart]), error: null }));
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

// #607: the job file says what it left out in its notes, but nobody sees
// those until Plot opens it. The route names it in a header for the menu.
describe("Send to Plot names left-out photos and videos in a header", () => {
  it("says all when the photo list can't be read", async () => {
    tables.media_assets = { data: null, error: { message: "503 Service Unavailable" } };

    const response = await GET(new Request("http://localhost/x"), { params });

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Kvjob-Media-Left-Out")).toBe("all");
  });

  it("counts the photos or videos that could not be read", async () => {
    tables.media_assets = {
      data: [
        { id: "m1", node_id: "n1", kind: "photo", captured_at_ms: 1, storage_path: "u/w/m1.jpg" },
        { id: "m2", node_id: "n1", kind: "video", captured_at_ms: 2, storage_path: "u/w/m2.mp4" },
        { id: "m3", node_id: "n1", kind: "photo", captured_at_ms: 3, storage_path: "u/w/m3.jpg" },
      ],
      error: null,
    };
    download.mockImplementation(async (path: string) =>
      path === "u/w/a1.pdf" || path === "u/w/m1.jpg"
        ? { path, data: new Blob([pdfBytes as BlobPart]), error: null }
        : ({ path, data: null, error: { message: "Object not found" } } as never),
    );

    const response = await GET(new Request("http://localhost/x"), { params });

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Kvjob-Media-Left-Out")).toBe("2");
  });

  it("sends no header when every photo and video is in the file", async () => {
    tables.media_assets = {
      data: [{ id: "m1", node_id: "n1", kind: "photo", captured_at_ms: 1, storage_path: "u/w/m1.jpg" }],
      error: null,
    };

    const response = await GET(new Request("http://localhost/x"), { params });

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Kvjob-Media-Left-Out")).toBeNull();
  });
});
