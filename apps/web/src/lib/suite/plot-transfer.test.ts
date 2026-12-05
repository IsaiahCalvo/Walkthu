import { beforeEach, expect, it, vi } from "vitest";
import { plotTransferClient, plotTransferHeaders } from "./plot-transfer";

const { client, getUser, rpc, eq, limit } = vi.hoisted(() => {
  const getUser = vi.fn();
  const limit = vi.fn();
  const eq = vi.fn(() => ({ limit }));
  const rpc = vi.fn();
  const client = vi.fn((_url, _key, options) => options.accessToken
    ? { schema: () => ({ rpc }) }
    : { auth: { getUser } });
  return { client, getUser, rpc, eq, limit };
});

vi.mock("@supabase/supabase-js", () => ({ createClient: client }));
vi.mock("@/lib/env", () => ({
  getPublicSupabaseEnv: () => ({ url: "https://supabase.example", publishableKey: "public", dbSchema: "walkthru" }),
}));
vi.mock("@/lib/release-channel", () => ({ isBlockedFromNightly: () => false }));

const project = "b98b5339-ade0-4446-a095-7413701f7d6d";
const walk = "16d6f2bf-8c57-454f-a8a9-134760677f31";
const request = (origin = "https://plot.kalvoe.com", token = "fixture") => new Request("https://walkthu-nightly.vercel.app/", {
  headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
});

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { role: "authenticated", app_metadata: {} } }, error: null });
  rpc.mockImplementation((name) => name === "user_can_access_project" ? Promise.resolve({ data: true, error: null }) : { eq });
  limit.mockResolvedValue({ data: [{ walkthrough_id: walk }], error: null });
});

it("allows the Plot origin and keeps packages out of caches", () => {
  expect(plotTransferHeaders(request("https://unrelated.example"))).toBeNull();
  const headers = plotTransferHeaders(request())!;
  expect(headers.get("Access-Control-Allow-Origin")).toBe("https://plot.kalvoe.com");
  expect(headers.get("Cache-Control")).toBe("private, no-store");
});

it("rejects requests without a signed-in user or project edit access", async () => {
  expect(await plotTransferClient(request(undefined, ""), project, walk)).toEqual({ status: 401 });
  rpc.mockResolvedValueOnce({ data: false, error: null });
  expect(await plotTransferClient(request(), project, walk)).toEqual({ status: 403 });
  expect(rpc).toHaveBeenCalledWith("user_can_access_project", { proj_id: project, required_role: "editor" });
  expect(eq).not.toHaveBeenCalled();
});

it("checks that the walk is linked and returns a client scoped to the same user", async () => {
  limit.mockResolvedValueOnce({ data: [], error: null });
  expect(await plotTransferClient(request(), project, walk)).toEqual({ status: 404 });
  expect("db" in await plotTransferClient(request(), project, walk)).toBe(true);
  expect(rpc).toHaveBeenCalledWith("list_project_walkthroughs", { p_project_id: project });
  expect(eq).toHaveBeenCalledWith("walkthrough_id", walk);
  expect(client).toHaveBeenLastCalledWith("https://supabase.example", "public", expect.objectContaining({ accessToken: expect.any(Function), db: { schema: "walkthru" } }));
});
