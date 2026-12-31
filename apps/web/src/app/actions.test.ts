import { describe, it, expect, vi, beforeEach } from "vitest";
import type { WalkthroughAccess } from "@/lib/walkthrough-access";

vi.mock("server-only", () => ({}));

// Mock next/cache.revalidatePath — the real one only works inside Next runtime.
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

// Mock next/navigation.redirect so any accidental redirect call from upstream
// modules throws a recognizable error rather than crashing on missing context.
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT: ${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

// Mock requireUser — every action calls it first.
vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({
    id: "user-1",
    email: "test@example.com",
    accountPlan: "developer",
    billingPlanId: "developer",
  })),
  getCurrentUser: vi.fn(async () => ({
    id: "user-1",
    email: "test@example.com",
    accountPlan: "developer",
    billingPlanId: "developer",
  })),
}));

const mockResolveWalkthroughAccess = vi.hoisted(() =>
  vi.fn<
    (input: { walkthroughId: string }) => Promise<WalkthroughAccess | null>
  >(async ({ walkthroughId }) => ({
    walkthroughId,
    ownerId: "user-1",
    organizationId: null,
    actorId: "user-1",
    actorRole: "owner",
    canRead: true,
    canWrite: true,
    canManage: true,
  })),
);
const mockFindAlreadyDeleted = vi.hoisted(() =>
  vi.fn<(input: { walkthroughIds: string[] }) => Promise<Set<string>>>(
    async () => new Set<string>(),
  ),
);
vi.mock("@/lib/walkthrough-already-deleted", () => ({
  findWalkthroughsAlreadyDeletedBy: mockFindAlreadyDeleted,
}));

vi.mock("@/lib/walkthrough-access", () => ({
  resolveWalkthroughAccess: mockResolveWalkthroughAccess,
}));

// ---------------------------------------------------------------------------
// Supabase client mock.
//
// Two action surfaces are tested in this file:
//
// 1. renameWalkthroughAction — chains:
//      .from("walkthroughs").update(...).eq(...).eq(...).select(...).single()
//
// 2. deleteWalkthroughsAction — chains:
//      .from("walkthroughs").select("id").in(...).eq(...)
//      .from("floor_assets").select("storage_path").in(...).eq(...)
//      .from("media_assets").select("storage_path").in(...).eq(...)
//      .from("audio_recordings").select("storage_path").in(...).eq(...)
//      .from("transcripts").select("storage_path").in(...).eq(...)
//      .from("tts_assets").select("storage_path").in(...).eq(...)
//      .storage.from("walkthrough-assets").remove([...])
//      .from("walkthroughs").delete().in(...).eq(...)
//
// We dispatch on the .from() argument and the next method called so each test
// can drive its own happy/sad path without one mock contaminating the other.
// ---------------------------------------------------------------------------

// renameWalkthroughAction chain — preserved from the original test file.
const mockSingle = vi.fn(async () => ({
  data: { updated_at: "2026-04-25T00:00:00Z" },
  error: null,
}));
const mockUpdateQuery = {
  eq: vi.fn(),
  is: vi.fn(),
  select: vi.fn(),
  single: mockSingle,
  maybeSingle: mockSingle,
  then: (resolve: (value: { data: null; error: null }) => unknown) =>
    resolve({ data: null, error: null }),
};
mockUpdateQuery.eq.mockImplementation(() => mockUpdateQuery);
mockUpdateQuery.is.mockImplementation(() => mockUpdateQuery);
mockUpdateQuery.select.mockImplementation(() => mockUpdateQuery);
const mockUpdate = vi.fn(() => mockUpdateQuery);

// deleteWalkthroughsAction — terminal awaits resolve to {data, error}.
// Each terminal step lives behind a configurable vi.fn so tests can swap behavior.
// Result types are widened (`data: ... | null`, `error: { message: string } | null`)
// so mockResolvedValueOnce can swap success/failure shapes without a TS narrowing fight.
type SbResult<T> = { data: T | null; error: { message: string } | null };

