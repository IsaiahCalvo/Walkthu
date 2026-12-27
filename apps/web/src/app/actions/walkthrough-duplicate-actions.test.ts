import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { assertWalkthroughStorageAvailable } from "@/lib/storage-quota";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";
import { duplicateWalkthroughAction } from "./walkthrough-duplicate-actions";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/storage-quota", () => ({ assertWalkthroughStorageAvailable: vi.fn() }));
vi.mock("@/lib/walkthrough-action-access", () => ({ authorizeWalkthroughAction: vi.fn() }));

const userId = "00000000-0000-4000-8000-0000000000aa";
const sourceId = "00000000-0000-4000-8000-000000000001";

const tables: Record<string, unknown> = {
  walkthroughs: { name: "Collier NYC", organization_id: null },
  floors: [{ id: "f1", active_asset_id: "a1" }],
  floor_assets: [
    { id: "a1", floor_id: "f1", storage_path: "u/w/source/a1/v1/set.pdf", source_asset_id: null, kind: "source", format: "pdf", original_filename: "set.pdf" },
  ],
  nodes: [{ id: "n1", floor_id: "f1" }],
  notes: [],
  node_types: [],
  media_assets: [],
};

function userClient(rpcResult: { data: unknown; error: unknown }, documents: { archived_at: string | null }[] = []) {
  const inserts: Array<{ table: string; row: Record<string, unknown> }> = [];
  const rpc = vi.fn(async (_name: string, args: { p_plan: { walkthroughId: string } }) =>
    rpcResult.data === "ECHO" ? { data: args.p_plan.walkthroughId, error: null } : rpcResult,
  );
  const from = (table: string) => {
    const builder: Record<string, unknown> = {};
    let activeOnly = false;
    for (const name of ["select", "eq", "in", "not", "order", "ilike", "limit"]) builder[name] = () => builder;
    let page: [number, number] | null = null;
    builder.range = (start: number, end: number) => {
      page = [start, end];
      return builder;
    };
    builder.is = (column: string, value: unknown) => {
      if (column === "archived_at" && value === null) activeOnly = true;
      return builder;
    };
    builder.maybeSingle = async () => ({ data: tables[table], error: null });
    builder.insert = async (row: Record<string, unknown>) => {
      inserts.push({ table, row });
      return { error: null };
    };
    builder.then = (resolve: (value: unknown) => unknown) =>
      resolve({ data: page ? (tables[table] as unknown[]).slice(page[0], page[1] + 1) : tables[table], error: null, count: activeOnly ? documents.filter((row) => !row.archived_at).length : documents.length });
    return builder;
  };
  return { client: { from, rpc }, inserts, rpc };
}

function adminClient(floorRows: unknown[] = []) {
  const removed: string[][] = [];
  const deleted: string[] = [];
  const copies: Array<[string, string]> = [];
  const bucket = {
    copy: vi.fn(async (from: string, to: string) => {
      copies.push([from, to]);
      return { data: {}, error: null };
    }),
    remove: vi.fn(async (paths: string[]) => {
      removed.push(paths);
      return { data: [], error: null };
    }),
  };
  const client = {
    storage: { from: () => bucket },
    rpc: vi.fn(async (_name: string, args: { p_paths: string[] }) => ({
      data: args.p_paths.map((path) => ({ path, storage_size: "1000" })),
      error: null,
    })),
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      for (const name of ["select", "is"]) builder[name] = () => builder;
      builder.limit = async () => ({ data: table === "floors" ? floorRows : [], error: null });
      builder.maybeSingle = async () => ({ data: { name: "Collier NYC (Copy)" }, error: null });
      let deleting = false;
      builder.delete = () => {
        deleting = true;
        return builder;
      };
      builder.eq = (column: string, value: string) => {
        if (deleting && column === "id") deleted.push(value);
        return builder;
      };
      builder.then = (resolve: (value: unknown) => unknown) => resolve({ error: null });
      return builder;
    },
  };
  return { client, removed, deleted, copies };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: userId, accountPlan: "pro" } as never);
  vi.mocked(authorizeWalkthroughAction).mockResolvedValue({ walkthroughId: sourceId, canWrite: true } as never);
  vi.mocked(assertWalkthroughStorageAvailable).mockResolvedValue({ ok: true } as never);
});

