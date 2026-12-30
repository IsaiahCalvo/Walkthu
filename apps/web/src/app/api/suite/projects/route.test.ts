import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const mocks = vi.hoisted(() => {
  const filter = {
    eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(), not: vi.fn(),
    insert: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(),
    range: vi.fn(), maybeSingle: vi.fn(), regexIMatch: vi.fn().mockReturnThis(),
    limit: vi.fn(), single: vi.fn(),
  };
  return { user: vi.fn(), outage: false, schema: vi.fn(), from: vi.fn(), rpc: vi.fn(), storageFrom: vi.fn(), filter };
});
vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.user,
  getCurrentUserResult: async () => (mocks.outage
    ? { user: null, transientError: true }
    : { user: await mocks.user(), transientError: false }),
}));
vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({ schema: mocks.schema, from: mocks.from, storage: { from: mocks.storageFrom } }),
}));

const id = "00000000-0000-4000-8000-000000000011";
const url = "https://walkthru.example/api/suite/projects";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.outage = false;
  mocks.user.mockResolvedValue({ id: "user-1", accountPlan: "pro" });
  mocks.schema.mockReturnValue({ rpc: mocks.rpc, from: mocks.from });
  mocks.from.mockReturnValue(mocks.filter);
  mocks.filter.not.mockResolvedValue({ data: [] });
  mocks.filter.maybeSingle.mockResolvedValue({ data: { name: "School fit-out", role: "editor" } });
});

it("does not query project data for guests", async () => {
  mocks.user.mockResolvedValueOnce({ id: "guest", isGuest: true });
  expect((await GET(new Request(url))).status).toBe(401);
  expect(mocks.schema).not.toHaveBeenCalled();
});

it("answers 503, not 401, when the session check hits a sign-in service stall (KAL-957)", async () => {
  mocks.outage = true;
  const read = await GET(new Request(url));
  expect(read.status).toBe(503);
  expect(read.headers.get("Retry-After")).toBe("5");
  const write = await POST(new Request(url, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ op: "create-project", name: "School" }),
  }));
  expect(write.status).toBe(503);
  expect(mocks.schema).not.toHaveBeenCalled();
});

it("loads project assets without exposing extra data", async () => {
  mocks.rpc.mockReturnValueOnce(mocks.filter).mockResolvedValueOnce({
    data: {
      walkthroughs: [{ id, name: "Site survey", address: "private detail" }],
      documents: [{ id, name: "Level 1" }],
      plot_jobs: [{ id, name: "Drawing" }],
    },
    error: null,
  }).mockReturnValueOnce({ eq: async () => ({ data: [{ id, name: "Drawing", file_key: "private/key" }] }) });
  const response = await GET(new Request(url + "?project=" + id));
  expect(mocks.schema).toHaveBeenCalledWith("public");
  expect(mocks.rpc).toHaveBeenCalledWith("suite_list_project_assets", { p_project_id: id });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  await expect(response.json()).resolves.toEqual({
    project: { id, name: "School fit-out", role: "editor" },
    walks: [{ id, name: "Site survey" }],
    documents: [{ id, name: "Level 1" }],
    drawings: [{ id, name: "Drawing", hasCloudFile: true }],
  });
});

it("says who made a teammate's walk, when it was edited and shows its first page (KAL-1017)", async () => {
  const createSignedUrls = vi.fn(async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `https://files/${path}`, error: null })), error: null }));
  mocks.storageFrom.mockReturnValue({ createSignedUrls });
  mocks.rpc.mockReturnValueOnce(mocks.filter).mockResolvedValueOnce({
    data: { walkthroughs: [
      { id, name: "Plan", owner_id: "teammate", owner_name: "Ana Reyes", updated_at: "2026-12-28T10:00:00Z", preview: { path: "a/first-page.jpg", format: "png", width: 1280, height: 828, rotation: 90 } },
    ], documents: [], plot_jobs: [] },
    error: null,
  });
  const response = await GET(new Request(url + "?project=" + id));
  expect(createSignedUrls).toHaveBeenCalledWith(["a/first-page.jpg"], 3600);
  expect((await response.json()).walks).toEqual([{
    id, name: "Plan", ownerId: "teammate", ownerName: "Ana Reyes", updatedAt: "2026-12-28T10:00:00Z",
    preview: { format: "png", signedUrl: "https://files/a/first-page.jpg", originalFilename: null, width: 1280, height: 828, rotation: 90 },
  }]);
});

