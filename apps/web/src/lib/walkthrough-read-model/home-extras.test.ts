import { describe, expect, it, vi } from "vitest";
import { loadHomeExtras } from "./home-extras";

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => {
    throw new Error("not configured");
  },
}));

type Answer = { data: unknown; error: unknown };

/** A query that answers once it is awaited, whatever filters were chained. */
function query(answer: Answer) {
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "in", "eq", "is", "order"]) chain[name] = vi.fn(() => chain);
  chain.then = (resolve: (value: Answer) => unknown, reject: (error: unknown) => unknown) =>
    Promise.resolve(answer).then(resolve, reject);
  return chain;
}

function client(tables: Record<string, Answer>, projects: Answer = { data: [], error: null }) {
  const from = vi.fn((table: string) => query(tables[table] ?? { data: null, error: { message: "missing" } }));
  return {
    from,
    schema: vi.fn(() => ({ from, rpc: vi.fn(() => query(projects)) })),
  };
}

describe("Home's list extras (KAL-907)", () => {
  it("reads which projects the documents are in once for the Project column and Shared by me", async () => {
    const supabase = client(
      {
        project_walkthroughs: { data: [{ walkthrough_id: "w1", project_id: "p1" }], error: null },
        project_collaborators: {
          data: [
            { project_id: "p1", user_id: "me", status: "active" },
            { project_id: "p1", user_id: "teammate", status: "active" },
          ],
          error: null,
        },
      },
      { data: [{ project_id: "p1", name: "School" }], error: null },
    );
    const extras = await loadHomeExtras(supabase as never, ["w1"], async () => new Map(), new Map([["w1", "me"]]));
    expect(extras.projects.get("w1")).toEqual({ id: "p1", name: "School" });
    expect([...extras.sharedByMe]).toEqual(["w1"]);
    expect(supabase.from.mock.calls.filter(([table]) => table === "project_walkthroughs")).toHaveLength(1);
  });

  it("reads each document's created date, first project and plan files' size", async () => {
    const supabase = client(
      {
        walkthroughs: { data: [{ id: "w1", created_at: "2026-12-01T00:00:00Z" }], error: null },
        project_walkthroughs: {
          data: [
            { walkthrough_id: "w1", project_id: "p1" },
            { walkthrough_id: "w1", project_id: "p2" },
            { walkthrough_id: "w2", project_id: "p3" },
          ],
          error: null,
        },
        floor_assets: {
          data: [
            { walkthrough_id: "w1", storage_path: "o/w1/a.pdf" },
            { walkthrough_id: "w1", storage_path: "o/w1/b.pdf" },
            { walkthrough_id: "w2", storage_path: "o/w2/c.png" },
          ],
          error: null,
        },
      },
      { data: [{ project_id: "p1", name: "School" }, { project_id: "p2", name: "Later" }], error: null },
    );
    const readSizes = vi.fn(async () => new Map([["o/w1/a.pdf", 1000], ["o/w1/b.pdf", 2140], ["o/w2/c.png", 812]]));

    const extras = await loadHomeExtras(supabase as never, ["w1", "w2"], readSizes);

    expect(extras.createdAt.get("w1")).toBe("2026-12-01T00:00:00Z");
    // The first project it was put in; one this person isn't in is left out.
    expect(extras.projects.get("w1")).toEqual({ id: "p1", name: "School" });
    expect(extras.projects.has("w2")).toBe(false);
    // Every project of this person's it is in, for Move (KAL-932).
    expect(extras.projectIds.get("w1")).toEqual(["p1", "p2"]);
    expect(extras.projectIds.has("w2")).toBe(false);
    expect(extras.sizes.get("w1")).toBe(3140);
    expect(extras.sizes.get("w2")).toBe(812);
    expect(readSizes).toHaveBeenCalledWith(["o/w1/a.pdf", "o/w1/b.pdf", "o/w2/c.png"]);
  });

  it("empties a column when its lookup fails, and keeps the rest", async () => {
    const supabase = client({
      walkthroughs: { data: [{ id: "w1", created_at: "2026-12-01T00:00:00Z" }], error: null },
    });
    const extras = await loadHomeExtras(supabase as never, ["w1"]);
    expect(extras.createdAt.get("w1")).toBe("2026-12-01T00:00:00Z");
    expect(extras.projects.size).toBe(0);
    expect(extras.sizes.size).toBe(0);
  });

  it("reads this person's labels and Last opened (KAL-907 round 4)", async () => {
    const supabase = client({
      walkthrough_labels: {
        data: [
          { walkthrough_id: "w1", label: "Urgent" },
          { walkthrough_id: "w1", label: "Review" },
          { walkthrough_id: "w1", label: "urgent" },
        ],
        error: null,
      },
      walkthrough_opens: { data: [{ walkthrough_id: "w1", opened_at: "2026-12-15T09:00:00Z" }], error: null },
    });
    const extras = await loadHomeExtras(supabase as never, ["w1", "w2"]);
    // A to z, each once (any case).
    expect(extras.labels.get("w1")).toEqual(["Review", "Urgent"]);
    expect(extras.labels.has("w2")).toBe(false);
    expect(extras.openedAt.get("w1")).toBe("2026-12-15T09:00:00Z");
  });

  it("leaves labels and Last opened empty before the round 4 tables exist", async () => {
    const supabase = client({
      walkthroughs: { data: [{ id: "w1", created_at: "2026-12-01T00:00:00Z" }], error: null },
    });
    const extras = await loadHomeExtras(supabase as never, ["w1"]);
    expect(extras.labels.size).toBe(0);
    expect(extras.openedAt.size).toBe(0);
    expect(extras.createdAt.get("w1")).toBe("2026-12-01T00:00:00Z");
  });

  it("asks nothing for an empty page", async () => {
    const supabase = client({});
    await loadHomeExtras(supabase as never, []);
    expect(supabase.from).not.toHaveBeenCalled();
  });
});
