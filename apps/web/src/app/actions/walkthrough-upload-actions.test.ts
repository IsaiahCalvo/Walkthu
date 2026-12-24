import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { emitObservabilityEvent } from "@/lib/observability";
import {
  cancelExistingFloorAssetUploadAction,
  cancelFloorAssetUploadAction,
  createExistingFloorUploadUrlAction,
  createSignedUploadUrlAction,
  registerExistingFloorAssetAction,
  registerFloorAssetAction,
} from "./walkthrough-upload-actions";

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT: ${url}`);
  }),
}));

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("@/lib/observability", () => ({
  OBSERVABILITY_EVENTS: {
    storageCleanupFailed: "storage.cleanup.failed",
  },
  emitObservabilityEvent: vi.fn(),
}));

const adminMocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  remove: vi.fn(),
  from: vi.fn(),
}));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(() => ({
    rpc: adminMocks.rpc,
    from: adminMocks.from,
    storage: {
      from: vi.fn(() => ({ remove: adminMocks.remove })),
    },
  })),
}));

const mockAuthorizeWalkthroughAction = vi.hoisted(() => vi.fn());
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: mockAuthorizeWalkthroughAction,
}));

const requireUserMock = vi.mocked(requireUser);
const createClientMock = vi.mocked(createClient);
const emitObservabilityEventMock = vi.mocked(emitObservabilityEvent);
const mockRpc = vi.fn();
const mockStorageFrom = vi.fn();
const previewStorageVersionToken = {
  storage_version_token: "b".repeat(64),
};

function successfulAdminRpc(name: string) {
  return Promise.resolve({
    data:
      name === "get_pdf_first_page_preview_storage_version_token"
        ? [previewStorageVersionToken]
        : true,
    error: null,
  });
}
const mockWalkthroughCountResult = vi.fn();
function walkthroughCountFilters(count: () => Promise<{ count: number; error: null }>) {
  return { is: vi.fn(() => ({ is: vi.fn(count) })) };
}
const mockWalkthroughIs = vi.fn(() => mockWalkthroughCountResult());
const mockWalkthroughEq = vi.fn(() => ({ is: () => ({ is: mockWalkthroughIs }) }));
const mockWalkthroughSelect = vi.fn(() => ({ eq: mockWalkthroughEq }));
const mockFrom = vi.fn((table: string) => {
  if (table === "walkthroughs") {
    return { select: mockWalkthroughSelect };
  }
  return {};
});

describe("walkthrough upload quota actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminMocks.from.mockReturnValue({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            or: vi.fn(async () => ({ data: [], error: null })),
          })),
        })),
      })),
    });
    requireUserMock.mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "free",
      billingPlanId: "free",
    } as never);
    mockWalkthroughCountResult.mockResolvedValue({ count: 0, error: null });
    mockRpc.mockResolvedValue({
      data: 2 * 1024 * 1024 * 1024 - 512,
      error: null,
    });
    createClientMock.mockResolvedValue({
      rpc: mockRpc,
      from: mockFrom,
      storage: {
        from: mockStorageFrom,
      },
    } as never);
    mockAuthorizeWalkthroughAction.mockResolvedValue({
      walkthroughId: "walk-1",
      organizationId: null,
      actorId: "user-1",
      canRead: true,
      canWrite: true,
      canManage: true,
    });
  });

  it("releases a free document slot when one document is archived", async () => {
    const rows = [{ archived_at: null }, { archived_at: null as string | null }];
    mockWalkthroughCountResult.mockImplementation(async () => ({
      count: rows.filter((row) => row.archived_at === null).length, error: null,
    }));
    const upload = () => createSignedUploadUrlAction({ fileName: "floor.png", fileSize: 1024, fileType: "image/png" });
    await expect(upload()).resolves.toMatchObject({ ok: false, reason: expect.stringContaining("2 active documents") });
    expect(mockRpc).not.toHaveBeenCalled();

    rows[1].archived_at = "2026-12-07";
    await upload();
    expect(mockRpc).toHaveBeenCalledWith("get_walkthrough_storage_usage_bytes");
  });

  it("blocks new floor-plan upload before storage signing when aggregate usage exceeds plan quota", async () => {
    const result = await createSignedUploadUrlAction({
      fileName: "floor.png",
      fileSize: 1024,
      fileType: "image/png",
    });

    expect(result).toEqual({
      ok: false,
      reason: "This upload would exceed the 2 GB storage limit for your plan.",
    });
    expect(mockWalkthroughSelect).toHaveBeenCalledWith("id", {
      count: "exact",
      head: true,
    });
    expect(mockWalkthroughIs).toHaveBeenCalledWith("archived_at", null);
    expect(mockRpc).toHaveBeenCalledWith("get_walkthrough_storage_usage_bytes");
    expect(mockStorageFrom).not.toHaveBeenCalled();
  });
});

describe("cancelExistingFloorAssetUploadAction cleanup outbox", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireUserMock.mockResolvedValue({
      id: "user-1",
      email: "member@example.com",
      accountPlan: "developer",
      billingPlanId: "developer",
    } as never);
    mockAuthorizeWalkthroughAction.mockResolvedValue({
      walkthroughId: "walk-1",
      organizationId: "org-1",
      actorId: "user-1",
      canRead: true,
      canWrite: true,
      canManage: false,
    });
    createClientMock.mockResolvedValue({} as never);
  });

  it("leaves failed object cleanup queued and completes it on an idempotent retry", async () => {
    const paths = ["source.pdf", "first-page.jpg"];
    adminMocks.rpc.mockImplementation(async (name: string) => {
      if (name === "rollback_existing_floor_upload") {
        return { data: paths, error: null };
      }
      if (name === "claim_existing_floor_upload_cleanup_batch") {
        return {
          data: [{
            cleanup_id: "floor-1",
            claim_id: "claim-floor-1",
            object_names: paths,
          }],
          error: null,
        };
      }
      return { data: true, error: null };
    });
    adminMocks.remove
      .mockResolvedValueOnce({ data: null, error: { message: "storage down" } })
      .mockResolvedValue({ data: [], error: null });

    const input = {
      walkthroughId: "walk-1",
      floorId: "floor-1",
      assetId: "asset-1",
    };
    await expect(cancelExistingFloorAssetUploadAction(input)).resolves.toEqual({
      ok: true,
    });
    expect(adminMocks.rpc).not.toHaveBeenCalledWith(
      "complete_existing_floor_upload_cleanup",
      expect.anything(),
    );

    await expect(cancelExistingFloorAssetUploadAction(input)).resolves.toEqual({
      ok: true,
    });
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "complete_existing_floor_upload_cleanup",
      { p_cleanup_id: "floor-1", p_claim_id: "claim-floor-1" },
    );
  });
});

describe("createSignedUploadUrlAction storage path canonicalization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminMocks.from.mockReturnValue({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            or: vi.fn(async () => ({ data: [], error: null })),
          })),
        })),
      })),
    });
    requireUserMock.mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "free",
      billingPlanId: "free",
    } as never);
    mockAuthorizeWalkthroughAction.mockResolvedValue({
      walkthroughId: "walk-1",
      organizationId: null,
      actorId: "user-1",
      canRead: true,
      canWrite: true,
      canManage: true,
    });
  });

  describe("with ids of the desktop app's own (KAL-997)", () => {
    const ids = {
      walkthroughId: "00000000-0000-4000-8000-000000000001",
      floorId: "00000000-0000-4000-8000-000000000002",
      assetId: "00000000-0000-4000-8000-000000000003",
      previewAssetId: "00000000-0000-4000-8000-000000000004",
    };
    type Rows = { walk?: object | null; floor?: object | null; assets?: object[] };
    function known({ walk = null, floor = null, assets = [] }: Rows) {
      adminMocks.from.mockImplementation((table: string) => {
        const query = {
          select: () => query,
          eq: () => query,
          in: async () => ({ data: assets, error: null }),
          or: async () => ({ data: [], error: null }),
          maybeSingle: async () => ({ data: table === "floors" ? floor : walk, error: null }),
        };
        return query;
      });
    }
    const sign = vi.fn();
    const send = (given: object = {}) =>
      createSignedUploadUrlAction({
        fileName: "Plan.pdf", fileSize: 10, fileType: "application/pdf", ids,
        preview: { fileSize: 5, fileType: "image/jpeg", width: 1, height: 2 }, ...given,
      });
    const assets = [{ id: ids.assetId, storage_path: "a/plan.pdf" }, { id: ids.previewAssetId, storage_path: "a/first.jpg" }];

    beforeEach(() => {
      sign.mockReset();
      adminMocks.rpc.mockResolvedValue({ data: true, error: null });
      const none = { eq: () => none, limit: () => none, maybeSingle: async () => ({ data: null, error: null }) };
      createClientMock.mockResolvedValue({
        rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
        from: vi.fn((table: string) =>
          table === "walkthroughs"
            ? { select: () => ({ eq: () => walkthroughCountFilters(async () => ({ count: 0, error: null })) }) }
            : { select: () => none },
        ),
        storage: { from: () => ({ createSignedUploadUrl: sign }) },
      } as never);
    });

    it("makes the walk under them, and leaves it when a link can't be made", async () => {
      known({});
      sign.mockResolvedValue({ data: null, error: { message: "down" } });
      expect((await send()).ok).toBe(false);
      const names = adminMocks.rpc.mock.calls.map(([name]) => name);
      expect(names).toEqual(["create_walkthrough_pdf_upload_scaffold"]);
      expect(adminMocks.rpc.mock.calls[0][1]).toMatchObject({ p_walkthrough_id: ids.walkthroughId, p_floor_id: ids.floorId, p_asset_id: ids.assetId });
    });

    it("goes on when the same request came in twice at once", async () => {
      known({});
      adminMocks.rpc.mockImplementation(async () => {
        known({ walk: { owner_id: "user-1", deleted_at: null }, floor: { active_asset_id: null }, assets });
        return { data: null, error: { message: "duplicate key" } };
      });
      sign.mockResolvedValue({ data: { signedUrl: "https://storage.example/again" }, error: null });
      expect(await send()).toMatchObject({ ok: true, uploadUrl: "https://storage.example/again" });
    });

    it("takes a second register of a whole walk for done, and only then", async () => {
      const register = (activeAssetId: string | null, keepWhenRefused?: boolean) => {
        const row = (table: string) => (table === "floors" ? { active_asset_id: activeAssetId } : null);
        const from = (table: string) => {
          const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: row(table), error: null }) };
          return query;
        };
        createClientMock.mockResolvedValue({ from } as never);
        return registerFloorAssetAction({ ...ids, ...(keepWhenRefused ? { keepWhenRefused } : {}) });
      };
      expect(await register(ids.assetId, true)).toEqual({ ok: true });
      expect((await register(null, true)).ok).toBe(false);
      expect((await register(ids.assetId)).ok).toBe(false);
    });

    it("goes on with a started walk, without the file that got through", async () => {
      known({ walk: { owner_id: "user-1", deleted_at: null }, floor: { active_asset_id: null }, assets });
      sign.mockImplementation(async (path: string) =>
        path.endsWith(".jpg")
          ? { data: { signedUrl: "https://storage.example/first" }, error: null }
          : { data: null, error: { message: "The resource already exists" } },
      );
      expect(await send()).toMatchObject({
        ok: true, walkthroughId: ids.walkthroughId, uploadUrl: "", storagePath: "a/plan.pdf",
        previewUpload: { uploadUrl: "https://storage.example/first" },
      });
      expect(adminMocks.rpc).not.toHaveBeenCalled();
    });

    it("says a whole walk is made already, and a deleted one is gone", async () => {
      known({ walk: { owner_id: "user-1", deleted_at: null }, floor: { active_asset_id: ids.assetId }, assets });
      expect(await send()).toMatchObject({ ok: true, alreadyMade: true });
      known({ walk: { owner_id: "user-1", deleted_at: "2026-12-24" } });
      expect(await send()).toMatchObject({ ok: false, gone: true });
      expect(sign).not.toHaveBeenCalled();
    });

    it("takes no other person's walk, and no made-up ids", async () => {
      known({ walk: { owner_id: "user-2", deleted_at: null }, floor: { active_asset_id: null }, assets });
      expect((await send()).ok).toBe(false);
      known({});
      expect((await send({ ids: { ...ids, floorId: "../x" } })).ok).toBe(false);
      expect((await send({ ids: { ...ids, floorId: ids.assetId } })).ok).toBe(false);
      expect(sign).not.toHaveBeenCalled();
      expect(adminMocks.rpc).not.toHaveBeenCalled();
    });
  });

  it("persists the object path returned by Supabase signed upload creation", async () => {
    adminMocks.rpc.mockImplementation((functionName: string) => {
      if (
        functionName === "create_walkthrough_pdf_upload_scaffold" ||
        functionName === "rebind_walkthrough_upload_scaffold_path" ||
        functionName === "rebind_walkthrough_pdf_preview_path"
      ) {
        return Promise.resolve({ data: true, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    });

    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      from: vi.fn((table: string) => {
        if (table === "walkthroughs") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => walkthroughCountFilters(async () => ({ count: 0, error: null }))),
            })),
          };
        }
        if (table === "organization_members") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  limit: vi.fn(() => ({
                    maybeSingle: vi.fn(() =>
                      Promise.resolve({ data: null, error: null }),
                    ),
                  })),
                })),
              })),
            })),
          };
        }
        return {};
      }),
      storage: {
        from: vi.fn(() => ({
          createSignedUploadUrl: vi.fn((path: string) =>
            Promise.resolve({
              data: {
                signedUrl: "https://storage.example/upload",
                token: "signed-token",
                path: path.replaceAll("%20", " "),
              },
              error: null,
            }),
          ),
        })),
      },
    } as never);

    const result = await createSignedUploadUrlAction({
      fileName: "New document.pdf",
      fileSize: 77_739,
      fileType: "application/pdf",
      preview: {
        fileSize: 20_000,
        fileType: "image/jpeg",
        width: 1_024,
        height: 1_280,
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // KAL-772: the stored name has no space, so Storage returns the same
    // path and the database's %20 rewrite never runs as the person.
    expect(result.storagePath).toMatch(/\/New-document\.pdf$/);
    expect(result.storagePath).not.toContain("%");
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "create_walkthrough_pdf_upload_scaffold",
      expect.objectContaining({
        p_original_filename: "New document.pdf",
        p_storage_path: expect.stringContaining("/New-document.pdf"),
      }),
    );
    expect(adminMocks.rpc).not.toHaveBeenCalledWith(
      "rebind_walkthrough_upload_scaffold_path",
      expect.anything(),
    );
  });

  it("atomically scaffolds and signs a bounded raster child for a PDF", async () => {
    adminMocks.rpc.mockResolvedValue({ data: true, error: null });
    const createSignedUploadUrl = vi.fn(async (path: string) => ({
      data: {
        signedUrl: `https://storage.example/${path}`,
        token: "signed-token",
        path,
      },
      error: null,
    }));
    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      from: vi.fn((table: string) => {
        if (table === "walkthroughs") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => walkthroughCountFilters(async () => ({ count: 0, error: null }))),
            })),
          };
        }
        if (table === "organization_members") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  limit: vi.fn(() => ({
                    maybeSingle: vi.fn(async () => ({
                      data: null,
                      error: null,
                    })),
                  })),
                })),
              })),
            })),
          };
        }
        return {};
      }),
      storage: { from: vi.fn(() => ({ createSignedUploadUrl })) },
    } as never);

    const result = await createSignedUploadUrlAction({
      fileName: "plan.pdf",
      fileSize: 8_731_806,
      fileType: "application/pdf",
      preview: {
        fileSize: 245_000,
        fileType: "image/jpeg",
        width: 1_024,
        height: 1_280,
      },
    } as never);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.previewUpload).toMatchObject({
      assetId: expect.any(String),
      uploadUrl: expect.stringContaining("first-page.jpg"),
      storagePath: expect.stringContaining("first-page.jpg"),
    });
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "create_walkthrough_pdf_upload_scaffold",
      expect.objectContaining({
        p_asset_id: result.assetId,
        p_preview_asset_id: result.previewUpload?.assetId,
        p_preview_width: 1_024,
        p_preview_height: 1_280,
      }),
    );
    expect(createSignedUploadUrl).toHaveBeenCalledTimes(2);
  });

  it("falls back on exact PGRST202 and tells the client not to require a preview", async () => {
    adminMocks.rpc.mockImplementation(async (name: string) =>
      name === "create_walkthrough_pdf_upload_scaffold"
        ? {
            data: null,
            error: { code: "PGRST202", message: "function not in schema cache" },
          }
        : { data: true, error: null },
    );
    const createSignedUploadUrl = vi.fn(async (path: string) => ({
      data: { signedUrl: `https://storage.example/${path}`, path },
      error: null,
    }));
    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      from: vi.fn((table: string) => {
        if (table === "walkthroughs") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => walkthroughCountFilters(async () => ({ count: 0, error: null }))),
            })),
          };
        }
        if (table === "organization_members") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  limit: vi.fn(() => ({
                    maybeSingle: vi.fn(async () => ({ data: null, error: null })),
                  })),
                })),
              })),
            })),
          };
        }
        return {};
      }),
      storage: { from: vi.fn(() => ({ createSignedUploadUrl })) },
    } as never);

    const result = await createSignedUploadUrlAction({
      fileName: "plan.pdf",
      fileSize: 8_731_806,
      fileType: "application/pdf",
      preview: {
        fileSize: 217_992,
        fileType: "image/jpeg",
        width: 990,
        height: 1280,
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.previewPersistence).toBe("legacy");
    expect(result.previewUpload).toBeUndefined();
    expect(createSignedUploadUrl).toHaveBeenCalledTimes(1);
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "create_walkthrough_upload_scaffold",
      expect.objectContaining({ p_format: "pdf" }),
    );
  });

  it("does not downgrade a combined PDF scaffold authorization failure", async () => {
    adminMocks.rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "service role required" },
    });
    const createSignedUploadUrl = vi.fn();
    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      from: vi.fn((table: string) => {
        if (table === "walkthroughs") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => walkthroughCountFilters(async () => ({ count: 0, error: null }))),
            })),
          };
        }
        if (table === "organization_members") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  limit: vi.fn(() => ({
                    maybeSingle: vi.fn(async () => ({ data: null, error: null })),
                  })),
                })),
              })),
            })),
          };
        }
        return {};
      }),
      storage: { from: vi.fn(() => ({ createSignedUploadUrl })) },
    } as never);

    const result = await createSignedUploadUrlAction({
      fileName: "plan.pdf",
      fileSize: 8_731_806,
      fileType: "application/pdf",
      preview: {
        fileSize: 217_992,
        fileType: "image/jpeg",
        width: 990,
        height: 1280,
      },
    });

    expect(result).toEqual({ ok: false, reason: "Couldn’t save this plan. Try again." });
    expect(adminMocks.rpc).not.toHaveBeenCalledWith(
      "create_walkthrough_upload_scaffold",
      expect.anything(),
    );
    expect(createSignedUploadUrl).not.toHaveBeenCalled();
  });
});

describe("createExistingFloorUploadUrlAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireUserMock.mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "free",
      billingPlanId: "free",
    } as never);
    mockAuthorizeWalkthroughAction.mockResolvedValue({
      walkthroughId: "walk-existing",
      organizationId: null,
      actorId: "user-1",
      canRead: true,
      canWrite: true,
      canManage: true,
    });
  });

  it("atomically scaffolds and signs source plus preview for an existing walkthrough PDF", async () => {
    adminMocks.rpc.mockResolvedValue({ data: true, error: null });
    const createSignedUploadUrl = vi.fn(async (path: string) => ({
      data: { signedUrl: `https://storage.example/${path}`, path },
      error: null,
    }));
    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      storage: { from: vi.fn(() => ({ createSignedUploadUrl })) },
    } as never);

    const result = await createExistingFloorUploadUrlAction({
      walkthroughId: "walk-existing",
      floorName: "Level 2",
      levelIndex: 2,
      fileName: "plan.pdf",
      fileSize: 8_731_806,
      fileType: "application/pdf",
      preview: {
        fileSize: 217_992,
        fileType: "image/jpeg",
        width: 990,
        height: 1280,
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "create_existing_floor_pdf_upload_scaffold",
      expect.objectContaining({
        p_walkthrough_id: "walk-existing",
        p_name: "Level 2",
        p_level_index: 2,
        p_preview_width: 990,
        p_preview_height: 1280,
      }),
    );
    expect(createSignedUploadUrl).toHaveBeenCalledTimes(2);
    expect(result.previewUpload?.storagePath).toContain("first-page.jpg");
  });

  it("uses the legacy existing-floor scaffold only for exact PGRST202", async () => {
    adminMocks.rpc.mockImplementation(async (name: string) =>
      name === "create_existing_floor_pdf_upload_scaffold"
        ? {
            data: null,
            error: { code: "PGRST202", message: "function not in schema cache" },
          }
        : { data: true, error: null },
    );
    const createSignedUploadUrl = vi.fn(async (path: string) => ({
      data: { signedUrl: `https://storage.example/${path}`, path },
      error: null,
    }));
    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      storage: { from: vi.fn(() => ({ createSignedUploadUrl })) },
    } as never);

    const result = await createExistingFloorUploadUrlAction({
      walkthroughId: "walk-existing",
      floorName: "Level 2",
      levelIndex: 2,
      fileName: "plan.pdf",
      fileSize: 8_731_806,
      fileType: "application/pdf",
      preview: {
        fileSize: 217_992,
        fileType: "image/jpeg",
        width: 990,
        height: 1280,
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.previewPersistence).toBe("legacy");
    expect(result.previewUpload).toBeUndefined();
    expect(createSignedUploadUrl).toHaveBeenCalledTimes(1);
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "create_existing_floor_upload_scaffold",
      expect.objectContaining({ p_format: "pdf" }),
    );
  });
});

