import JSZip from "jszip";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getWalkthroughDetails } from "@/lib/walkthroughs";
import { GET } from "./route";

const getCurrentUser = vi.fn(async (): Promise<{ id: string } | null> => ({ id: "user-1" }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: () => getCurrentUser(),
}));

vi.mock("@/lib/walkthroughs", () => ({
  getWalkthroughDetails: vi.fn(),
}));

const cueQuery = {
  select: vi.fn(() => cueQuery),
  eq: vi.fn(() => cueQuery),
  is: vi.fn(() => cueQuery),
  order: vi.fn(() => cueQuery),
  range: vi.fn(async (_from: number, _to: number) => ({
    data: [{ start_ms: 0, end_ms: 2_000, text: "Here it is." }],
    error: null,
  })),
};
const placeRows = {
  nodes: [{ id: "n1", suite_device_id: null, building: "Main", wing: "East", floor_label: "2", location: "Lobby" }],
  page_locations: [],
};
const from = vi.fn((table: string) => {
  if (!(table in placeRows)) return cueQuery;
  const query = {
    select: () => query, eq: () => query, is: () => query, order: () => query, range: () => query,
    then: (done: (value: unknown) => unknown) =>
      Promise.resolve({ data: placeRows[table as keyof typeof placeRows], error: null }).then(done),
  };
  return query;
});
vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({ from })),
}));

const getDetails = vi.mocked(getWalkthroughDetails);

const details = {
  id: "w1",
  name: "West Wing",
  floors: [{ id: "f1", name: "L1", level_index: 0, active_asset_id: null, floor_assets: [] }],
  nodes: [
    { id: "n1", floor_id: "f1", nodeTypeId: null, title: "Camera 1", pageIndex: 0, xPct: 0.5, yPct: 0.5, updated_at: "" },
  ],
  nodeTypes: [],
  nodeMedia: {},
  nodeAudio: {},
  nodeNotes: {},
  audioRanges: [
    { id: "r", recording_id: "rec", node_id: "n1", start_ms: 0, end_ms: 1_000, duration_ms: 1_000 },
  ],
  transcripts: [
    { id: "raw", recording_id: "rec", kind: "raw", storage_path: "", created_at: "" },
    { id: "clean", recording_id: "rec", kind: "cleaned", storage_path: "", created_at: "" },
  ],
  latestCompletedRecording: null,
};

describe("node list download", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(["csv", "xlsx"])("includes dialogue after the first 1,000 cues in %s", async (format) => {
    getDetails.mockResolvedValue({
      ...details,
      audioRanges: [{ ...details.audioRanges[0], start_ms: 1_000_000, end_ms: 1_001_000 }],
    } as never);
    cueQuery.range.mockResolvedValueOnce({
      data: Array.from({ length: 1_000 }, (_, i) => ({ start_ms: i * 1000, end_ms: (i + 1) * 1000, text: "Earlier." })),
      error: null,
    }).mockResolvedValueOnce({ data: [{ start_ms: 1_000_000, end_ms: 1_001_000, text: "Final room." }], error: null });
    const response = await GET(new Request(`http://localhost/x?format=${format}`), {
      params: Promise.resolve({ id: "w1" }),
    });
    expect(cueQuery.range.mock.calls).toEqual([[0, 999], [1_000, 1_999]]);
    const text = format === "csv" ? await response.text()
      : await (await JSZip.loadAsync(await response.arrayBuffer())).file("xl/worksheets/sheet1.xml")!.async("string");
    expect(text).toContain("Final room.");
    expect(text).not.toContain("Earlier.");
  });

  it("does not deliver a partial report when later cues fail", async () => {
    getDetails.mockResolvedValue(details as never);
    cueQuery.range.mockResolvedValueOnce({
      data: Array.from({ length: 1_000 }, () => ({ start_ms: 0, end_ms: 100, text: "Partial." })), error: null,
    }).mockRejectedValueOnce(new Error("Connection lost"));
    const result = await GET(new Request("http://localhost/x"), { params: Promise.resolve({ id: "w1" }) });
    expect(result.status).toBe(503);
    expect(result.headers.has("content-disposition")).toBe(false);
  });

  it("returns a private CSV attachment using the cleaned transcript", async () => {
    getDetails.mockResolvedValue(details as never);
    const response = await GET(new Request("http://localhost/x"), {
      params: Promise.resolve({ id: "w1" }),
    });
    expect(getDetails).toHaveBeenCalledWith("w1", { detailLevel: "full" });
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-disposition")).toContain("West Wing - nodes.csv");
    expect(from).toHaveBeenCalledWith("transcript_cues");
    expect(cueQuery.eq).toHaveBeenCalledWith("transcript_id", "clean");
    const text = await response.text();
    expect(text).toContain("Camera 1,,West Wing,1");
    expect(text).toContain("Here it is.");
  });

  it("returns an Excel attachment with the same authorized nodes and transcript", async () => {
    getDetails.mockResolvedValue(details as never);
    const response = await GET(new Request("http://localhost/x?format=xlsx"), {
      params: Promise.resolve({ id: "w1" }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(response.headers.get("content-disposition")).toContain("West Wing - nodes.xlsx");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const workbook = await JSZip.loadAsync(await response.arrayBuffer());
    const sheet = await workbook.file("xl/worksheets/sheet1.xml")!.async("string");
    expect(sheet).toContain("Camera 1");
    expect(sheet).toContain("Here it is.");
  });

  it("answers 404 for a walkthrough the user cannot see", async () => {
    getDetails.mockResolvedValue(null);
    const response = await GET(new Request("http://localhost/x"), {
      params: Promise.resolve({ id: "nope" }),
    });
    expect(response.status).toBe(404);
  });

  it("answers 401 instead of redirecting when signed out", async () => {
    getCurrentUser.mockResolvedValueOnce(null);
    const response = await GET(new Request("http://localhost/x"), {
      params: Promise.resolve({ id: "w1" }),
    });
    expect(response.status).toBe(401);
    expect(getDetails).not.toHaveBeenCalled();
  });

  it.each(["csv", "xlsx"])("fills Building, Wing, Floor and Location without the suite flag in %s (#1000)", async (format) => {
    getDetails.mockResolvedValue({ ...details, audioRanges: [] } as never);
    const response = await GET(new Request(`http://localhost/x?format=${format}`), {
      params: Promise.resolve({ id: "w1" }),
    });
    const text = format === "csv" ? await response.text()
      : (await (await JSZip.loadAsync(await response.arrayBuffer())).file("xl/worksheets/sheet1.xml")!.async("string"))
        .replace(/<\/c><c /g, ",<c ").replace(/<[^>]+>/g, "");
    expect(text).toContain("Main,East,2,Lobby");
  });
});