it("uses older Walkthrough and Plot RPCs before the new assets RPC deploys", async () => {
  mocks.rpc.mockReturnValueOnce(mocks.filter).mockResolvedValueOnce({ error: { code: "PGRST202" } })
    .mockResolvedValueOnce({ data: [{ walkthrough_id: id, name: "Walk" }] })
    .mockReturnValueOnce({ eq: async () => ({ data: [{ id, name: "Plot" }] }) });
  mocks.filter.is.mockReturnValueOnce(mocks.filter).mockResolvedValueOnce({ data: [{ id, name: "PDF" }] });
  const response = await GET(new Request(url + "?project=" + id));
  expect(mocks.rpc).toHaveBeenCalledWith("list_project_walkthroughs", { p_project_id: id });
  expect(mocks.rpc).toHaveBeenCalledWith("plot_list_jobs");
  await expect(response.json()).resolves.toEqual({
    project: { id, name: "School fit-out", role: "editor" },
    walks: [{ id, name: "Walk" }], documents: [{ id, name: "PDF" }], drawings: [{ id, name: "Plot" }],
  });
});

it("lists the signed-in user's projects a page at a time", async () => {
  mocks.rpc.mockReturnValueOnce(mocks.filter);
  mocks.filter.range.mockResolvedValueOnce({
    data: [{ project_id: id, name: "School fit-out", role: "editor" }], error: null,
  });
  const response = await GET(new Request(url + "?offset=50"));
  expect(mocks.rpc).toHaveBeenCalledWith("plot_my_projects");
  expect(mocks.filter.range).toHaveBeenCalledWith(50, 100);
  await expect(response.json()).resolves.toEqual({
    projects: [{ id, name: "School fit-out", role: "editor" }], previousOffset: 0, nextOffset: null,
  });
});

it("marks which owned projects this person made: a promoted co-owner may not delete (KAL-931 D9)", async () => {
  const other = "00000000-0000-4000-8000-000000000012";
  mocks.rpc.mockReturnValueOnce(mocks.filter);
  mocks.filter.range.mockResolvedValueOnce({
    data: [
      { project_id: id, name: "Mine", role: "owner" },
      { project_id: other, name: "Promoted", role: "owner" },
    ],
    error: null,
  });
  // projects.user_id = me among the owned ones: only the first.
  mocks.filter.in.mockResolvedValueOnce({ data: [{ id, user_id: "user-1", description: "Doors", cover_path: "p/cover-1.jpg" }, { id: other, user_id: "user-2", description: null }], error: null });
  const response = await GET(new Request(url));
  expect(mocks.from).toHaveBeenCalledWith("projects");
  expect(mocks.filter.in).toHaveBeenCalledWith("id", [id, other]);
  // The description comes with the list, so an opened project has it at once.
  await expect(response.json()).resolves.toMatchObject({
    projects: [
      { id, name: "Mine", role: "owner", creator: true, description: "Doors", coverPath: "p/cover-1.jpg" },
      { id: other, name: "Promoted", role: "owner", creator: false },
    ],
  });
});

it("gives each Survey document its owner, so Delete counts only the maker's own (KAL-931 D4)", async () => {
  mocks.filter.maybeSingle
    .mockResolvedValueOnce({ data: { name: "Mine", role: "owner" } })
    .mockResolvedValueOnce({ data: { user_id: "user-1", description: "Doors", cover_path: "p/cover-1.jpg" }, error: null });
  const doc2 = "00000000-0000-4000-8000-000000000013";
  mocks.rpc.mockReturnValueOnce(mocks.filter).mockResolvedValueOnce({
    data: { walkthroughs: [], documents: [{ document_id: id, name: "A" }, { document_id: doc2, name: "B" }], plot_jobs: [] },
    error: null,
  });
  mocks.filter.in.mockResolvedValueOnce({ data: [{ id, user_id: "user-1" }, { id: doc2, user_id: "user-2" }], error: null });
  const response = await GET(new Request(url + "?project=" + id));
  await expect(response.json()).resolves.toEqual({
    project: { id, name: "Mine", role: "owner", creator: true, description: "Doors", coverPath: "p/cover-1.jpg" },
    walks: [],
    documents: [{ id, name: "A", ownerId: "user-1" }, { id: doc2, name: "B", ownerId: "user-2" }],
    drawings: [],
  });
});

