import { beforeEach, expect, it, vi } from "vitest";
import { planImageUri, planIsPhoto, planPageCount, savePlanPagesForOffline } from "./planImage";
import { pagesFor } from "./planPages";

const fs = vi.hoisted(() => ({
  files: new Map<string, string>(), list: vi.fn(), eq: vi.fn(), order: vi.fn(), active: vi.fn(), sign: vi.fn(), download: vi.fn(),
}));
vi.mock("expo-file-system/legacy", () => ({
  documentDirectory: "", FileSystemSessionType: { FOREGROUND: 1 },
  getInfoAsync: async (path: string) => ({ exists: fs.files.has(path) }),
  makeDirectoryAsync: vi.fn(),
  readAsStringAsync: async (path: string) => fs.files.get(path),
  writeAsStringAsync: async (path: string, body: string) => fs.files.set(path, body),
  readDirectoryAsync: async (path: string) => Array.from(fs.files.keys()).filter(name => name.startsWith(path)).map(name => name.slice(path.length)),
  moveAsync: async ({ from, to }: { from: string; to: string }) => {
    fs.files.set(to, fs.files.get(from)!);
    fs.files.delete(from);
  },
  deleteAsync: async (path: string) => fs.files.delete(path),
  downloadAsync: fs.download,
}));
vi.mock("@/lib/supabase", () => {
  const query = { select: () => query, eq: (key: string, value: string) => { fs.eq(key, value); return query; },
    is: () => query, order: (...args: unknown[]) => { fs.order(...args); return query; },
    maybeSingle: fs.active, limit: fs.list, range: fs.list };
  return { supabase: { from: () => query, storage: { from: () => ({ createSignedUrl: fs.sign }) } } };
});

const first = { id: "first", storage_path: "first.jpg", original_filename: "first-page.jpg", source_asset_id: "pdf" };
const third = { ...first, id: "third", storage_path: "3.jpg", original_filename: "page-3.jpg" };
const folder = "plans/f/";
beforeEach(() => {
  vi.resetAllMocks();
  fs.files.clear();
  fs.active.mockResolvedValue({ data: { active_asset_id: "pdf" } });
  fs.list.mockResolvedValue({ data: [third, first] });
  fs.sign.mockResolvedValue({ data: { signedUrl: "signed" } });
  fs.download.mockImplementation(async (_: string, path: string) => {
    fs.files.set(path, "pixels");
    return { status: 200 };
  });
});

it("fetches one page index for offline caching and shows missing intermediate pages in coverage", async () => {
  expect(await savePlanPagesForOffline("f")).toEqual({ cached: 2, total: 3 });
  expect(fs.list).toHaveBeenCalledTimes(1);
  expect(fs.download).toHaveBeenCalledTimes(2);
  fs.active.mockRejectedValue(new Error("offline"));
  expect(await planPageCount("f")).toBe(3);
  expect(await planImageUri("f", 1)).toBeNull();
  expect(await planImageUri("f", 2)).toBe(folder + "third.jpg");
});

it("recovers an older offline index without confusing an unindexed later JPG for page one", async () => {
  fs.active.mockRejectedValue(new Error("offline"));
  fs.files.set(folder + "pages.json", JSON.stringify([null, { page: "broken" }]));
  fs.files.set(folder + "last-good-pages.json", JSON.stringify([{ id: "third", storage_path: "3.jpg", page: 2 }]));
  fs.files.set(folder + "third.jpg", "pixels");
  expect(await planPageCount("f")).toBe(3);
  expect(await planImageUri("f", 0)).toBeNull();
  expect(await planImageUri("f", 2)).toBe(folder + "third.jpg");
});

it("keeps a single legacy first page usable without any manifest", async () => {
  fs.active.mockRejectedValue(new Error("offline"));
  fs.files.set(folder + "legacy.jpg", "pixels");
  expect(await planImageUri("f")).toBe(folder + "legacy.jpg");
});

it("keeps the last known page on a failed replacement download and retries without claiming it is current", async () => {
  fs.list.mockResolvedValue({ data: [first] });
  expect(await planImageUri("f")).toBe(folder + "first.jpg");
  fs.list.mockResolvedValue({ data: [{ ...first, id: "next" }] });
  fs.download.mockResolvedValueOnce({ status: 503 });
  expect(await savePlanPagesForOffline("f")).toEqual({ cached: 0, total: 1 });
  expect(fs.files.has(folder + "next.jpg.download")).toBe(false);
  expect(await planImageUri("f")).toBe(folder + "next.jpg");
  expect(await savePlanPagesForOffline("f")).toEqual({ cached: 1, total: 1 });
});

