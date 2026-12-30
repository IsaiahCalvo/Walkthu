import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { GET } from "./route";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn(async () => ({ id: "user-1" })) }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));

type Row = Record<string, unknown>;
/** Answers each table's reads with its rows, minus those a filter leaves out. */
function database(tables: Record<string, Row[]>) {
  const asked: string[] = [];
  const from = (table: string) => {
    asked.push(table);
    let rows = tables[table] ?? [];
    let page: [number, number] | null = null;
    const query: Record<string, unknown> = {};
    const same = () => query;
    Object.assign(query, {
      select: same, order: same, limit: same,
      eq: (column: string, value: unknown) => ((rows = column.includes(".") ? rows : rows.filter((row) => row[column] === value)), query),
      is: (column: string, value: unknown) => ((rows = column.includes(".") ? rows : rows.filter((row) => (row[column] ?? null) === value)), query),
      not: (column: string) => ((rows = rows.filter((row) => row[column] != null)), query),
      like: (column: string, like: string) => ((rows = rows.filter((row) => String(row[column]).startsWith(like.replace("%", "")))), query),
      range: (start: number, end: number) => ((page = [start, end]), query),
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (done: (answer: unknown) => unknown) => Promise.resolve({ data: page ? rows.slice(page[0], page[1] + 1) : rows, error: null }).then(done),
    });
    return query;
  };
  vi.mocked(createClient).mockResolvedValue({ from } as never);
  return asked;
}
const read = (query = "") => GET(new Request(`http://localhost/api/walkthroughs/w2/names${query}`), { params: Promise.resolve({ id: "w2" }) });
const cameFrom = 'job-page:["plot","j1","s1"]';

describe("a walk's names, for the copy kept on a device", () => {
  beforeEach(() => void vi.clearAllMocks());

  it("says which job page and photo a thing came from, and reads no Nodes for that", async () => {
    const asked = database({
      walkthroughs: [{ id: "w2" }],
      floors: [{ id: "f1", walkthrough_id: "w2", client_id: cameFrom }, { id: "f2", walkthrough_id: "w2", client_id: "own" }],
      media_assets: [{ id: "p1", walkthrough_id: "w2", client_id: "job:photo-1" }, { id: "p2", walkthrough_id: "w2", client_id: "own" }],
      node_types: [{ id: "camera", library_entry_id: "entry" }],
    });
    const answer = await read();
    expect(requireUser).toHaveBeenCalledOnce();
    expect(await answer.json()).toEqual({ names: {
      floors: { f1: { clientId: cameFrom } }, nodes: {}, marks: {}, media: { p1: "job:photo-1" }, categories: { camera: "entry" }, goneNodes: [],
    } });
    expect(asked).not.toContain("nodes");
    expect(asked).not.toContain("annotations");
  });

  it("names a duplicated walk's things as the first walk does, the deleted ones too", async () => {
    database({
      walkthroughs: [{ id: "w2", copied_from: "w1" }],
      floors: [{ id: "f2", walkthrough_id: "w2", client_id: "own", copied_from: "f1" }],
      annotations: [{ id: "m2", walkthrough_id: "w2", copied_from: "m1" }, { id: "m3", walkthrough_id: "w2" }],
      nodes: [
        { id: "a1", walkthrough_id: "w1", suite_device_id: "a1", created_at: "2026-01-01" },
        { id: "b1", walkthrough_id: "w1", suite_device_id: "b1", created_at: "2026-01-02", deleted_at: "2026-01-03" },
        { id: "a2", walkthrough_id: "w2", suite_device_id: "a1", created_at: "2026-02-01", copied_from: "a1" },
      ],
    });
    const { names } = await (await read()).json();
    expect(names).toMatchObject({
      copiedFrom: "w1", floors: { f2: { copiedFrom: "f1" } }, marks: { m2: "m1" }, nodes: { a2: { copiedFrom: "a1", createdAt: "2026-01-01" } },
      goneNodes: [{ id: "b1", suiteDeviceId: "b1", createdAt: "2026-01-02", deletedAt: "2026-01-03" }],
    });
    expect(Object.keys(names.nodes)).toEqual(["a2"]);
  });

  it("knows nothing of a walk the person can't see", async () => {
    database({});
    expect((await read()).status).toBe(404);
  });
});
