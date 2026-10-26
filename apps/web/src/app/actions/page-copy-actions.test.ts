import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  createClient: vi.fn(),
  authorize: vi.fn(),
  admin: vi.fn(),
  revalidate: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: mocks.createClient,
}));
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: mocks.authorize,
}));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: mocks.admin,
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
import { copyPageOrderAction } from "./page-copy-actions";
const USER = "11111111-1111-4111-8111-111111111111",
  WT = "22222222-2222-4222-8222-222222222222",
  FLOOR = "33333333-3333-4333-8333-333333333333",
  ASSET = "44444444-4444-4444-8444-444444444444",
  NODE = "55555555-5555-4555-8555-555555555555",
  MEDIA = "66666666-6666-4666-8666-666666666666";
const input = {
  walkthroughId: WT,
  expectedRevision: 0,
  order: [
    { floorId: FLOOR, assetId: ASSET, pageIndex: 0 },
    { floorId: FLOOR, assetId: ASSET, pageIndex: 1000001, sourcePageIndex: 0 },
  ],
  copies: [{ floorId: FLOOR, pageIndex: 1000001, sourcePageIndex: 0 }],
};
type Query = PromiseLike<{ data: Record<string, unknown>[]; error: null }> &
  Record<
    "select" | "eq" | "is" | "in" | "limit",
    (...args: unknown[]) => Query
  >;
function query(data: Record<string, unknown>[]) {
  const builder = {} as Query;
  for (const method of ["select", "eq", "is", "in", "limit"] as const)
    builder[method] = () => builder;
  builder.then = (resolve, reject) =>
    Promise.resolve({ data, error: null }).then(resolve, reject);
  return builder;
}
let committed = false;
const files: string[] = [];
const copyFile = vi.fn(),
  removeFiles = vi.fn(),
  rpc = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  committed = false;
  files.length = 0;
  mocks.requireUser.mockResolvedValue({ id: USER, accountPlan: "free" });
  mocks.authorize.mockResolvedValue({
    walkthroughId: WT,
    organizationId: null,
  });
  mocks.createClient.mockResolvedValue({
    from: (table: string) =>
      query(
        table === "nodes"
          ? [{ id: NODE }]
          : table === "media_assets"
            ? [{ id: MEDIA, node_id: NODE, storage_path: "original.png" }]
            : [],
      ),
    rpc,
  });
  rpc.mockImplementation(async (name: string) => {
    if (name === "get_walkthrough_storage_usage_bytes")
      return { data: 0, error: null };
    committed = true;
    return {
      data: { status: "saved", order: input.order, revision: 1 },
      error: null,
    };
  });
  copyFile.mockImplementation(async (_source: string, destination: string) => {
    files.push(destination);
    return { error: null };
  });
  removeFiles.mockResolvedValue({ error: null });
  mocks.admin.mockReturnValue({
    storage: {
      from: () => ({
        info: async () => ({ data: { size: 123 }, error: null }),
        copy: copyFile,
        remove: removeFiles,
      }),
    },
    from: (table: string) =>
      query(
        table === "media_assets" && committed
          ? files.map((storage_path) => ({ storage_path }))
          : [],
      ),
  });
});
describe("copying page attachments", () => {
  it("copies to independent file paths before atomically committing the page content", async () => {
    expect(await copyPageOrderAction(input)).toMatchObject({
      ok: true,
      revision: 1,
    });
    expect(copyFile).toHaveBeenCalledTimes(1);
    const [source, destination] = copyFile.mock.calls[0];
    expect(source).toBe("original.png");
    expect(destination).toContain(`${USER}/walkthroughs/${WT}/nodes/`);
    const request = rpc.mock.calls.find(
      (call) => call[0] === "commit_drawing_history",
    )![1].p_input;
    expect(request.p_copies[0].nodeMap[NODE]).not.toBe(NODE);
    expect(request.p_copies[0].mediaMap[MEDIA]).toMatchObject({
      sourcePath: source,
      path: destination,
    });
    expect(request.p_copies[0].mediaMap[MEDIA].id).not.toBe(MEDIA);
    expect(removeFiles).not.toHaveBeenCalled();
    expect(mocks.revalidate).toHaveBeenCalledWith(`/walkthroughs/${WT}`);
  });
  it("retains referenced files if a successful commit's response is lost", async () => {
    rpc.mockImplementation(async (name: string) => {
      if (name === "get_walkthrough_storage_usage_bytes")
        return { data: 0, error: null };
      committed = true;
      return { data: null, error: { message: "network response lost" } };
    });
    expect(await copyPageOrderAction(input)).toMatchObject({ ok: false });
    expect(removeFiles).not.toHaveBeenCalled();
  });
  it("removes only newly copied files when the atomic save fails before committing", async () => {
    rpc.mockImplementation(async (name: string) =>
      name === "get_walkthrough_storage_usage_bytes"
        ? { data: 0, error: null }
        : { data: null, error: { message: "stale mapping" } },
    );
    expect(await copyPageOrderAction(input)).toMatchObject({ ok: false });
    expect(removeFiles).toHaveBeenCalledWith(files);
    expect(files).not.toContain("original.png");
  });
  it("does no file or database work for unrelated actors or malformed requests", async () => {
    mocks.authorize.mockResolvedValue(null);
    expect(await copyPageOrderAction(input)).toMatchObject({ ok: false });
    expect(copyFile).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    mocks.authorize.mockResolvedValue({ walkthroughId: WT });
    expect(
      await copyPageOrderAction({
        ...input,
        copies: [input.copies[0], input.copies[0]],
      }),
    ).toMatchObject({ ok: false });
    expect(copyFile).not.toHaveBeenCalled();
  });
});