it("ignores oversized raster page numbers before the page grid can allocate them", () => {
  expect(pagesFor([first, { ...third, original_filename: "page-99999999999999999.jpg" }], "pdf")).toHaveLength(1);
});

it("uses the current PNG when old PDF previews still exist", async () => {
  fs.active.mockResolvedValueOnce({ data: { active_asset_id: "png" } })
    .mockResolvedValueOnce({ data: { id: "png", format: "png", storage_path: "new.png" } });
  expect(await planImageUri("f")).toBe(folder + "png.jpg");
  expect(fs.eq).toHaveBeenCalledWith("source_asset_id", "png");
  expect(fs.sign).toHaveBeenCalledWith("new.png", 600);
});

// KAL-951: Dark pages and Thin PDF lines change PDF pages only, as on the web.
it("knows a picture plan from a PDF, offline too", async () => {
  expect(await planIsPhoto("f")).toBe(false);
  fs.files.clear();
  fs.active.mockResolvedValueOnce({ data: { active_asset_id: "png" } })
    .mockResolvedValueOnce({ data: { id: "png", format: "png", storage_path: "new.png" } });
  expect(await planIsPhoto("f")).toBe(true);
  fs.active.mockRejectedValue(new Error("offline"));
  expect(await planIsPhoto("f")).toBe(true);
});

it("reads a picture plan from where a saved list's pictures sit when the list has no photo flag", async () => {
  fs.active.mockRejectedValue(new Error("offline"));
  expect(await planIsPhoto("f")).toBeNull();
  fs.files.set(folder + "pages.json", JSON.stringify([{ id: "png", storage_path: "o/w/source/png/v1/plan.png", page: 0 }]));
  expect(await planIsPhoto("f")).toBe(true);
  fs.files.set(folder + "pages.json", JSON.stringify([{ id: "r", storage_path: "o/w/raster/r/v1/first-page.jpg", page: 0 }]));
  expect(await planIsPhoto("f")).toBe(false);
});

function largePlan(count: number) {
  return Array.from({ length: count }, (_, i) => {
    const page = count - i;
    return page === 1 ? first : {
      ...first, id: "image-" + page, storage_path: page + ".jpg", original_filename: "page-" + page + ".jpg",
    };
  });
}

it("selects the current revision before fetching 801 pages with page one last", async () => {
  const current = largePlan(801);
  const old = largePlan(450).map(row => ({ ...row, id: "old-" + row.id, source_asset_id: "previous" }));
  fs.list.mockImplementation((start: number, end?: number) => {
    const rows = fs.eq.mock.calls.some(([k, v]) => k === "source_asset_id" && v === "pdf")
      ? current : [...old, ...current];
    return { data: end === undefined ? rows.slice(0, start) : rows.slice(start, end + 1), count: rows.length };
  });
  expect(await planPageCount("f")).toBe(801);
  expect(fs.list.mock.calls).toEqual([[0, 399], [400, 799], [800, 1199]]);
  expect(fs.order.mock.calls.slice(0, 2)).toEqual([["updated_at", { ascending: false }], ["id", { ascending: false }]]);
  fs.active.mockRejectedValue(new Error("index unavailable"));
  expect(await planImageUri("f", 0)).toBe(folder + "first.jpg");
  expect(await planImageUri("f", 800)).toBe(folder + "image-801.jpg");
  expect(fs.sign.mock.calls).toEqual([["first.jpg", 600], ["801.jpg", 600]]);
});

it("reads legacy floors when a lower server cap shortens a nonfinal batch", async () => {
  fs.active.mockResolvedValue({ data: { active_asset_id: null } });
  const rows = largePlan(250);
  fs.list.mockImplementation((start: number) => ({ data: rows.slice(start, start + 100), count: rows.length }));
  expect(await planPageCount("f")).toBe(250);
  expect(fs.list.mock.calls.map(([start]) => start)).toEqual([0, 100, 200]);
});

it.each(["error", "overlap", "empty"])("keeps the prior offline index on a later batch %s", async reason => {
  expect(await planPageCount("f")).toBe(3);
  const previous = fs.files.get(folder + "pages.json");
  const rows = largePlan(401).reverse();
  fs.list.mockResolvedValueOnce({ data: rows.slice(0, 400), count: rows.length })
    .mockResolvedValueOnce({ data: reason === "overlap" ? [rows[399]] : [], count: rows.length,
      error: reason === "error" ? new Error("interrupted") : null });
  expect(await planPageCount("f")).toBe(3);
  expect(fs.files.get(folder + "pages.json")).toBe(previous);
});