describe("registerFloorAssetAction storage path fallback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminMocks.remove.mockResolvedValue({ data: [], error: null });
    adminMocks.from.mockReturnValue({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            or: vi.fn(async () => ({ data: [], error: null })),
          })),
        })),
      })),
    });
    requireUserMock.mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "free",
      billingPlanId: "free",
    } as never);
    mockAuthorizeWalkthroughAction.mockResolvedValue({
      walkthroughId: "walk-1",
      organizationId: null,
      actorId: "user-1",
      canRead: true,
      canWrite: true,
      canManage: true,
    });
  });

  it("finalizes stale signed uploads whose row kept an encoded storage path", async () => {
    const encodedPath = "user-1/walk-1/source/asset-1/v1/New%20document.pdf";
    const decodedPath = "user-1/walk-1/source/asset-1/v1/New document.pdf";
    const downloadedPaths: string[] = [];
    adminMocks.rpc.mockResolvedValue({ data: true, error: null });

    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      from: vi.fn((table: string) => {
        if (table === "floor_assets") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(() =>
                  Promise.resolve({
                    data: {
                      storage_path: encodedPath,
                      walkthrough_id: "walk-1",
                      floor_id: "floor-1",
                      owner_id: "user-1",
                    },
                    error: null,
                  }),
                ),
              })),
            })),
          };
        }
        return {};
      }),
      storage: {
        from: vi.fn(() => ({
          download: vi.fn((path: string) => {
            downloadedPaths.push(path);
            if (path === decodedPath) {
              return Promise.resolve({
                data: new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
                  type: "application/pdf",
                }),
                error: null,
              });
            }
            return Promise.resolve({
              data: null,
              error: { message: "Object not found" },
            });
          }),
          remove: vi.fn(() => Promise.resolve({ data: [], error: null })),
        })),
      },
    } as never);

    const result = await registerFloorAssetAction({
      walkthroughId: "walk-1",
      floorId: "floor-1",
      assetId: "asset-1",
    });

    expect(result).toEqual({ ok: true });
    expect(downloadedPaths).toEqual([encodedPath, decodedPath]);
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "rebind_walkthrough_upload_scaffold_path",
      expect.objectContaining({ p_storage_path: decodedPath }),
    );
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "finalize_walkthrough_upload_scaffold",
      expect.objectContaining({ p_storage_path: decodedPath }),
    );
  });

  it("rolls back an invalid member-owned upload through the narrow server RPC", async () => {
    const path = "user-1/walkthroughs/walk-1/source/asset-1.pdf";
    const clientRpc = vi.fn().mockResolvedValue({ data: 0, error: null });
    createClientMock.mockResolvedValue({
      rpc: clientRpc,
      from: vi.fn((table: string) => {
        if (table !== "floor_assets") return {};
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(() =>
                Promise.resolve({
                  data: {
                    storage_path: path,
                    walkthrough_id: "walk-1",
                    floor_id: "floor-1",
                    owner_id: "user-1",
                  },
                  error: null,
                }),
              ),
            })),
          })),
        };
      }),
      storage: {
        from: vi.fn(() => ({
          download: vi.fn(() =>
            Promise.resolve({
              data: null,
              error: { message: "Object not found" },
            }),
          ),
        })),
      },
    } as never);
    mockAuthorizeWalkthroughAction.mockResolvedValue({
      walkthroughId: "walk-1",
      organizationId: "org-1",
      actorId: "user-1",
      actorRole: "member",
      canRead: true,
      canWrite: true,
      canManage: false,
    });
    adminMocks.rpc.mockResolvedValue({ data: path, error: null });
    adminMocks.remove.mockResolvedValue({ data: [], error: null });

    const result = await registerFloorAssetAction({
      walkthroughId: "walk-1",
      floorId: "floor-1",
      assetId: "asset-1",
    });

    expect(result).toEqual({ ok: false, reason: "Object not found" });
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "rollback_unfinished_walkthrough_upload",
      {
        p_walkthrough_id: "walk-1",
        p_floor_id: "floor-1",
        p_asset_id: "asset-1",
        p_actor_id: "user-1",
      },
    );
    expect(adminMocks.remove).toHaveBeenCalledWith([path]);
    expect(clientRpc).not.toHaveBeenCalledWith(
      "rollback_unfinished_walkthrough_upload",
      expect.anything(),
    );
  });

  it("validates and finalizes the linked bounded JPEG for a PDF", async () => {
    const sourcePath = "user-1/walk-1/source/asset-1/v1/plan.pdf";
    const previewPath = "user-1/walk-1/raster/preview-1/v1/first-page.jpg";
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x05, 0x00, 0x04, 0x00, 0x03,
      0x01, 0x11, 0x00, 0xff, 0xd9,
    ]);
    const sourceRow = {
      storage_path: sourcePath,
      walkthrough_id: "walk-1",
      floor_id: "floor-1",
      owner_id: "user-1",
      format: "pdf",
    };
    const previewRow = {
      id: "preview-1",
      storage_path: previewPath,
      width: 1024,
      height: 1280,
    };
    const select = vi.fn((columns: string) => {
      const result = columns.includes("owner_id") ? sourceRow : previewRow;
      const terminal = {
        maybeSingle: vi.fn(async () => ({ data: result, error: null })),
      };
      const chain: Record<string, unknown> = {};
      chain.eq = vi.fn(() => chain);
      chain.is = vi.fn(() => terminal);
      chain.maybeSingle = terminal.maybeSingle;
      return chain;
    });
    const download = vi.fn(async (path: string) => {
      if (path === sourcePath) {
        return {
          data: new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
            type: "application/pdf",
          }),
          error: null,
        };
      }
      if (path === previewPath) {
        return { data: new Blob([jpeg], { type: "image/jpeg" }), error: null };
      }
      return { data: null, error: { message: "Object not found" } };
    });
    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      from: vi.fn(() => ({ select })),
      storage: { from: vi.fn(() => ({ download })) },
    } as never);
    adminMocks.rpc.mockImplementation(successfulAdminRpc);

    const result = await registerFloorAssetAction({
      walkthroughId: "walk-1",
      floorId: "floor-1",
      assetId: "asset-1",
    });

    expect(result).toEqual({ ok: true });
    expect(download).toHaveBeenCalledWith(
      previewPath,
      {
        cacheNonce: previewStorageVersionToken.storage_version_token,
      },
      { cache: "no-store" },
    );
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "attest_pdf_first_page_preview_version",
      expect.objectContaining({
        p_storage_version_token:
          previewStorageVersionToken.storage_version_token,
      }),
    );
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "finalize_walkthrough_pdf_upload_scaffold",
      expect.objectContaining({
        p_asset_id: "asset-1",
        p_preview_asset_id: "preview-1",
        p_preview_storage_path: previewPath,
      }),
    );
  });

  it("surfaces cleanup failure when preview attestation rollback cannot remove storage", async () => {
    const sourcePath = "user-1/walk-1/source/asset-1/v1/plan.pdf";
    const previewPath = "user-1/walk-1/raster/preview-1/v1/first-page.jpg";
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x03,
      0x01, 0x11, 0x00, 0xff, 0xd9,
    ]);
    const select = vi.fn((columns: string) => {
      const data = columns.includes("owner_id")
        ? {
            storage_path: sourcePath,
            walkthrough_id: "walk-1",
            floor_id: "floor-1",
            owner_id: "user-1",
            format: "pdf",
          }
        : {
            id: "preview-1",
            storage_path: previewPath,
            width: 1,
            height: 1,
          };
      const chain: Record<string, unknown> = {};
      chain.eq = vi.fn(() => chain);
      chain.is = vi.fn(() => chain);
      chain.maybeSingle = vi.fn(async () => ({ data, error: null }));
      return chain;
    });
    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      from: vi.fn(() => ({ select })),
      storage: {
        from: vi.fn(() => ({
          download: vi.fn(async (path: string) => ({
            data:
              path === sourcePath
                ? new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
                    type: "application/pdf",
                  })
                : new Blob([jpeg], { type: "image/jpeg" }),
            error: null,
          })),
        })),
      },
    } as never);
    adminMocks.rpc.mockImplementation(async (name: string) => {
      if (name === "get_pdf_first_page_preview_storage_version_token") {
        return { data: [previewStorageVersionToken], error: null };
      }
      if (name === "attest_pdf_first_page_preview_version") {
        return {
          data: null,
          error: { code: "XX000", message: "attestation unavailable" },
        };
      }
      if (name === "rollback_unfinished_walkthrough_upload") {
        return { data: sourcePath, error: null };
      }
      return { data: true, error: null };
    });
    adminMocks.remove.mockResolvedValue({
      data: null,
      error: { message: "storage unavailable" },
    });

    await expect(
      registerFloorAssetAction({
        walkthroughId: "walk-1",
        floorId: "floor-1",
        assetId: "asset-1",
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Upload canceled, but storage cleanup failed.",
    });
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "rollback_unfinished_walkthrough_upload",
      expect.objectContaining({ p_asset_id: "asset-1" }),
    );
    expect(adminMocks.remove).toHaveBeenCalledWith([sourcePath]);
    expect(emitObservabilityEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "storage.cleanup.failed",
        workflowId: "asset-1",
      }),
    );
    expect(adminMocks.rpc).not.toHaveBeenCalledWith(
      "finalize_walkthrough_pdf_upload_scaffold",
      expect.anything(),
    );
  });

  it.each([
    {
      label: "new walkthrough",
      register: registerFloorAssetAction,
      combined: "finalize_walkthrough_pdf_upload_scaffold",
      legacy: "finalize_walkthrough_upload_scaffold",
    },
    {
      label: "existing walkthrough",
      register: registerExistingFloorAssetAction,
      combined: "finalize_existing_floor_pdf_upload_scaffold",
      legacy: "finalize_existing_floor_upload_scaffold",
    },
  ])("falls back from the $label combined finalizer only on PGRST202", async ({
    register,
    combined,
    legacy,
  }) => {
    const sourcePath = "user-1/walk-1/source/asset-1/v1/plan.pdf";
    const previewPath = "user-1/walk-1/raster/preview-1/v1/first-page.jpg";
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x05, 0x00, 0x04, 0x00, 0x03,
      0x01, 0x11, 0x00, 0xff, 0xd9,
    ]);
    const select = vi.fn((columns: string) => {
      const result = columns.includes("owner_id")
        ? {
            storage_path: sourcePath,
            walkthrough_id: "walk-1",
            floor_id: "floor-1",
            owner_id: "user-1",
            format: "pdf",
          }
        : {
            id: "preview-1",
            storage_path: previewPath,
            width: 1024,
            height: 1280,
          };
      const chain: Record<string, unknown> = {};
      chain.eq = vi.fn(() => chain);
      chain.is = vi.fn(() => chain);
      chain.maybeSingle = vi.fn(async () => ({ data: result, error: null }));
      return chain;
    });
    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      from: vi.fn(() => ({ select })),
      storage: {
        from: vi.fn(() => ({
          download: vi.fn(async (path: string) => ({
            data:
              path === sourcePath
                ? new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
                    type: "application/pdf",
                  })
                : new Blob([jpeg], { type: "image/jpeg" }),
            error: null,
          })),
        })),
      },
    } as never);
    adminMocks.rpc.mockImplementation(async (name: string) =>
      name === "get_pdf_first_page_preview_storage_version_token"
        ? { data: [previewStorageVersionToken], error: null }
        : name === combined
        ? {
            data: null,
            error: { code: "PGRST202", message: "function not in schema cache" },
          }
        : { data: true, error: null },
    );

    await expect(
      register({
        walkthroughId: "walk-1",
        floorId: "floor-1",
        assetId: "asset-1",
      }),
    ).resolves.toEqual({ ok: true });
    expect(adminMocks.rpc).toHaveBeenCalledWith(legacy, {
      p_walkthrough_id: "walk-1",
      p_floor_id: "floor-1",
      p_asset_id: "asset-1",
      p_actor_id: "user-1",
      p_storage_path: sourcePath,
    });
  });

  it("does not downgrade a combined finalizer authorization failure", async () => {
    const sourcePath = "user-1/walk-1/source/asset-1/v1/plan.pdf";
    const previewPath = "user-1/walk-1/raster/preview-1/v1/first-page.jpg";
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x05, 0x00, 0x04, 0x00, 0x03,
      0x01, 0x11, 0x00, 0xff, 0xd9,
    ]);
    const select = vi.fn((columns: string) => {
      const data = columns.includes("owner_id")
        ? {
            storage_path: sourcePath,
            walkthrough_id: "walk-1",
            floor_id: "floor-1",
            owner_id: "user-1",
            format: "pdf",
          }
        : {
            id: "preview-1",
            storage_path: previewPath,
            width: 1024,
            height: 1280,
          };
      const chain: Record<string, unknown> = {};
      chain.eq = vi.fn(() => chain);
      chain.is = vi.fn(() => chain);
      chain.maybeSingle = vi.fn(async () => ({ data, error: null }));
      return chain;
    });
    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      from: vi.fn(() => ({ select })),
      storage: {
        from: vi.fn(() => ({
          download: vi.fn(async (path: string) => ({
            data:
              path === sourcePath
                ? new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
                    type: "application/pdf",
                  })
                : new Blob([jpeg], { type: "image/jpeg" }),
            error: null,
          })),
        })),
      },
    } as never);
    adminMocks.rpc.mockImplementation(async (name: string) =>
      name === "get_pdf_first_page_preview_storage_version_token"
        ? { data: [previewStorageVersionToken], error: null }
        : name === "attest_pdf_first_page_preview_version"
        ? { data: true, error: null }
        : {
            data: null,
            error: { code: "42501", message: "service role required" },
          },
    );

    await expect(
      registerFloorAssetAction({
        walkthroughId: "walk-1",
        floorId: "floor-1",
        assetId: "asset-1",
      }),
    ).resolves.toEqual({ ok: false, reason: "Couldn’t save this plan. Try again." });
    expect(adminMocks.rpc).not.toHaveBeenCalledWith(
      "finalize_walkthrough_upload_scaffold",
      expect.anything(),
    );
  });

  it.each([
    { data: null, error: { code: "XX000", message: "preview lookup failed" } },
    { data: null, error: null },
  ])("never downgrades a persisted PDF when its preview lookup returns $error", async (previewResult) => {
    const sourcePath = "user-1/walk-1/source/asset-1/v1/plan.pdf";
    const select = vi.fn((columns: string) => {
      const result = columns.includes("owner_id")
        ? {
            data: {
              storage_path: sourcePath,
              walkthrough_id: "walk-1",
              floor_id: "floor-1",
              owner_id: "user-1",
              format: "pdf",
            },
            error: null,
          }
        : previewResult;
      const chain: Record<string, unknown> = {};
      chain.eq = vi.fn(() => chain);
      chain.is = vi.fn(() => chain);
      chain.maybeSingle = vi.fn(async () => result);
      return chain;
    });
    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      from: vi.fn(() => ({ select })),
      storage: {
        from: vi.fn(() => ({
          download: vi.fn(async () => ({
            data: new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
              type: "application/pdf",
            }),
            error: null,
          })),
        })),
      },
    } as never);
    adminMocks.rpc.mockImplementation(async (name: string) => ({
      data:
        name === "rollback_unfinished_walkthrough_upload" ? sourcePath : true,
      error: null,
    }));

    const result = await registerFloorAssetAction({
      walkthroughId: "walk-1",
      floorId: "floor-1",
      assetId: "asset-1",
    });

    if (previewResult.error) {
      expect(result).toEqual({
        ok: false,
        reason: "Could not verify the PDF preview.",
      });
      expect(adminMocks.rpc).toHaveBeenCalledWith(
        "rollback_unfinished_walkthrough_upload",
        expect.objectContaining({ p_asset_id: "asset-1" }),
      );
      expect(adminMocks.rpc).not.toHaveBeenCalledWith(
        "finalize_walkthrough_pdf_upload_scaffold",
        expect.anything(),
      );
    } else {
      expect(adminMocks.rpc).toHaveBeenCalledWith(
        "finalize_walkthrough_pdf_upload_scaffold",
        expect.objectContaining({
          p_preview_asset_id: null,
          p_preview_storage_path: null,
        }),
      );
    }
    expect(adminMocks.rpc).not.toHaveBeenCalledWith(
      "finalize_walkthrough_upload_scaffold",
      expect.anything(),
    );
  });

  it("rolls back a PDF when the uploaded preview dimensions are tampered", async () => {
    const sourcePath = "user-1/walk-1/source/asset-1/v1/plan.pdf";
    const previewPath = "user-1/walk-1/raster/preview-1/v1/first-page.jpg";
    const sourceRow = {
      storage_path: sourcePath,
      walkthrough_id: "walk-1",
      floor_id: "floor-1",
      owner_id: "user-1",
      format: "pdf",
    };
    const previewRow = {
      id: "preview-1",
      storage_path: previewPath,
      width: 1024,
      height: 1280,
    };
    const select = vi.fn((columns: string) => {
      const result = columns.includes("owner_id") ? sourceRow : previewRow;
      const terminal = {
        maybeSingle: vi.fn(async () => ({ data: result, error: null })),
      };
      const chain: Record<string, unknown> = {};
      chain.eq = vi.fn(() => chain);
      chain.is = vi.fn(() => terminal);
      chain.maybeSingle = terminal.maybeSingle;
      return chain;
    });
    const onePixelJpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x03,
      0x01, 0x11, 0x00, 0xff, 0xd9,
    ]);
    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      from: vi.fn(() => ({ select })),
      storage: {
        from: vi.fn(() => ({
          download: vi.fn(async (path: string) => ({
            data:
              path === sourcePath
                ? new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], {
                    type: "application/pdf",
                  })
                : new Blob([onePixelJpeg], { type: "image/jpeg" }),
            error: null,
          })),
        })),
      },
    } as never);
    adminMocks.rpc.mockImplementation(async (name: string) => ({
      data:
        name === "get_pdf_first_page_preview_storage_version_token"
          ? [previewStorageVersionToken]
          : name === "rollback_unfinished_walkthrough_upload"
            ? sourcePath
            : true,
      error: null,
    }));

    const result = await registerFloorAssetAction({
      walkthroughId: "walk-1",
      floorId: "floor-1",
      assetId: "asset-1",
    });

    expect(result).toEqual({
      ok: false,
      reason: "PDF preview dimensions do not match.",
    });
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "rollback_unfinished_walkthrough_upload",
      expect.anything(),
    );
    expect(adminMocks.rpc).not.toHaveBeenCalledWith(
      "finalize_walkthrough_pdf_upload_scaffold",
      expect.anything(),
    );
  });
});

describe("cancelFloorAssetUploadAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminMocks.from.mockReturnValue({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            or: vi.fn(async () => ({ data: [], error: null })),
          })),
        })),
      })),
    });
    requireUserMock.mockResolvedValue({
      id: "user-1",
      email: "member@example.com",
      accountPlan: "developer",
      billingPlanId: "developer",
    } as never);
    mockAuthorizeWalkthroughAction.mockResolvedValue({
      walkthroughId: "walk-1",
      organizationId: "org-1",
      actorId: "user-1",
      actorRole: "member",
      canRead: true,
      canWrite: true,
      canManage: false,
    });
    createClientMock.mockResolvedValue({} as never);
    adminMocks.rpc.mockResolvedValue({
      data: "user-1/walkthroughs/walk-1/source/asset-1.pdf",
      error: null,
    });
    adminMocks.remove.mockResolvedValue({ data: [], error: null });
  });

  it("lets a member cancel only through the actor-bound unfinished scaffold RPC", async () => {
    await expect(
      cancelFloorAssetUploadAction({
        walkthroughId: "walk-1",
        floorId: "floor-1",
        assetId: "asset-1",
      }),
    ).resolves.toEqual({ ok: true });

    expect(mockAuthorizeWalkthroughAction).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-1",
        walkthroughId: "walk-1",
        permission: "write",
      }),
    );
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "rollback_unfinished_walkthrough_upload",
      {
        p_walkthrough_id: "walk-1",
        p_floor_id: "floor-1",
        p_asset_id: "asset-1",
        p_actor_id: "user-1",
      },
    );
  });

  it("removes both source and linked preview objects after cancellation", async () => {
    const sourcePath = "user-1/walk-1/source/asset-1/v1/plan.pdf";
    const previewPath = "user-1/walk-1/raster/preview-1/v1/first-page.jpg";
    adminMocks.from.mockReturnValue({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            or: vi.fn(async () => ({
              data: [
                { storage_path: sourcePath },
                { storage_path: previewPath },
              ],
              error: null,
            })),
          })),
        })),
      })),
    });
    adminMocks.rpc.mockResolvedValue({ data: sourcePath, error: null });

    await expect(
      cancelFloorAssetUploadAction({
        walkthroughId: "walk-1",
        floorId: "floor-1",
        assetId: "asset-1",
      }),
    ).resolves.toEqual({ ok: true });

    expect(adminMocks.remove).toHaveBeenCalledWith([sourcePath]);
    expect(adminMocks.remove).toHaveBeenCalledWith([previewPath]);
  });

  it("returns a typed failure when storage cleanup fails after metadata rollback", async () => {
    const sourcePath = "user-1/walk-1/source/asset-1/v1/plan.pdf";
    adminMocks.rpc.mockResolvedValue({ data: sourcePath, error: null });
    adminMocks.remove.mockResolvedValue({
      data: null,
      error: { message: "storage unavailable" },
    });

    await expect(
      cancelFloorAssetUploadAction({
        walkthroughId: "walk-1",
        floorId: "floor-1",
        assetId: "asset-1",
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Upload canceled, but storage cleanup failed.",
    });
    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "rollback_unfinished_walkthrough_upload",
      expect.objectContaining({ p_asset_id: "asset-1" }),
    );
    expect(emitObservabilityEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "storage.cleanup.failed",
        severity: "warn",
        workflowId: "asset-1",
      }),
    );
  });

  it("repeats an actor-bound cancellation after the soft-deleted parent leaves the read model", async () => {
    mockAuthorizeWalkthroughAction.mockResolvedValue(null);
    const sourcePath = "user-1/walk-1/source/asset-1/v1/plan.pdf";
    adminMocks.rpc.mockResolvedValue({ data: sourcePath, error: null });

    await expect(
      cancelFloorAssetUploadAction({
        walkthroughId: "walk-1",
        floorId: "floor-1",
        assetId: "asset-1",
      }),
    ).resolves.toEqual({ ok: true });

    expect(adminMocks.rpc).toHaveBeenCalledWith(
      "rollback_unfinished_walkthrough_upload",
      expect.objectContaining({ p_actor_id: "user-1" }),
    );
  });
});
