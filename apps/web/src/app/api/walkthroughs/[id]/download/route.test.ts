import { unzipSync } from "fflate";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "@/lib/auth";
import { createStorageBlobReader } from "@/lib/r2/r2-reads";
import { createClient } from "@/utils/supabase/server";
import { GET } from "./route";

vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/r2/r2-reads", () => ({ createStorageBlobReader: vi.fn() }));

type Answer = { data: unknown; error: unknown };

/** A query that answers once it is awaited (or asked maybeSingle). */
function query(answer: Answer) {
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "in", "eq", "is", "not", "order"]) chain[name] = vi.fn(() => chain);
  chain.maybeSingle = vi.fn(async () => answer);
  chain.then = (resolve: (value: Answer) => unknown, reject: (error: unknown) => unknown) =>
    Promise.resolve(answer).then(resolve, reject);
  return chain;
}

function client(tables: Record<string, Answer>) {
  return {
    from: vi.fn((table: string) => query(tables[table] ?? { data: null, error: null })),
    storage: { from: vi.fn(() => ({})) },
  };
}

const call = (id = "w1") =>
  GET(new Request(`http://localhost/api/walkthroughs/${id}/download`), { params: Promise.resolve({ id }) });

describe("Home's Download: the plan file a walkthrough was made from (KAL-907 round 4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCurrentUser).mockResolvedValue({ id: "u1" } as never);
  });

  it("sends one plan as itself, named after the document, once even when pages share it", async () => {
    vi.mocked(createClient).mockResolvedValue(client({
      walkthroughs: { data: { id: "w1", name: "Level 2: east" }, error: null },
      floors: { data: [{ active_asset_id: "a1" }, { active_asset_id: "a2" }], error: null },
      floor_assets: {
        data: [
          { id: "a1", storage_path: "o/w1/plan.pdf", original_filename: "plan.pdf", format: "pdf" },
          { id: "a2", storage_path: "o/w1/plan.pdf", original_filename: "plan.pdf", format: "pdf" },
        ],
        error: null,
      },
    }) as never);
    const readBlob = vi.fn(async () => ({ data: new Blob(["%PDF-1.7"]), error: null }));
    vi.mocked(createStorageBlobReader).mockReturnValue(readBlob);

    const response = await call();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toContain('filename="Level 2 east.pdf"');
    expect(await response.text()).toBe("%PDF-1.7");
    expect(readBlob.mock.calls).toEqual([["o/w1/plan.pdf"]]);
  });

  it("zips plans from several files", async () => {
    vi.mocked(createClient).mockResolvedValue(client({
      walkthroughs: { data: { id: "w1", name: "Campus" }, error: null },
      floors: { data: [{ active_asset_id: "a1" }, { active_asset_id: "a2" }], error: null },
      floor_assets: {
        data: [
          { id: "a1", storage_path: "o/w1/a.pdf", original_filename: "First.pdf", format: "pdf" },
          { id: "a2", storage_path: "o/w1/b.png", original_filename: "Second.png", format: "png" },
        ],
        error: null,
      },
    }) as never);
    vi.mocked(createStorageBlobReader).mockReturnValue(async (storagePath) => ({ data: new Blob([storagePath]), error: null }));

    const response = await call();
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("content-disposition")).toContain('filename="Campus.zip"');
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual(["First.pdf", "Second.png"]);
    expect(new TextDecoder().decode(files["Second.png"])).toBe("o/w1/b.png");

    // One plan that can't be read fails the download; no zip arrives short.
    vi.mocked(createStorageBlobReader).mockReturnValue(async (storagePath) =>
      storagePath.endsWith("b.png") ? { data: null, error: new Error("gone") } : { data: new Blob(["a"]), error: null });
    await expect((await call()).arrayBuffer()).rejects.toThrow();
  });

  it("answers 401 without a sign-in and 404 for a document it can't read", async () => {
    vi.mocked(getCurrentUser).mockResolvedValueOnce(null as never);
    expect((await call()).status).toBe(401);
    vi.mocked(createClient).mockResolvedValue(client({ walkthroughs: { data: null, error: null } }) as never);
    expect((await call()).status).toBe(404);
  });
});