it("lists only the current version of a Survey document (#1085)", async () => {
  const older = "00000000-0000-4000-8000-000000000013";
  mocks.rpc.mockReturnValueOnce(mocks.filter).mockResolvedValueOnce({
    data: { walkthroughs: [], documents: [{ document_id: older, name: "Plan" }, { document_id: id, name: "Plan" }], plot_jobs: [] },
    error: null,
  });
  mocks.filter.in.mockResolvedValueOnce({ data: [
    { id: older, user_id: "user-1", superseded_by: id }, { id, user_id: "user-1", superseded_by: null },
  ], error: null });
  const response = await GET(new Request(url + "?project=" + id));
  expect((await response.json()).documents).toEqual([{ id, name: "Plan", ownerId: "user-1" }]);
});

it("leaves out a Survey document that is in Archive (#1071)", async () => {
  const doc2 = "00000000-0000-4000-8000-000000000013";
  mocks.rpc.mockReturnValueOnce(mocks.filter).mockResolvedValueOnce({
    data: { walkthroughs: [], documents: [{ id, name: "A" }, { id: doc2, name: "B" }], plot_jobs: [] }, error: null,
  });
  mocks.filter.in.mockResolvedValueOnce({
    data: [{ id, user_id: "user-1", user_archived_at: null }, { id: doc2, user_id: "user-1", user_archived_at: "2026-12-01T10:00:00Z" }],
    error: null,
  });
  const response = await GET(new Request(url + "?project=" + id));
  await expect(response.json()).resolves.toMatchObject({ documents: [{ id, name: "A", ownerId: "user-1" }] });
});

const createRequest = (name: string) => new Request(url, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "create-project", name }),
});

it("refuses a project name already in use, whatever its case or spaces, in Survey's words (#1080)", async () => {
  mocks.rpc.mockReturnValueOnce(mocks.filter);
  mocks.filter.limit.mockResolvedValueOnce({ data: [{ name: "School (new)" }], error: null });
  const response = await POST(createRequest("school  (NEW)"));
  expect(mocks.filter.regexIMatch).toHaveBeenCalledWith("name", "^\\s*school\\s+\\(NEW\\)\\s*$");
  expect(response.status).toBe(409);
  await expect(response.json()).resolves.toEqual({ error: "A project with this name already exists. Please choose a different name." });
  expect(mocks.filter.insert).not.toHaveBeenCalled();
});

it("says so when the plan's project limit is why a new project is refused (KAL-1005)", async () => {
  const refused = { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };
  const tryWith = async (count: number) => {
    mocks.rpc.mockReturnValueOnce(mocks.filter)
      .mockResolvedValueOnce({ data: 1, error: null })
      .mockResolvedValueOnce({ data: count, error: null });
    mocks.filter.limit.mockResolvedValueOnce({ data: [], error: null });
    mocks.filter.single.mockResolvedValueOnce(refused);
    return POST(createRequest("Second"));
  };
  const response = await tryWith(1);
  expect(response.status).toBe(409);
  await expect(response.json()).resolves.toEqual({ error: "Your plan allows 1 active project." });
  // Refused for another reason: no guess.
  expect((await tryWith(0)).status).toBe(502);
});

it("takes a project name of up to 255 characters, as Survey does (#1072)", async () => {
  const name = "n".repeat(255);
  mocks.rpc.mockReturnValueOnce(mocks.filter);
  mocks.filter.limit.mockResolvedValueOnce({ data: [], error: null });
  mocks.filter.single.mockResolvedValueOnce({ data: { id, name }, error: null });
  expect((await POST(createRequest(name))).status).toBe(200);
  expect(mocks.filter.insert).toHaveBeenCalledWith({ name, user_id: "user-1" });
  expect((await POST(createRequest(`${name}n`))).status).toBe(400);
});

it("requires edit permission to create a walkthrough in a shared project", async () => {
  mocks.rpc.mockResolvedValueOnce({ error: { code: "PT403", message: "Project edit access is required" } });
  const response = await POST(newProjectWalkRequest());
  expect(response.status).toBe(403);
  await expect(response.json()).resolves.toEqual({ error: "You need edit access to this project." });
  expect(mocks.from).not.toHaveBeenCalled();
});

function newProjectWalkRequest() {
  return new Request(url, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ op: "new-walk", projectId: id }),
  });
}

it("returns the walkthrough only after the shared catalog creates and links it", async () => {
  const walkthroughId = "00000000-0000-4000-8000-000000000012";
  mocks.rpc.mockResolvedValueOnce({ data: walkthroughId });
  const response = await POST(newProjectWalkRequest());
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ id: walkthroughId });
  expect(mocks.schema).toHaveBeenCalledWith("public");
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("create_project_walkthrough", {
    p_project_id: id,
    p_active_walkthrough_limit: null,
  });
  expect(mocks.from).not.toHaveBeenCalled();
});

