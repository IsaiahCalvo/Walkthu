import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import {
  createSignedUploadUrlAction,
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

const requireUserMock = vi.mocked(requireUser);
const createClientMock = vi.mocked(createClient);
const mockRpc = vi.fn();
const mockStorageFrom = vi.fn();
const mockWalkthroughCountResult = vi.fn();
const mockWalkthroughIs = vi.fn(() => mockWalkthroughCountResult());
const mockWalkthroughEq = vi.fn(() => ({ is: mockWalkthroughIs }));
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
  });

  it("blocks new floor-plan upload before storage signing when aggregate usage exceeds plan quota", async () => {
    const result = await createSignedUploadUrlAction({
      fileName: "floor.pdf",
      fileSize: 1024,
      fileType: "application/pdf",
    });

    expect(result).toEqual({
      ok: false,
      reason: "This upload would exceed the 2 GB storage limit for your plan.",
    });
    expect(mockWalkthroughSelect).toHaveBeenCalledWith("id", {
      count: "exact",
      head: true,
    });
    expect(mockRpc).toHaveBeenCalledWith("get_walkthrough_storage_usage_bytes");
    expect(mockStorageFrom).not.toHaveBeenCalled();
  });
});

describe("createSignedUploadUrlAction storage path canonicalization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireUserMock.mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "free",
      billingPlanId: "free",
    } as never);
  });

  it("persists the object path returned by Supabase signed upload creation", async () => {
    const insertedRows: Record<string, unknown>[] = [];
    const floorAssetUpdate = vi.fn(() => ({
      eq: vi.fn(() => ({
        eq: vi.fn(() => Promise.resolve({ error: null })),
      })),
    }));

    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      from: vi.fn((table: string) => {
        if (table === "walkthroughs") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                is: vi.fn(() => Promise.resolve({ count: 0, error: null })),
              })),
            })),
            insert: vi.fn((row: Record<string, unknown>) => {
              insertedRows.push(row);
              return Promise.resolve({ error: null });
            }),
            delete: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => Promise.resolve({ error: null })),
              })),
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
        if (table === "floors") {
          return {
            insert: vi.fn((row: Record<string, unknown>) => {
              insertedRows.push(row);
              return Promise.resolve({ error: null });
            }),
            delete: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => Promise.resolve({ error: null })),
              })),
            })),
          };
        }
        if (table === "floor_assets") {
          return {
            insert: vi.fn((row: Record<string, unknown>) => {
              insertedRows.push(row);
              return Promise.resolve({ error: null });
            }),
            update: floorAssetUpdate,
            delete: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => Promise.resolve({ error: null })),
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
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.storagePath).toMatch(/\/New document\.pdf$/);
    expect(result.storagePath).not.toContain("%20");
    expect(floorAssetUpdate).toHaveBeenCalledWith({
      storage_path: result.storagePath,
    });
    expect(insertedRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          original_filename: "New document.pdf",
        }),
      ]),
    );
  });
});

describe("registerFloorAssetAction storage path fallback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireUserMock.mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "free",
      billingPlanId: "free",
    } as never);
  });

  it("finalizes stale signed uploads whose row kept an encoded storage path", async () => {
    const encodedPath =
      "user-1/walk-1/source/asset-1/v1/New%20document.pdf";
    const decodedPath = "user-1/walk-1/source/asset-1/v1/New document.pdf";
    const downloadedPaths: string[] = [];
    const floorAssetUpdate = vi.fn(() => ({
      eq: vi.fn(() => ({
        eq: vi.fn(() => Promise.resolve({ error: null })),
      })),
    }));
    const floorUpdate = vi.fn(() => ({
      eq: vi.fn(() => ({
        eq: vi.fn(() => Promise.resolve({ error: null })),
      })),
    }));

    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      from: vi.fn((table: string) => {
        if (table === "floor_assets") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  maybeSingle: vi.fn(() =>
                    Promise.resolve({
                      data: { storage_path: encodedPath },
                      error: null,
                    }),
                  ),
                })),
              })),
            })),
            update: floorAssetUpdate,
            delete: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => Promise.resolve({ error: null })),
              })),
            })),
          };
        }
        if (table === "floors") {
          return {
            update: floorUpdate,
            delete: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => Promise.resolve({ error: null })),
              })),
            })),
          };
        }
        if (table === "walkthroughs") {
          return {
            delete: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => Promise.resolve({ error: null })),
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
    expect(floorAssetUpdate).toHaveBeenCalledWith({
      storage_path: decodedPath,
    });
    expect(floorUpdate).toHaveBeenCalledWith({ active_asset_id: "asset-1" });
  });
});