const mockOwnedSelectEqResult = vi.fn(
  async (): Promise<SbResult<{ id: string }[]>> => ({
    data: [{ id: "11111111-1111-4111-8111-111111111111" }],
    error: null,
  }),
);
const mockOwnedSelectIs = vi.fn(() => ({
  then: (resolve: (v: unknown) => unknown) =>
    resolve(mockOwnedSelectEqResult()),
}));
const mockOwnedSelectEq = vi.fn(() => ({
  is: mockOwnedSelectIs,
}));
const mockOwnedSelectIn = vi.fn(() => ({ eq: mockOwnedSelectEq }));
const mockOwnedSelect = vi.fn(() => ({ in: mockOwnedSelectIn }));

const mockAssetsSelectEqResult = vi.fn(
  async (): Promise<SbResult<{ storage_path: string }[]>> => ({
    data: [{ storage_path: "user-1/wt-1/asset-1/source.pdf" }],
    error: null,
  }),
);
const mockAssetsSelectEq = vi.fn(() => ({
  then: (resolve: (v: unknown) => unknown) =>
    resolve(mockAssetsSelectEqResult()),
}));
const mockAssetsSelectIn = vi.fn(() => ({ eq: mockAssetsSelectEq }));
const mockAssetsSelect = vi.fn(() => ({ in: mockAssetsSelectIn }));

const mockMaybeSingleResult = vi.fn(async () => ({
  data: {
    id: "type-camera",
    owner_id: "user-1",
    walkthrough_id: null,
  },
  error: null,
}));
const mockMaybeSingle = vi.fn(() => mockMaybeSingleResult());
type LookupQuery = {
  eq: ReturnType<typeof vi.fn>;
  is: ReturnType<typeof vi.fn>;
  order: ReturnType<typeof vi.fn>;
  limit: ReturnType<typeof vi.fn>;
  maybeSingle: typeof mockMaybeSingle;
  then: (resolve: (value: { data: unknown[]; error: null }) => unknown) => unknown;
};
const mockLookupQuery = {} as LookupQuery;
mockLookupQuery.eq = vi.fn(() => mockLookupQuery);
mockLookupQuery.is = vi.fn(() => mockLookupQuery);
mockLookupQuery.order = vi.fn(() => mockLookupQuery);
mockLookupQuery.limit = vi.fn(() => mockLookupQuery);
mockLookupQuery.maybeSingle = mockMaybeSingle;
mockLookupQuery.then = (resolve) => resolve({ data: [], error: null });
const mockLookupSelect = vi.fn(() => mockLookupQuery);

const mockActiveRecordingMaybeSingle = vi.fn(async () => ({
  data: null,
  error: null,
}));
const mockActiveRecordingQuery = {
  eq: vi.fn(),
  is: vi.fn(),
  gte: vi.fn(),
  order: vi.fn(),
  limit: vi.fn(),
  maybeSingle: mockActiveRecordingMaybeSingle,
};
mockActiveRecordingQuery.eq.mockImplementation(() => mockActiveRecordingQuery);
mockActiveRecordingQuery.is.mockImplementation(() => mockActiveRecordingQuery);
mockActiveRecordingQuery.gte.mockImplementation(() => mockActiveRecordingQuery);
mockActiveRecordingQuery.order.mockImplementation(
  () => mockActiveRecordingQuery,
);
mockActiveRecordingQuery.limit.mockImplementation(
  () => mockActiveRecordingQuery,
);
const mockActiveRecordingSelect = vi.fn(() => mockActiveRecordingQuery);
const mockAudioRecordingsSelect = vi.fn((columns?: string) =>
  columns === "storage_path" ? mockAssetsSelect() : mockActiveRecordingSelect(),
);

const mockInsertSingle = vi.fn(async () => ({
  data: { id: "template-1" },
  error: null,
}));
const mockInsertSelect = vi.fn(() => ({ single: mockInsertSingle }));
const mockInsert = vi.fn(() => ({ select: mockInsertSelect }));

