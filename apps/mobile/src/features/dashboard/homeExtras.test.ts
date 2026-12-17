import { beforeEach, expect, it, vi } from "vitest";

// A query builder whose every step returns itself and which resolves to the
// answer the test set for its table.
const db = vi.hoisted(() => {
  const answers = new Map<string, unknown>();
  const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
  function builder(table: string) {
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "in", "is", "eq", "order", "not", "upsert", "delete"]) {
      chain[method] = (...args: unknown[]) => { calls.push({ table, method, args }); return chain; };
    }
    chain.then = (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => {
      const answer = answers.get(table);
      return answer instanceof Error ? Promise.reject(answer).then(resolve, reject) : Promise.resolve(answer ?? { data: [], error: null }).then(resolve, reject);
    };
    return chain;
  }
  return {
    answers, calls, builder,
    rpc: vi.fn(),
    info: vi.fn(),
  };
});
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => db.builder(table),
    schema: () => ({ from: (table: string) => db.builder("public." + table), rpc: (name: string) => db.builder("rpc." + name) }),
    rpc: db.rpc,
    storage: { from: () => ({ info: db.info }) },
  },
}));

import { deleteLabel, loadHomeExtras, markWalkthroughOpened, writeLabels } from "./homeExtras";

beforeEach(() => {
  db.answers.clear();
  db.calls.length = 0;
  vi.clearAllMocks();
});

it("reads labels, opens, dates, projects, pages and sizes for the listed documents", async () => {
  db.answers.set("walkthrough_labels", { data: [
    { walkthrough_id: "a", label: "fire" }, { walkthrough_id: "a", label: "Electrical" }, { walkthrough_id: "a", label: "Fire" },
  ] });
  db.answers.set("walkthrough_opens", { data: [{ walkthrough_id: "a", opened_at: "2026-12-14T12:00:00Z" }] });
  db.answers.set("walkthroughs", { data: [{ id: "a", created_at: "2026-11-01T00:00:00Z" }] });
  db.answers.set("floors", { data: [{ walkthrough_id: "a" }, { walkthrough_id: "a" }, { walkthrough_id: "b" }] });
  db.answers.set("public.project_walkthroughs", { data: [{ walkthrough_id: "a", project_id: "p1" }, { walkthrough_id: "a", project_id: "p2" }] });
  db.answers.set("rpc.plot_my_projects", { data: [{ project_id: "p1", name: "School" }, { project_id: "p2", name: "Annex" }] });
  db.answers.set("floor_assets", { data: [{ walkthrough_id: "a", storage_path: "x/1.pdf" }, { walkthrough_id: "a", storage_path: "x/2.png" }] });
  db.info.mockImplementation(async (path: string) => ({ data: { size: path.endsWith("pdf") ? 1000 : 500 }, error: null }));

  const extras = await loadHomeExtras(["a", "b", "a"]);
  expect(extras.labels.get("a")).toEqual(["Electrical", "fire"]);
  expect(extras.openedAt.get("a")).toBe("2026-12-14T12:00:00Z");
  expect(extras.createdAt.get("a")).toBe("2026-11-01T00:00:00Z");
  expect(extras.pages.get("a")).toBe(2);
  expect(extras.pages.get("b")).toBe(1);
  expect(extras.projects.get("a")).toEqual({ id: "p1", name: "School" });
  expect(extras.sizes.get("a")).toBe(1500);
  // Each id once, never another person's rows (row security keeps them to yours).
  expect(db.calls.find((call) => call.table === "walkthrough_labels" && call.method === "in")?.args).toEqual(["walkthrough_id", ["a", "b"]]);
});

it("leaves a part empty when its table isn't there yet, and the rest still comes", async () => {
  db.answers.set("walkthrough_labels", { data: null, error: { code: "42P01", message: "relation does not exist" } });
  db.answers.set("walkthrough_opens", new Error("offline"));
  db.answers.set("floors", { data: [{ walkthrough_id: "a" }] });
  const extras = await loadHomeExtras(["a"]);
  expect(extras.labels.size).toBe(0);
  expect(extras.openedAt.size).toBe(0);
  expect(extras.pages.get("a")).toBe(1);
});

it("writes your own label rows and says so when the write fails", async () => {
  await writeLabels([{ walkthrough_id: "a", label: "Fire" }]);
  expect(db.calls.find((call) => call.method === "upsert")?.args).toEqual([
    [{ walkthrough_id: "a", label: "Fire" }], { onConflict: "user_id,walkthrough_id,label", ignoreDuplicates: true },
  ]);
  db.answers.set("walkthrough_labels", { error: { message: "missing" } });
  await expect(deleteLabel("a", "Fire")).rejects.toBeTruthy();
});

it("stamps Last opened on the server's clock and shrugs off a database without it", async () => {
  db.rpc.mockResolvedValueOnce({ data: "2026-12-16T09:00:00Z", error: null });
  expect(await markWalkthroughOpened("a")).toBe("2026-12-16T09:00:00Z");
  expect(db.rpc).toHaveBeenCalledWith("mark_walkthrough_opened", { p_walkthrough_id: "a" });
  db.rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
  expect(await markWalkthroughOpened("a")).toBeNull();
  db.rpc.mockRejectedValueOnce(new Error("offline"));
  expect(await markWalkthroughOpened("a")).toBeNull();
});
