import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import {
  createSignedUploadUrlForPinMediaAction,
  createSignedUploadUrlForWalkthroughMediaAction,
} from "./media-actions";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(),
}));

const requireUserMock = vi.mocked(requireUser);
const createClientMock = vi.mocked(createClient);
const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockStorageFrom = vi.fn();

function createSigningFailureClient() {
  const mediaUpdates: unknown[] = [];
  const mediaDelete = vi.fn();
  const createSignedUploadUrl = vi.fn().mockResolvedValue({
    data: null,
    error: { message: "signing unavailable" },
  });

  const from = vi.fn((table: string) => {
    const builder: Record<string, unknown> = {};
    const result = () => {
      if (table === "nodes") {
        return {
          data: {
            id: "node-1",
            walkthrough_id: "walkthrough-1",
            floor_id: "floor-1",
          },
          error: null,
        };
      }
      if (table === "walkthroughs") {
        return { data: { id: "walkthrough-1" }, error: null };
      }
      if (table === "audio_recordings") {
        return { data: null, error: null };
      }
      return { data: null, error: null };
    };

    for (const method of ["select", "eq", "is", "order", "limit"] as const) {
      builder[method] = vi.fn(() => builder);
    }
    builder.insert = vi.fn(() => builder);
    builder.update = vi.fn((payload: unknown) => {
      if (table === "media_assets") mediaUpdates.push(payload);
      return builder;
    });
    builder.delete = mediaDelete.mockImplementation(() => builder);
    builder.single = vi.fn(async () => result());
    builder.maybeSingle = vi.fn(async () => result());
    builder.then = (
      resolve: (value: { data: unknown; error: null }) => unknown,
      reject: (reason: unknown) => unknown,
    ) => Promise.resolve(result()).then(resolve, reject);
    return builder;
  });

  return {
    client: {
      rpc: vi.fn().mockResolvedValue({ data: 0, error: null }),
      from,
      storage: { from: vi.fn(() => ({ createSignedUploadUrl })) },
    },
    createSignedUploadUrl,
    mediaDelete,
    mediaUpdates,
  };
}

describe("media upload quota actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireUserMock.mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "free",
      billingPlanId: "free",
    } as never);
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

  it("blocks pin media before DB or storage signing when aggregate usage is over quota", async () => {
    const result = await createSignedUploadUrlForPinMediaAction({
      nodeId: "node-1",
      kind: "photo",
      fileName: "photo.jpg",
      fileSize: 1024,
      fileType: "image/jpeg",
    });

    expect(result).toEqual({
      ok: false,
      reason: "This upload would exceed the 2 GB storage limit for your plan.",
    });
    expect(mockRpc).toHaveBeenCalledWith("get_walkthrough_storage_usage_bytes");
    expect(mockFrom).not.toHaveBeenCalled();
    expect(mockStorageFrom).not.toHaveBeenCalled();
  });

  it("blocks walkthrough media through the same aggregate quota helper", async () => {
    const result = await createSignedUploadUrlForWalkthroughMediaAction({
      walkthroughId: "walkthrough-1",
      kind: "photo",
      fileName: "site.jpg",
      fileSize: 1024,
      fileType: "image/jpeg",
    });

    expect(result).toEqual({
      ok: false,
      reason: "This upload would exceed the 2 GB storage limit for your plan.",
    });
    expect(mockRpc).toHaveBeenCalledWith("get_walkthrough_storage_usage_bytes");
    expect(mockFrom).not.toHaveBeenCalled();
    expect(mockStorageFrom).not.toHaveBeenCalled();
  });

  it.each([
    [
      "pin",
      () =>
        createSignedUploadUrlForPinMediaAction({
          nodeId: "node-1",
          kind: "photo",
          fileName: "photo.jpg",
          fileSize: 1024,
          fileType: "image/jpeg",
        }),
    ],
    [
      "walkthrough",
      () =>
        createSignedUploadUrlForWalkthroughMediaAction({
          walkthroughId: "walkthrough-1",
          kind: "photo",
          fileName: "photo.jpg",
          fileSize: 1024,
          fileType: "image/jpeg",
        }),
    ],
  ])("soft-tombstones %s metadata when signing fails", async (_name, action) => {
    const fake = createSigningFailureClient();
    createClientMock.mockResolvedValue(fake.client as never);

    await expect(action()).resolves.toEqual({
      ok: false,
      reason: "signing unavailable",
    });

    expect(fake.createSignedUploadUrl).toHaveBeenCalledOnce();
    expect(fake.mediaDelete).not.toHaveBeenCalled();
    expect(fake.mediaUpdates).toHaveLength(1);
    expect(fake.mediaUpdates[0]).toEqual({
      deleted_at: expect.any(String),
    });
  });
});