const mockDeleteEqResult = vi.fn(
  async (): Promise<{ error: { message: string } | null }> => ({ error: null }),
);
const mockDeleteEq = vi.fn(() => ({
  then: (resolve: (v: unknown) => unknown) => resolve(mockDeleteEqResult()),
}));
const mockDeleteIn = vi.fn(() => ({ eq: mockDeleteEq }));
const mockDelete = vi.fn(() => ({ in: mockDeleteIn }));

// Storage mock — supabase.storage.from(bucket).remove(paths).
const mockStorageRemove = vi.fn(async (): Promise<SbResult<unknown[]>> => ({
  data: [],
  error: null,
}));
const mockStorageFrom = vi.fn(() => ({ remove: mockStorageRemove }));
const mockAdminStorageRemove = vi.fn(
  async (): Promise<SbResult<unknown[]>> => ({ data: [], error: null }),
);
const mockAdminStorageList = vi.fn(
  async (
    folder: string,
  ): Promise<SbResult<Array<{ id: string; name: string }>>> => ({
    data: [
      {
        id: `${folder}-object`,
        name: folder.endsWith("recordings") ? "canonical.m4a" : "staging.m4a",
      },
    ],
    error: null,
  }),
);
const mockAdminStorageFrom = vi.fn(() => ({
  list: mockAdminStorageList,
  remove: mockAdminStorageRemove,
}));
const mockRpc = vi.fn(async () => ({
  data: [
    {
      id: "node-1",
      title: "Node 1",
      page_index: 0,
      x_pct: 0.25,
      y_pct: 0.75,
      floor_id: "floor-1",
      walkthrough_id: "wt-1",
      node_type_id: "type-camera",
      updated_at: "2026-04-30T00:00:00Z",
    },
  ],
  error: null,
}));
const mockAdminRpc = vi.fn(
  async (): Promise<SbResult<Array<{ scheduled_walkthrough_id: string }>>> => ({
    data: [
      { scheduled_walkthrough_id: "11111111-1111-4111-8111-111111111111" },
    ],
    error: null,
  }),
);

// Dispatch on .from(table) — return the chain shape relevant to that table.
// renameWalkthroughAction always calls .update() first (doesn't conflict with
// deleteWalkthroughsAction which calls .select() or .delete() first).
const mockFrom = vi.fn((table: string) => {
  if (table === "walkthroughs") {
    return {
      update: mockUpdate,
      select: mockOwnedSelect,
      delete: mockDelete,
    };
  }
  if (table === "floor_assets") {
    return { select: mockAssetsSelect };
  }
  if (table === "floors") {
    return { select: mockLookupSelect };
  }
  if (
    table === "media_assets" ||
    table === "transcripts" ||
    table === "tts_assets"
  ) {
    return { select: mockAssetsSelect };
  }
  if (table === "audio_recordings") {
    return { select: mockAudioRecordingsSelect };
  }
  if (table === "node_types" || table === "templates") {
    return {
      insert: mockInsert,
      select: mockLookupSelect,
      update: mockUpdate,
      delete: mockDelete,
    };
  }
  return {
    update: mockUpdate,
    select: mockOwnedSelect,
    delete: mockDelete,
  };
});

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: mockFrom,
    rpc: mockRpc,
    storage: { from: mockStorageFrom },
  })),
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(() => ({
    rpc: mockAdminRpc,
    from: (table: string) => ({
      select: (columns: string) => ({
        in: async () =>
          columns === "owner_id"
            ? { data: [{ owner_id: "user-1" }], error: null }
            : table === "audio_upload_reservations"
              ? { data: [], error: null }
              : {
                  data: [{ storage_path: "user-1/wt-1/asset-1/source.pdf" }],
                  error: null,
                },
      }),
    }),
    storage: { from: mockAdminStorageFrom },
  })),
}));

import {
  createNodeAction,
  createTemplateAction,
  createTemplateNodeTypeAction,
  deleteWalkthroughsAction,
  renameWalkthroughAction,
  updateTemplateNodeTypeAction,
} from "./actions";
import { storagePathForFloorUpload } from "@/lib/floor-assets";

