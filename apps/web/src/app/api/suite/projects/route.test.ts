import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const { getCurrentUser, isWebFeatureOn, createClient, schema, rpc, from, range } = vi.hoisted(() => {
  const rpc = vi.fn();
  const range = vi.fn();
  const from = vi.fn(() => ({
    select: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range,
  }));
  const schema = vi.fn(() => ({ from, rpc }));
  return {
    getCurrentUser: vi.fn(),
    isWebFeatureOn: vi.fn(),
    createClient: vi.fn(async () => ({ schema })),
    schema,
    rpc,
    from,
    range,
  };
});
vi.mock("@/lib/auth", () => ({ getCurrentUser }));
vi.mock("@/lib/release-channel", () => ({ isWebFeatureOn }));
vi.mock("@/utils/supabase/server", () => ({ createClient }));

const id = "00000000-0000-4000-8000-000000000011";
const url = "https://walkthru.example/api/suite/projects";

beforeEach(() => {
  vi.clearAllMocks();
  isWebFeatureOn.mockReturnValue(true);
  getCurrentUser.mockResolvedValue({ id: "user-1" });
});

it("does not query project data for guests or when suite access is off", async () => {
  getCurrentUser.mockResolvedValueOnce({ id: "guest", isGuest: true });
  expect((await GET(new Request(url))).status).toBe(401);
  isWebFeatureOn.mockReturnValueOnce(false);
  expect((await GET(new Request(url))).status).toBe(404);
  expect(createClient).not.toHaveBeenCalled();
});

it("uses the existing project access check and returns only link names and IDs", async () => {
  rpc.mockResolvedValueOnce({
    data: [{ walkthrough_id: id, name: "Site survey", address: "private detail" }],
    error: null,
  });
  const response = await GET(new Request(url + "?project=" + id));
  expect(schema).toHaveBeenCalledWith("public");
  expect(rpc).toHaveBeenCalledWith("list_project_walkthroughs", { p_project_id: id });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  await expect(response.json()).resolves.toEqual({ walks: [{ id, name: "Site survey" }] });
});

it("lists the signed-in user's existing projects a page at a time", async () => {
  range.mockResolvedValueOnce({
    data: [{ id, name: "School fit-out" }],
    error: null,
  });
  const response = await GET(new Request(url + "?offset=50"));
  expect(from).toHaveBeenCalledWith("projects");
  expect(range).toHaveBeenCalledWith(50, 100);
  await expect(response.json()).resolves.toEqual({
    projects: [{ id, name: "School fit-out" }],
    previousOffset: 0,
    nextOffset: null,
  });
});