describe("duplicateWalkthroughAction", () => {
  it("makes an empty copy, copies its files into it, then fills it", async () => {
    const user = userClient({ data: "ECHO", error: null });
    const admin = adminClient();
    vi.mocked(createClient).mockResolvedValue(user.client as never);
    vi.mocked(createSupabaseAdminClient).mockReturnValue(admin.client as never);

    const result = await duplicateWalkthroughAction({ walkthroughId: sourceId });

    expect(result).toMatchObject({ ok: true, name: "Collier NYC (Copy)" });
    const shell = user.inserts.find((insert) => insert.table === "walkthroughs")?.row;
    expect(shell).toMatchObject({ owner_id: userId, name: "Collier NYC (Copy)", organization_id: null });
    expect(result.ok && result.walkthroughId).toBe(shell?.id);
    expect(admin.copies).toHaveLength(1);
    expect(admin.copies[0][1].startsWith(`${userId}/walkthroughs/${shell?.id}/floors/`)).toBe(true);
    expect(user.rpc).toHaveBeenCalledWith("duplicate_walkthrough", expect.objectContaining({ p_source_walkthrough_id: sourceId }));
    expect(assertWalkthroughStorageAvailable).toHaveBeenCalledWith(expect.objectContaining({ additionalBytes: 1000 }));
    expect(admin.removed).toEqual([]);
  });

  it("copies every Node of a walk with more than 1,000", async () => {
    const few = tables.nodes;
    tables.nodes = [
      ...Array.from({ length: 1200 }, (_, n) => ({ id: `n${n}`, floor_id: "f1" })),
      { id: "on-a-deleted-page", floor_id: "gone" },
    ];
    const user = userClient({ data: "ECHO", error: null });
    vi.mocked(createClient).mockResolvedValue(user.client as never);
    vi.mocked(createSupabaseAdminClient).mockReturnValue(adminClient().client as never);
    try {
      expect(await duplicateWalkthroughAction({ walkthroughId: sourceId })).toMatchObject({ ok: true });
    } finally {
      tables.nodes = few;
    }
    const plan = user.rpc.mock.calls[0][1].p_plan as unknown as { nodes: Record<string, string> };
    expect(Object.keys(plan.nodes)).toHaveLength(1200);
    expect(plan.nodes).not.toHaveProperty("on-a-deleted-page");
  });

  it("refuses a Viewer before it makes anything (#1065)", async () => {
    vi.mocked(authorizeWalkthroughAction).mockResolvedValue({ walkthroughId: sourceId, canWrite: false } as never);
    const user = userClient({ data: "ECHO", error: null });
    const admin = adminClient();
    vi.mocked(createClient).mockResolvedValue(user.client as never);
    vi.mocked(createSupabaseAdminClient).mockReturnValue(admin.client as never);

    await expect(duplicateWalkthroughAction({ walkthroughId: sourceId })).resolves.toEqual({
      ok: false,
      reason: "Viewers can look but not copy this document.",
    });
    expect(user.inserts).toHaveLength(0);
    expect(admin.copies).toHaveLength(0);
  });

  it("can duplicate on the free plan after archiving a document", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: userId, accountPlan: "free" } as never);
    const documents = [{ archived_at: null }, { archived_at: null as string | null }];
    const user = userClient({ data: "ECHO", error: null }, documents);
    vi.mocked(createClient).mockResolvedValue(user.client as never);
    vi.mocked(createSupabaseAdminClient).mockReturnValue(adminClient().client as never);
    const duplicate = () => duplicateWalkthroughAction({ walkthroughId: sourceId });

    await expect(duplicate()).resolves.toMatchObject({ ok: false, reason: expect.stringContaining("2 active documents") });
    expect(user.inserts).toHaveLength(0);
    documents[1].archived_at = "2026-12-07";
    await expect(duplicate()).resolves.toMatchObject({ ok: true });
  });

  it("removes the copied files and the empty copy when the fill fails", async () => {
    const user = userClient({ data: null, error: { code: "40001", message: "changed" } });
    const admin = adminClient();
    vi.mocked(createClient).mockResolvedValue(user.client as never);
    vi.mocked(createSupabaseAdminClient).mockReturnValue(admin.client as never);

    const result = await duplicateWalkthroughAction({ walkthroughId: sourceId });

    expect(result).toEqual({ ok: false, reason: "The walkthrough changed while copying. Try again." });
    expect(admin.removed).toEqual([[admin.copies[0][1]]]);
    const shell = user.inserts.find((insert) => insert.table === "walkthroughs")?.row;
    expect(admin.deleted).toEqual([shell?.id]);
  });

  it("stops before copying anything when storage is full", async () => {
    const user = userClient({ data: "ECHO", error: null });
    const admin = adminClient();
    vi.mocked(createClient).mockResolvedValue(user.client as never);
    vi.mocked(createSupabaseAdminClient).mockReturnValue(admin.client as never);
    vi.mocked(assertWalkthroughStorageAvailable).mockResolvedValue({
      ok: false,
      reason: "This upload would exceed the 1 GB storage limit for your plan.",
    } as never);

    const result = await duplicateWalkthroughAction({ walkthroughId: sourceId });

    expect(result).toEqual({ ok: false, reason: "This copy would exceed the 1 GB storage limit for your plan." });
    expect(user.inserts).toEqual([]);
    expect(admin.copies).toEqual([]);
  });

  describe("with more files than one request may copy", () => {
    const media = Array.from({ length: 60 }, (_, index) => ({ id: `m${index}`, node_id: "n1", storage_path: `u/w/photo-${index}.jpg` }));
    beforeEach(() => { tables.media_assets = media; });
    afterEach(() => { tables.media_assets = []; });

    it("copies them over several passes into one walkthrough, then fills it", async () => {
      const user = userClient({ data: "ECHO", error: null });
      const admin = adminClient();
      vi.mocked(createClient).mockResolvedValue(user.client as never);
      vi.mocked(createSupabaseAdminClient).mockReturnValue(admin.client as never);

      let result = await duplicateWalkthroughAction({ walkthroughId: sourceId });
      const perPass = [admin.copies.length];
      while (!result.ok && result.next) {
        expect(user.rpc).not.toHaveBeenCalled();
        result = await duplicateWalkthroughAction({ walkthroughId: sourceId, next: result.next });
        perPass.push(admin.copies.length);
      }
      expect(perPass).toEqual([26, 52, 61]);
      expect(result.ok).toBe(true);
      expect(user.inserts).toHaveLength(1);
      expect(new Set(admin.copies.map(([, to]) => to)).size).toBe(61);
      const plan = (user.rpc.mock.calls[0][1] as unknown as { p_plan: { blobs: Record<string, string> } }).p_plan;
      expect(Object.fromEntries(admin.copies)).toEqual(plan.blobs);
    });

    it("stops when the walkthrough changed between passes", async () => {
      const user = userClient({ data: "ECHO", error: null });
      vi.mocked(createClient).mockResolvedValue(user.client as never);
      vi.mocked(createSupabaseAdminClient).mockReturnValue(adminClient().client as never);
      const first = await duplicateWalkthroughAction({ walkthroughId: sourceId });
      tables.media_assets = media.slice(1);
      expect(await duplicateWalkthroughAction({ walkthroughId: sourceId, next: first.ok ? undefined : first.next })).toEqual({
        ok: false,
        reason: "The walkthrough changed while copying. Try again.",
      });
      expect(user.rpc).not.toHaveBeenCalled();
    });

    it("never goes on into a walkthrough that already has pages", async () => {
      const admin = adminClient([{ id: "f9" }]);
      vi.mocked(createClient).mockResolvedValue(userClient({ data: "ECHO", error: null }).client as never);
      vi.mocked(createSupabaseAdminClient).mockReturnValue(admin.client as never);
      const result = await duplicateWalkthroughAction({
        walkthroughId: sourceId,
        next: { walkthroughId: "00000000-0000-4000-8000-0000000000ff", from: 26, planKey: "x" },
      });
      expect(result.ok).toBe(false);
      expect(admin.copies).toEqual([]);
      expect(admin.deleted).toEqual([]);
    });
  });

  it("refuses a walkthrough the person can't read", async () => {
    vi.mocked(authorizeWalkthroughAction).mockResolvedValue(null as never);
    vi.mocked(createClient).mockResolvedValue(userClient({ data: null, error: null }).client as never);
    expect(await duplicateWalkthroughAction({ walkthroughId: sourceId })).toEqual({
      ok: false,
      reason: "Walkthrough not found.",
    });
  });
});