describe("renameWalkthroughAction — control-char regex (BLOCKER 1 regression)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Re-prime the success path after clearAllMocks.
    mockSingle.mockResolvedValue({
      data: { updated_at: "2026-04-25T00:00:00Z" },
      error: null,
    });
  });

  it("accepts names containing hyphens (regression: BLOCKER 1)", async () => {
    const out = await renameWalkthroughAction({
      walkthroughId: "wt-1",
      name: "Collier NYC - 120 East 23rd Street",
    });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.updatedAt).toBe("2026-04-25T00:00:00Z");
  });

  it("accepts plain ASCII names", async () => {
    const out = await renameWalkthroughAction({
      walkthroughId: "wt-1",
      name: "Plain ASCII Name",
    });
    expect(out.ok).toBe(true);
  });

  it("rejects names containing BEL (0x07)", async () => {
    const out = await renameWalkthroughAction({
      walkthroughId: "wt-1",
      name: "Bad\x07Name",
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe("Name contains invalid characters.");
  });

  it("rejects names containing tab (0x09)", async () => {
    const out = await renameWalkthroughAction({
      walkthroughId: "wt-1",
      name: "Tab\tName",
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe("Name contains invalid characters.");
  });

  it("rejects blank names after trim", async () => {
    const out = await renameWalkthroughAction({
      walkthroughId: "wt-1",
      name: "   ",
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe("Name cannot be blank.");
  });

  it("tells someone who may only look why, and saves nothing", async () => {
    mockResolveWalkthroughAccess.mockResolvedValueOnce({
      walkthroughId: "wt-1",
      ownerId: "user-2",
      organizationId: null,
      actorId: "user-1",
      actorRole: "viewer",
      canRead: true,
      canWrite: false,
      canManage: false,
    });
    const out = await renameWalkthroughAction({ walkthroughId: "wt-1", name: "Mine now" });
    expect(out).toEqual({ ok: false, reason: "View only. Ask the owner if you need to edit." });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("rejects names >200 chars", async () => {
    const out = await renameWalkthroughAction({
      walkthroughId: "wt-1",
      name: "a".repeat(201),
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe("Name is too long (max 200 chars).");
  });
});

describe("renameWalkthroughAction — stale tab (#514)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSingle.mockResolvedValue({
      data: { updated_at: "2026-04-25T00:00:00Z" },
      error: null,
    });
  });

  it("saves only while the walk still has the name the screen showed", async () => {
    const out = await renameWalkthroughAction({
      walkthroughId: "wt-1",
      name: "Tab A name",
      expectedName: "Old name",
    });
    expect(out.ok).toBe(true);
    expect(mockUpdateQuery.eq).toHaveBeenCalledWith("name", "Old name");
  });

  it("says what the walk is called now when another tab renamed it first", async () => {
    mockSingle.mockResolvedValueOnce({ data: null, error: null } as never);
    const currentLookup = {
      eq: vi.fn(() => currentLookup),
      maybeSingle: vi.fn(async () => ({ data: { name: "Tab B name" }, error: null })),
    };
    const fallback = mockFrom.getMockImplementation()!;
    let walkthroughCalls = 0;
    mockFrom.mockImplementation((table: string) => {
      if (table === "walkthroughs" && ++walkthroughCalls === 2) {
        return { select: vi.fn(() => currentLookup) } as unknown as ReturnType<typeof fallback>;
      }
      return fallback(table);
    });
    try {
      const out = await renameWalkthroughAction({
        walkthroughId: "wt-1",
        name: "Tab A name",
        expectedName: "Old name",
      });
      expect(out.ok).toBe(false);
      if (!out.ok) {
        expect(out.currentName).toBe("Tab B name");
        expect(out.reason).toContain("Tab B name");
      }
    } finally {
      mockFrom.mockImplementation(fallback);
    }
  });
});

describe("deleteWalkthroughsAction — Plan 02-06 FIX 2", () => {
  const walkthroughId = "11111111-1111-4111-8111-111111111111";
  const otherWalkthroughId = "22222222-2222-4222-8222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
    // Default: caller can manage wt-1 with one storage-backed asset.
    mockOwnedSelectEqResult.mockResolvedValue({
      data: [{ id: walkthroughId }],
      error: null,
    });
    mockAssetsSelectEqResult.mockResolvedValue({
      data: [{ storage_path: "user-1/wt-1/asset-1/source.pdf" }],
      error: null,
    });
    mockDeleteEqResult.mockResolvedValue({ error: null });
    mockStorageRemove.mockResolvedValue({ data: [], error: null });
    mockAdminStorageRemove.mockResolvedValue({ data: [], error: null });
    mockAdminStorageList.mockImplementation(async (folder: string) => ({
      data: [
        {
          id: `${folder}-object`,
          name: folder.endsWith("recordings") ? "canonical.m4a" : "staging.m4a",
        },
      ],
      error: null,
    }));
    mockAdminRpc.mockResolvedValue({
      data: [{ scheduled_walkthrough_id: walkthroughId }],
      error: null,
    });
    mockResolveWalkthroughAccess.mockImplementation(
      async ({ walkthroughId: id }: { walkthroughId: string }) => ({
        walkthroughId: id,
        ownerId: "user-1",
        organizationId: null,
        actorId: "user-1",
        actorRole: "owner",
        canRead: true,
        canWrite: true,
        canManage: true,
      }),
    );
  });

  it("returns { ok: true, deleted: 0 } for an empty array WITHOUT touching the DB", async () => {
    const out = await deleteWalkthroughsAction([]);
    expect(out).toEqual({ ok: true, deleted: 0 });
    expect(mockFrom).not.toHaveBeenCalled();
    expect(mockStorageRemove).not.toHaveBeenCalled();
  });

  it("rejects malformed ids before touching the database", async () => {
    const out = await deleteWalkthroughsAction(["someone-elses-wt"]);
    expect(out).toEqual({
      ok: false,
      reason: "Walkthrough deletion request is invalid.",
    });
    expect(mockResolveWalkthroughAccess).not.toHaveBeenCalled();
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  it("fails the whole request when any id is not owned", async () => {
    mockResolveWalkthroughAccess.mockResolvedValueOnce(null);

    const out = await deleteWalkthroughsAction([otherWalkthroughId]);
    expect(out).toEqual({
      ok: false,
      reason: "Only the walkthrough\u2019s owner or a company admin can delete it.",
    });
    expect(mockResolveWalkthroughAccess).toHaveBeenCalledTimes(1);
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  it("treats a walkthrough this person already deleted as done, not refused", async () => {
    mockResolveWalkthroughAccess.mockResolvedValueOnce(null);
    mockFindAlreadyDeleted.mockResolvedValueOnce(new Set([otherWalkthroughId]));

    const out = await deleteWalkthroughsAction([otherWalkthroughId]);
    expect(out).toEqual({
      ok: true,
      deleted: 1,
      alreadyDeleted: [otherWalkthroughId],
    });
    expect(mockFindAlreadyDeleted).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: "user-1", walkthroughIds: [otherWalkthroughId] }),
    );
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  it("deletes the rest and counts an already deleted one as done", async () => {
    mockResolveWalkthroughAccess
      .mockResolvedValueOnce({
        walkthroughId,
        ownerId: "user-1",
        organizationId: null,
        actorId: "user-1",
        actorRole: "owner",
        canRead: true,
        canWrite: true,
        canManage: true,
      })
      .mockResolvedValueOnce(null);
    mockFindAlreadyDeleted.mockResolvedValueOnce(new Set([otherWalkthroughId]));

    const out = await deleteWalkthroughsAction([walkthroughId, otherWalkthroughId]);
    expect(out).toEqual({ ok: true, deleted: 2, alreadyDeleted: [otherWalkthroughId] });
    expect(mockAdminRpc).toHaveBeenCalledWith("schedule_walkthrough_deletions", {
      p_walkthrough_ids: [walkthroughId],
      p_actor_id: "user-1",
    });
  });

  it("counts a delete that waited on a first, finished one as done", async () => {
    mockAdminRpc.mockResolvedValueOnce({
      data: null,
      error: { message: "walkthrough deletion authorization failed" },
    } as never);
    mockFindAlreadyDeleted.mockResolvedValueOnce(new Set([walkthroughId]));

    const out = await deleteWalkthroughsAction([walkthroughId]);
    expect(out).toEqual({ ok: true, deleted: 1, alreadyDeleted: [walkthroughId] });
  });

  it("does not schedule an owned subset from a mixed request", async () => {
    mockResolveWalkthroughAccess
      .mockResolvedValueOnce({
        walkthroughId,
        ownerId: "user-1",
        organizationId: null,
        actorId: "user-1",
        actorRole: "owner",
        canRead: true,
        canWrite: true,
        canManage: true,
      })
      .mockResolvedValueOnce(null);

    const out = await deleteWalkthroughsAction([
      walkthroughId,
      otherWalkthroughId,
    ]);
    expect(out).toEqual({
      ok: false,
      reason: "Only the walkthrough\u2019s owner or a company admin can delete it.",
    });
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  it("soft-deletes through the durable tombstone scheduling RPC", async () => {
    const out = await deleteWalkthroughsAction([walkthroughId]);
    expect(out).toEqual({ ok: true, deleted: 1 });

    expect(mockResolveWalkthroughAccess).toHaveBeenCalledWith({
      supabase: expect.any(Object),
      walkthroughId,
    });

    expect(mockAdminRpc).toHaveBeenCalledWith(
      "schedule_walkthrough_deletions",
      { p_walkthrough_ids: [walkthroughId], p_actor_id: "user-1" },
    );
    expect(mockAdminStorageRemove).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("allows an active organization admin to schedule deletion", async () => {
    mockResolveWalkthroughAccess.mockResolvedValueOnce({
      walkthroughId,
      ownerId: "historical-creator",
      organizationId: "org-1",
      actorId: "user-1",
      actorRole: "admin",
      canRead: true,
      canWrite: true,
      canManage: true,
    });

    const out = await deleteWalkthroughsAction([walkthroughId]);

    expect(out).toEqual({ ok: true, deleted: 1 });
    expect(mockAdminRpc).toHaveBeenCalledWith(
      "schedule_walkthrough_deletions",
      { p_walkthrough_ids: [walkthroughId], p_actor_id: "user-1" },
    );
  });

  it("fails closed when durable deletion scheduling fails", async () => {
    mockAdminRpc.mockResolvedValueOnce({
      data: null,
      error: { message: "object not found" },
    });

    const out = await deleteWalkthroughsAction([walkthroughId]);
    expect(out).toEqual({
      ok: false,
      reason: "Walkthrough deletion could not be scheduled.",
    });
    expect(mockDelete).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Plan 02-07 FIX 4 — storagePathForFloorUpload safety for real-world filenames.
//
// User-reported failure case: dropping `Collier NYC - 120 East 23rd Street.pdf`
// onto the home dropzone landed the user on a 0-floor walkthrough. One of the
// hypotheses we ruled out: a malformed storage path containing literal spaces
// (Supabase signed-URL signing path-decodes once before signing — a literal
// space breaks the round-trip).
//
// `storagePathForFloorUpload` is the function `createSignedUploadUrlAction`
// uses to derive the storage path before calling `createSignedUploadUrl`.
// Mocking the full action chain to assert on its internal `storagePath` would
// duplicate the upstream `walkthroughStoragePath` test in
// packages/shared/src/storage.test.ts; testing the helper directly is
// equivalent and faster.
// ---------------------------------------------------------------------------

describe("storagePathForFloorUpload — multi-word filename safety (Plan 02-07 FIX 4)", () => {
  it("stores a real-world filename with dashes for spaces, so the path has no %", () => {
    const file = {
      name: "Collier NYC - 120 East 23rd Street.pdf",
      type: "application/pdf",
    } as File;
    const out = storagePathForFloorUpload({
      file,
      ownerId: "user-1",
      walkthroughId: "wt-abc",
      assetId: "asset-1",
      kind: "source",
    });
    expect(out).toBe(
      "user-1/wt-abc/source/asset-1/v1/Collier-NYC-120-East-23rd-Street.pdf",
    );
    expect(out).not.toContain("%");
    // Crucially: no literal spaces survive — the signed-URL signing path
    // would otherwise mismatch on the storage object lookup.
    expect(out).not.toContain(" ");
    // Six segments: ownerId / walkthroughId / kind / assetId / version / filename
    expect(out.split("/")).toHaveLength(6);
  });

  it("returns ok: true for plain ASCII filenames without modification", () => {
    const file = { name: "floor.pdf", type: "application/pdf" } as File;
    const out = storagePathForFloorUpload({
      file,
      ownerId: "user-1",
      walkthroughId: "wt-1",
      assetId: "asset-1",
      kind: "source",
    });
    expect(out).toBe("user-1/wt-1/source/asset-1/v1/floor.pdf");
  });
});

describe("templates MVP actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRpc.mockResolvedValue({
      data: [
        {
          id: "node-1",
          title: "Node 1",
          page_index: 0,
          x_pct: 0.25,
          y_pct: 0.75,
          floor_id: "floor-1",
          walkthrough_id: "wt-1",
          node_type_id: "type-camera",
          updated_at: "2026-04-30T00:00:00Z",
        },
      ],
      error: null,
    });
  });

  it("creates templates using the actual templates schema", async () => {
    const out = await createTemplateAction({ name: "Camera survey" });

    expect(out).toEqual({ ok: true, templateId: "template-1" });
    expect(mockFrom).toHaveBeenCalledWith("templates");
    expect(mockInsert).toHaveBeenCalledWith({
      owner_id: "user-1",
      name: "Camera survey",
      description: null,
    });
    expect(mockInsert).not.toHaveBeenCalledWith(
      expect.objectContaining({ client_id: expect.anything() }),
    );
  });

  it("passes the selected node type into node creation", async () => {
    const out = await createNodeAction({
      walkthroughId: "wt-1",
      floorId: "floor-1",
      pageIndex: 0,
      xPct: 0.25,
      yPct: 0.75,
      nodeTypeId: "type-camera",
    });

    expect(out.ok).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith(
      "create_node_with_auto_name",
      expect.objectContaining({
        p_node_type_id: "type-camera",
      }),
    );
    if (out.ok) expect(out.node.nodeTypeId).toBe("type-camera");
  });

  it("rejects invalid node type colors before insert", async () => {
    const out = await createTemplateNodeTypeAction({
      templateId: "template-1",
      name: "Camera",
      color: "blue",
    });

    expect(out).toEqual({ ok: false, reason: "Use a hex color like #2563eb." });
    expect(mockFrom).not.toHaveBeenCalledWith("node_types");
  });

  it("creates template categories with outer and inner node colors", async () => {
    const out = await createTemplateNodeTypeAction({
      templateId: "template-1",
      name: "Door",
      color: "#111111",
      fillColor: "#eeeeee",
    });

    expect(out.ok).toBe(true);
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        template_id: "template-1",
        walkthrough_id: null,
        name: "Door",
        color: "#111111",
        fill_color: "#eeeeee",
      }),
    );
  });

  it("forces icon-only node types to transparent colors", async () => {
    const out = await updateTemplateNodeTypeAction({
      nodeTypeId: "type-camera",
      color: "#111111",
      fillColor: "#eeeeee",
      textColor: "#ffffff",
      iconMode: "fullbleed",
    });

    expect(out.ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        color: null,
        fill_color: null,
        text_color: null,
        icon_mode: "fullbleed",
      }),
    );
  });
});
