import { expect, it, vi } from "vitest";
import { countPages, knownPages, loadPageCounts } from "./page-counts";
import { MAX_SOURCE_PAGE_INDEX } from "@/lib/page-order";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [plan, file, old] = [uuid(1), uuid(2), uuid(3)];

function database(...answers: { data: unknown; error?: unknown }[]) {
  const asked: unknown[][] = [];
  return {
    asked,
    from: () => {
      const answer = answers.shift()!;
      const query: Record<string, unknown> = { then: (done: (value: unknown) => unknown) => Promise.resolve({ error: null, ...answer }).then(done) };
      for (const step of ["select", "in", "eq", "is", "like", "order", "range"]) query[step] = (...args: unknown[]) => { asked.push([step, ...args]); return query; };
      return query;
    },
  };
}
const read = (db: ReturnType<typeof database>, walks: unknown = []) =>
  loadPageCounts(db as never, ["w"], Promise.resolve({ data: walks }));
const floors = { data: [{ id: plan, walkthrough_id: "w", active_asset_id: file }] };

it("counts a two page PDF as 2 pages, from the pictures of its current file only", async () => {
  const db = database(floors, { data: [{ id: plan, pictures: [{ count: 1 }] }] });
  expect([...(await read(db))]).toEqual([["w", 2]]);
  expect(db.asked).toContainEqual(["in", "pictures.source_asset_id", [file]]);
});

it("adds added pages and leaves out deleted ones", async () => {
  const order = [
    { floorId: plan, assetId: file, pageIndex: 0, hidden: true },
    { floorId: plan, assetId: file, pageIndex: MAX_SOURCE_PAGE_INDEX + 1, sourcePageIndex: 1, blank: true },
    { floorId: plan, assetId: file, pageIndex: MAX_SOURCE_PAGE_INDEX + 2, sourcePageIndex: 1 },
    // From the file this plan had before.
    { floorId: plan, assetId: old, pageIndex: 1, hidden: true },
  ];
  const db = database(floors, { data: [{ id: plan, pictures: [{ count: 2 }] }] });
  expect((await read(db, [{ id: "w", page_order: order }])).get("w")).toBe(4);
  expect(countPages([], [])).toBe(0);
});

it("asks for many plans in parts, since their ids travel in the address (KAL-1048)", async () => {
  const many = Array.from({ length: 250 }, (_, n) => ({ id: uuid(1000 + n), walkthrough_id: "w", active_asset_id: uuid(5000 + n) }));
  const part = (from: number, to: number) => ({ data: many.slice(from, to).map(({ id }) => ({ id, pictures: [{ count: 1 }] })) });
  const db = database({ data: many }, part(0, 100), part(100, 200), part(200, 250));
  expect((await read(db)).get("w")).toBe(500);
  const lists = db.asked.filter(([step, column]) => step === "in" && column !== "walkthrough_id").map(([, , ids]) => (ids as string[]).length);
  expect(lists).toEqual([100, 100, 100, 100, 50, 50]);
});

it("says nothing when it can't be sure", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await read(database(floors, { data: null, error: { message: "no" } }))).size).toBe(0);
  // Pictures stop at page 100.
  expect((await read(database(floors, { data: [{ id: plan, pictures: [{ count: 99 }] }] }))).size).toBe(0);
});

it("doesn't call a file that was never opened one page long", () => {
  expect(knownPages(1, 1, false)).toBeUndefined();
  expect(knownPages(1, 1, true)).toBe(1);
  expect(knownPages(3, 1, false)).toBe(3);
  expect(knownPages(undefined, 1, true)).toBeUndefined();
  // A file made seconds ago: its other pages' pictures are still being saved.
  const now = Date.parse("2026-12-30T16:05:00Z");
  expect(knownPages(1, 1, true, "2026-12-30T16:04:58Z", now)).toBeUndefined();
  expect(knownPages(3, 1, true, "2026-12-30T16:04:58Z", now)).toBe(3);
  expect(knownPages(1, 1, true, "2026-12-30T16:03:00Z", now)).toBe(1);
});
