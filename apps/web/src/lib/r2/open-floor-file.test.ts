import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openFloorFile } from "./open-floor-file";

vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));

const READY = {
  storage_path: "u/w/a/first-page.jpg",
  original_filename: "first-page.jpg",
  format: "jpeg",
  ready: true,
};
const client = (answer: unknown) => ({ rpc: vi.fn(async () => answer) });

describe("openFloorFile", () => {
  beforeEach(() => {
    vi.stubEnv("R2_READS", "on");
    vi.stubEnv("R2_ENDPOINT", "http://127.0.0.1:9000");
    vi.stubEnv("R2_BUCKET", "bucket");
    vi.stubEnv("R2_ACCESS_KEY_ID", "key");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("answers with a link after one database call", async () => {
    const supabase = client({ data: [READY], error: null });
    const opened = await openFloorFile(supabase as never, "asset-1", { firstPage: true });
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(supabase.rpc).toHaveBeenCalledWith("open_floor_file", {
      p_asset_id: "asset-1",
      p_first_page: true,
    });
    expect(opened?.url).toContain("/first-page.jpg?");
    expect(opened?.format).toBe("jpeg");
  });

  it.each([
    ["no access or no such file", { data: [], error: null }],
    ["no current copy", { data: [{ ...READY, ready: false }], error: null }],
    ["a database without the function", { data: null, error: { code: "PGRST202" } }],
  ])("answers null for %s", async (_name, answer) => {
    expect(await openFloorFile(client(answer) as never, "asset-1")).toBeNull();
  });

  it("asks nothing while R2 reads are off", async () => {
    vi.stubEnv("R2_READS", "");
    const supabase = client({ data: [READY], error: null });
    expect(await openFloorFile(supabase as never, "asset-1")).toBeNull();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });
});