it("keeps the plan limit and explains when it blocks creation", async () => {
  mocks.user.mockResolvedValueOnce({ id: "user-1", accountPlan: "free" });
  mocks.rpc.mockResolvedValueOnce({ error: { code: "PT409" } });
  const response = await POST(newProjectWalkRequest());
  expect(response.status).toBe(409);
  await expect(response.json()).resolves.toEqual({ error: "Your plan allows 2 active documents." });
  expect(mocks.rpc).toHaveBeenCalledWith("create_project_walkthrough", {
    p_project_id: id,
    p_active_walkthrough_limit: 2,
  });
});

it("logs the database failure and returns a safe message", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    mocks.rpc.mockResolvedValueOnce({ error: { code: "23503", message: "project_walkthroughs foreign key failed" } });
    const response = await POST(newProjectWalkRequest());
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ error: "Could not create and link the walkthrough. Try again." });
    expect(log).toHaveBeenCalledWith("[suite/projects] create_project_walkthrough failed", {
      projectId: id, code: "23503", message: "project_walkthroughs foreign key failed",
    });
  } finally {
    log.mockRestore();
  }
});

it("can create a free-plan unlinked document once a document is archived", async () => {
  mocks.user.mockResolvedValue({ id: "user-1", accountPlan: "free" });
  const rows = [{ archived_at: null }, { archived_at: null as string | null }];
  mocks.filter.is.mockImplementation((column: string) => column === "archived_at"
    ? Promise.resolve({ count: rows.filter((row) => row.archived_at === null).length })
    : mocks.filter);
  mocks.filter.insert.mockResolvedValue({ error: null });
  const create = () => POST(new Request(url, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ op: "new-walk" }),
  }));

  const full = await create();
  expect(full.status).toBe(409);
  await expect(full.json()).resolves.toEqual({ error: "Your plan allows 2 active documents." });
  rows[1].archived_at = "2026-12-07";
  expect((await create()).status).toBe(200);
  expect(mocks.filter.is).toHaveBeenCalledWith("deleted_at", null);
  expect(mocks.filter.is).toHaveBeenCalledWith("archived_at", null);
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("lists your own Survey documents in no project as the No project entry", async () => {
  mocks.filter.order.mockReturnValueOnce(mocks.filter).mockResolvedValueOnce({ data: [{ id, name: "Loose plan" }], error: null });
  const response = await GET(new Request(url + "?project=survey-documents"));
  expect(mocks.from).toHaveBeenCalledWith("documents");
  expect(mocks.filter.eq).toHaveBeenCalledWith("user_id", "user-1");
  expect(mocks.filter.is).toHaveBeenCalledWith("project_id", null);
  expect(mocks.rpc).not.toHaveBeenCalled();
  await expect(response.json()).resolves.toEqual({
    project: { id: "survey-documents", name: "No project", role: "loose" },
    walks: [], documents: [{ id, name: "Loose plan" }], drawings: [],
  });
});

it("counts the loose Survey documents on the first page only when asked", async () => {
  mocks.rpc.mockReturnValueOnce(mocks.filter);
  mocks.filter.range.mockResolvedValueOnce({ data: [], error: null });
  // plot_my_projects orders twice, then the loose count orders twice.
  mocks.filter.order.mockReturnValueOnce(mocks.filter).mockReturnValueOnce(mocks.filter)
    .mockReturnValueOnce(mocks.filter).mockResolvedValueOnce({ count: 26, error: null });
  const response = await GET(new Request(url + "?offset=0&survey=1"));
  expect(mocks.filter.select).toHaveBeenCalledWith("id", { head: true, count: "exact" });
  await expect(response.json()).resolves.toMatchObject({ projects: [], looseSurveyCount: 26 });
});

it("lists your projects in Survey's Archive with their document counts", async () => {
  const group = "00000000-0000-4000-8000-0000000000f1";
  const projectsQuery = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), not: vi.fn().mockReturnThis(),
    order: vi.fn().mockResolvedValue({
      data: [{
        id, name: "Old school", user_archived_at: "2026-12-01T10:00:00Z",
        user_archive_expires_at: "2026-12-31T10:00:00Z", archive_group_id: group,
      }],
      error: null,
    }),
  };
  const documentsQuery = {
    select: vi.fn().mockReturnThis(),
    in: vi.fn().mockResolvedValue({ data: [{ archive_group_id: group }, { archive_group_id: group }], error: null }),
  };
  mocks.from.mockImplementation((table: string) => (table === "projects" ? projectsQuery : documentsQuery));
  const response = await GET(new Request(url + "?archived=1"));
  expect(projectsQuery.eq).toHaveBeenCalledWith("user_id", "user-1");
  expect(projectsQuery.not).toHaveBeenCalledWith("user_archived_at", "is", null);
  await expect(response.json()).resolves.toEqual({
    projects: [{
      id, name: "Old school", archivedAt: "2026-12-01T10:00:00Z", expiresAt: "2026-12-31T10:00:00Z", documentCount: 2,
    }],
  });
});

