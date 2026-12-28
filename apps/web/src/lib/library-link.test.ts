import { describe, expect, it } from "vitest";
import { linkCategoryToLibrary, withLibraryLinks } from "./library-link";

type Call = { schema: string; table: string; steps: [string, unknown[]][] };

function fakeDb(answers: { found?: unknown; made?: unknown; foundError?: unknown; updateError?: unknown }) {
  const calls: Call[] = [];
  const chain = (call: Call) => {
    const q: Record<string, unknown> = {};
    for (const step of ["select", "insert", "update", "eq", "is", "limit"]) {
      q[step] = (...args: unknown[]) => {
        call.steps.push([step, args]);
        return q;
      };
    }
    q.maybeSingle = async () => ({ data: answers.found ?? null, error: answers.foundError ?? null });
    q.single = async () => ({ data: answers.made ?? null, error: null });
    q.then = (ok: (v: { error: unknown }) => unknown) => Promise.resolve({ error: answers.updateError ?? null }).then(ok);
    return q;
  };
  const from = (schema: string) => (table: string) => {
    const call: Call = { schema, table, steps: [] };
    calls.push(call);
    return chain(call);
  };
  return { calls, client: { from: from("walkthru"), schema: (name: string) => ({ from: from(name) }) } };
}

describe("linkCategoryToLibrary", () => {
  it("reuses the person's own entry with the exact same name", async () => {
    const db = fakeDb({ found: { id: "lib-1" } });
    const id = await linkCategoryToLibrary(db.client as never, { nodeTypeId: "nt-1", name: " Camera ", userId: "u1" });
    expect(id).toBe("lib-1");
    expect(db.calls[0]).toMatchObject({ schema: "public", table: "library_entries" });
    expect(db.calls[0].steps).toContainEqual(["eq", ["name", "Camera"]]);
    expect(db.calls[0].steps).toContainEqual(["eq", ["scope", "mine"]]);
    expect(db.calls.some((c) => c.steps.some(([s]) => s === "insert"))).toBe(false);
    expect(db.calls[1]).toMatchObject({ schema: "walkthru", table: "node_types" });
    expect(db.calls[1].steps).toContainEqual(["update", [{ library_entry_id: "lib-1" }]]);
  });

  it("makes a My library entry when none matches", async () => {
    const db = fakeDb({ made: { id: "lib-2" } });
    expect(await linkCategoryToLibrary(db.client as never, { nodeTypeId: "nt-1", name: "Door", userId: "u1" })).toBe("lib-2");
    expect(db.calls[1].steps).toContainEqual([
      "insert",
      [{ id: expect.stringMatching(/^[0-9a-f-]{36}$/), kind: "category", scope: "mine", name: "Door", created_by: "u1" }],
    ]);
  });

  it("never blocks the Category when the library is not reachable", async () => {
    const db = fakeDb({ foundError: { message: "column does not exist" } });
    expect(await linkCategoryToLibrary(db.client as never, { nodeTypeId: "nt-1", name: "Door", userId: "u1" })).toBeNull();
    const failedUpdate = fakeDb({ found: { id: "lib-1" }, updateError: { message: "no column" } });
    expect(await linkCategoryToLibrary(failedUpdate.client as never, { nodeTypeId: "nt-1", name: "Door", userId: "u1" })).toBeNull();
  });
});

describe("withLibraryLinks", () => {
  const library = (rows: unknown[], insertError: unknown = null) => {
    const inserted: Record<string, unknown>[][] = [];
    const query: Record<string, unknown> = {};
    query.eq = query.is = () => query;
    query.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok);
    const table = {
      select: () => query,
      insert: async (made: Record<string, unknown>[]) => (inserted.push(made), { error: insertError }),
    };
    return { inserted, db: { schema: () => ({ from: () => table }) } };
  };

  it("ties copies to the entry of the same name and makes the missing ones once", async () => {
    const { db, inserted } = library([{ id: "lib-1", name: "Camera" }]);
    const rows = await withLibraryLinks(db, [{ id: "a", name: "Camera" }, { id: "b", name: "Door" }, { id: "c", name: "Door" }], "u1");
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject([{ kind: "category", scope: "mine", name: "Door", created_by: "u1" }]);
    const door = inserted[0][0].id;
    expect(door).toMatch(/^[0-9a-f-]{36}$/);
    expect(rows.map((row) => row.library_entry_id)).toEqual(["lib-1", door, door]);
  });

  it("still gives the copies back when the library refuses", async () => {
    const { db } = library([], { message: "no" });
    expect(await withLibraryLinks(db, [{ id: "a", name: "Door" }], "u1")).toEqual([{ id: "a", name: "Door" }]);
  });
});
