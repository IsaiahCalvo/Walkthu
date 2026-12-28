import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

// KAL-932: Home's Move, Remove from project, Rename and Delete for projects.
const mocks = vi.hoisted(() => {
  const calls: Array<[string, ...unknown[]]> = [];
  let result: unknown = { error: null };
  const chain: Record<string, (...args: unknown[]) => unknown> = {};
  for (const name of ["delete", "eq", "update", "select"]) {
    chain[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return chain;
    };
  }
  chain.maybeSingle = () => Promise.resolve(result);
  // Awaiting the chain itself (delete().eq().eq()) gives the result too.
  chain.then = (resolve: unknown) => Promise.resolve(result).then(resolve as (value: unknown) => unknown);
  return {
    calls,
    chain,
    setResult: (value: unknown) => { result = value; },
    user: vi.fn(),
    from: vi.fn(),
    rpc: vi.fn(),
  };
});
vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.user,
  getCurrentUserResult: async () => ({ user: await mocks.user(), transientError: false }),
}));
vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({ schema: () => ({ from: mocks.from, rpc: mocks.rpc }), from: mocks.from }),
}));

const projectId = "00000000-0000-4000-8000-000000000021";
const walkthroughId = "00000000-0000-4000-8000-000000000022";
const post = (body: Record<string, unknown>) => POST(new Request("https://walkthru.example/api/suite/projects", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.calls.length = 0;
  mocks.setResult({ error: null });
  mocks.user.mockResolvedValue({ id: "user-1", accountPlan: "pro" });
  mocks.from.mockReturnValue(mocks.chain);
});

/** What the "is this name in use" read answers. */
function nameLookup(rows: unknown[]) {
  const read = { regexIMatch: vi.fn(), neq: vi.fn(), limit: vi.fn(async () => ({ data: rows, error: null })) };
  read.regexIMatch.mockReturnValue(read);
  read.neq.mockReturnValue(read);
  mocks.rpc.mockReturnValue(read);
  return read;
}

it("takes a document out of one project only", async () => {
  mocks.setResult({ data: [{ walkthrough_id: walkthroughId }], error: null });
  const response = await post({ op: "unlink", projectId, walkthroughId });
  expect(response.status).toBe(204);
  expect(mocks.from).toHaveBeenCalledWith("project_walkthroughs");
  expect(mocks.calls).toEqual([
    ["delete"],
    ["eq", "project_id", projectId],
    ["eq", "walkthrough_id", walkthroughId],
    ["select", "walkthrough_id"],
  ]);
});

it("refuses a bad id and says when the row rules refuse", async () => {
  expect((await post({ op: "unlink", projectId: "nope", walkthroughId })).status).toBe(400);
  expect((await post({ op: "unlink", projectId })).status).toBe(400);
  mocks.setResult({ error: { code: "42501" } });
  expect((await post({ op: "unlink", projectId, walkthroughId })).status).toBe(403);
});

it("says no when the row rules quietly removed nothing (a viewer)", async () => {
  mocks.setResult({ data: [], error: null });
  expect((await post({ op: "unlink", projectId, walkthroughId })).status).toBe(403);
});

it("words a failed restore as a restore, not a delete", async () => {
  mocks.rpc.mockResolvedValueOnce({ data: { ok: false, reason: "not_owner" }, error: null });
  const refused = await post({ op: "restore-project", projectId });
  expect(refused.status).toBe(403);
  await expect(refused.json()).resolves.toEqual({ error: "Only the project’s owner can restore it." });
  mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000" } });
  await expect((await post({ op: "restore-project", projectId })).json())
    .resolves.toEqual({ error: "The project could not be restored." });
});

it("renames a project with a trimmed name, and refuses when no row comes back", async () => {
  mocks.setResult({ data: { id: projectId }, error: null });
  const sameName = nameLookup([]);
  expect((await post({ op: "rename-project", projectId, name: "  Roof survey  " })).status).toBe(204);
  expect(sameName.neq).toHaveBeenCalledWith("project_id", projectId);
  expect(mocks.from).toHaveBeenCalledWith("projects");
  expect(mocks.calls[0]).toEqual(["update", { name: "Roof survey" }]);
  mocks.setResult({ data: null, error: null });
  expect((await post({ op: "rename-project", projectId, name: "Roof" })).status).toBe(403);
  expect((await post({ op: "rename-project", projectId, name: "   " })).status).toBe(400);
});

it("won't give a project a name another one already has, as Create won't", async () => {
  nameLookup([{ project_id: "other" }]);
  const refused = await post({ op: "rename-project", projectId, name: "drop  TEST" });
  expect(refused.status).toBe(409);
  await expect(refused.json()).resolves.toEqual({ error: "A project with this name already exists. Please choose a different name." });
  expect(mocks.calls).toEqual([]);
});

it("archives and restores a project through Survey's own Archive", async () => {
  mocks.rpc.mockResolvedValueOnce({ data: { ok: true }, error: null });
  expect((await post({ op: "archive-project", projectId })).status).toBe(204);
  expect(mocks.rpc).toHaveBeenCalledWith("archive_project", { p_project_id: projectId });
  mocks.rpc.mockResolvedValueOnce({ data: { ok: true }, error: null });
  expect((await post({ op: "restore-project", projectId })).status).toBe(204);
  expect(mocks.rpc).toHaveBeenCalledWith("restore_project", { p_project_id: projectId });
});

it("says why a project can't be deleted", async () => {
  mocks.rpc.mockResolvedValueOnce({ data: { ok: false, reason: "not_owner" }, error: null });
  const refused = await post({ op: "archive-project", projectId });
  expect(refused.status).toBe(403);
  await expect(refused.json()).resolves.toEqual({ error: "Only the project’s owner can delete it." });
  mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
  const missing = await post({ op: "archive-project", projectId });
  expect(missing.status).toBe(501);
  await expect(missing.json()).resolves.toEqual({ error: "Deleting projects is not available on this server yet." });
});