it("reads this person's role in the projects asked about", async () => {
  mocks.rpc.mockReturnValueOnce({ in: async () => ({ data: [{ project_id: id, role: "viewer" }], error: null }) });
  const response = await GET(new Request(url + "?roles=" + id));
  expect(mocks.rpc).toHaveBeenCalledWith("plot_my_projects");
  await expect(response.json()).resolves.toEqual({ roles: { [id]: "viewer" } });
  expect((await GET(new Request(url + "?roles=nope"))).status).toBe(400);
});

it("sends each project document's owner so Home can tell who may delete it", async () => {
  mocks.rpc.mockReturnValueOnce(mocks.filter).mockResolvedValueOnce({
    data: { walkthroughs: [{ id, name: "Site survey" }], documents: [], plot_jobs: [] },
    error: null,
  });
  mocks.filter.in.mockResolvedValueOnce({ data: [{ id, owner_id: "user-2", archived_at: null }] });
  const response = await GET(new Request(url + "?project=" + id));
  await expect(response.json()).resolves.toMatchObject({ walks: [{ id, name: "Site survey", ownerId: "user-2" }] });
});

it("searches the accessible projects by literal name before taking a page", async () => {
  mocks.rpc.mockReturnValueOnce(mocks.filter);
  const name = "Late [East] 50%*_";
  mocks.filter.range.mockResolvedValueOnce({
    data: [{ project_id: id, name, role: "editor" }], error: null,
  });
  const response = await GET(new Request(url + "?offset=0&q=" + encodeURIComponent(" [East] 50%*_ ")));
  expect(mocks.rpc).toHaveBeenCalledWith("plot_my_projects");
  expect(mocks.filter.regexIMatch).toHaveBeenCalledWith("name", "\\[East\\] 50%\\*_");
  expect(mocks.filter.regexIMatch.mock.invocationCallOrder[0]).toBeLessThan(mocks.filter.range.mock.invocationCallOrder[0]);
  await expect(response.json()).resolves.toMatchObject({
    projects: [{ id, name, role: "editor" }], nextOffset: null, previousOffset: null,
  });
});

const other = "00000000-0000-4000-8000-000000000012";
/** A table's answers, whatever is asked of it. */
const table = (answer: unknown) => {
  const query: Record<string, unknown> = { then: (done: (value: unknown) => unknown) => Promise.resolve(answer).then(done) };
  for (const name of ["select", "eq", "in", "is", "not", "order", "range", "limit"]) query[name] = vi.fn(() => query);
  query.maybeSingle = async () => answer;
  return query;
};
const askWalk = async ({ open, archived }: { open: string[]; archived: { id: string; name: string } | null }) => {
  const own = table({ data: archived ? [archived] : [] });
  mocks.rpc.mockImplementation(() => {
    let one: string | null = null;
    const list = table({ data: [] });
    list.eq = (_column: string, value: string) => { one = value; return list; };
    list.maybeSingle = async () => ({ data: one && open.includes(one) ? { project_id: one, name: "Open one", role: "owner" } : null });
    return list;
  });
  mocks.from.mockImplementation((name: string) => name === "project_walkthroughs"
    ? table({ data: [{ project_id: id }, { project_id: other }] }) : own);
  const body = await (await GET(new Request(`${url}?walk=${id}`))).json();
  return { body, own };
};

it("names a walk's project that is in your Archive", async () => {
  const { body, own } = await askWalk({ open: [], archived: { id, name: "Corner Shop" } });
  expect(body.linkedProjectId).toBeUndefined();
  expect(body.archivedProject).toEqual({ id, name: "Corner Shop" });
  expect(own.eq).toHaveBeenCalledWith("user_id", "user-1");
});

it("passes over a project in Archive for the next one the walk is in", async () => {
  const { body } = await askWalk({ open: [other], archived: { id, name: "Corner Shop" } });
  expect(body.linkedProjectId).toBe(other);
  expect(body.archivedProject).toBeUndefined();
});
