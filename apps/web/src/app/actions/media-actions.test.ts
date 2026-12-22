import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { resolveR2ReadUrl } from "@/lib/r2/r2-reads";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";
import {
  createSignedUploadUrlForPinMediaAction,
  createSignedUploadUrlForWalkthroughMediaAction,
  getSignedReadUrlForMediaAssetAction,
} from "./media-actions";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(),
}));

vi.mock("@/lib/r2/r2-reads", () => ({
  resolveR2ReadUrl: vi.fn(async () => null),
}));

vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: vi.fn(async () => ({ walkthroughId: "walk-1" })),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(),
}));

const requireUserMock = vi.mocked(requireUser);
const resolveR2ReadUrlMock = vi.mocked(resolveR2ReadUrl);
const authorizeWalkthroughActionMock = vi.mocked(authorizeWalkthroughAction);
const createClientMock = vi.mocked(createClient);
const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockStorageFrom = vi.fn();

describe("media upload quota actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveR2ReadUrlMock.mockResolvedValue(null);
    authorizeWalkthroughActionMock.mockResolvedValue({
      walkthroughId: "walk-1",
    } as never);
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

  it("keeps the database's own words out when the quota check itself fails", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { message: "permission denied for schema walkthru" },
    });
    const clip = {
      nodeId: "node-1",
      kind: "audio" as const,
      fileName: "clip.m4a",
      fileSize: 1024,
      fileType: "audio/mp4",
    };
    expect(await createSignedUploadUrlForPinMediaAction(clip)).toEqual({
      ok: false,
      reason: "Couldn’t check your storage. Try again.",
    });

    // No answer is not a no: the device keeps the file and tries again.
    mockRpc.mockResolvedValue({ data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } });
    await expect(createSignedUploadUrlForPinMediaAction(clip)).rejects.toThrow("The server is busy.");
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
});

describe("getSignedReadUrlForMediaAssetAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireUserMock.mockResolvedValue({
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "free",
      billingPlanId: "free",
    } as never);
    authorizeWalkthroughActionMock.mockResolvedValue({
      walkthroughId: "walk-1",
    } as never);
    resolveR2ReadUrlMock.mockResolvedValue(null);
  });

  function mockMediaReadClient({
    storagePath = "u/w/media/photo.jpg",
    signedUrl = "https://supabase.test/storage/v1/object/sign/walkthrough-assets/u/w/media/photo.jpg?token=s",
    signError = null as { message: string } | null,
  } = {}) {
    const createSignedUrl = vi.fn(async () => ({
      data: signError ? null : { signedUrl },
      error: signError,
    }));
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      is: vi.fn(() => query),
      single: vi.fn(async () => ({
        data: { storage_path: storagePath, walkthrough_id: "walk-1" },
        error: null,
      })),
    };
    createClientMock.mockResolvedValue({
      from: vi.fn(() => query),
      storage: {
        from: vi.fn(() => ({ createSignedUrl })),
      },
    } as never);
    return { createSignedUrl };
  }

  it("serves the Cloudflare R2 copy after user Storage signing succeeds", async () => {
    const { createSignedUrl } = mockMediaReadClient();
    resolveR2ReadUrlMock.mockResolvedValueOnce(
      "https://acct.r2.cloudflarestorage.com/b/walkthrough-assets/u/w/media/photo.jpg?X-Amz-Signature=ok",
    );

    const result = await getSignedReadUrlForMediaAssetAction({
      mediaAssetId: "media-1",
    });

    expect(createSignedUrl).toHaveBeenCalledWith("u/w/media/photo.jpg", 900);
    expect(resolveR2ReadUrlMock).toHaveBeenCalledWith("u/w/media/photo.jpg", 900);
    expect(result).toEqual({
      ok: true,
      signedReadUrl:
        "https://acct.r2.cloudflarestorage.com/b/walkthrough-assets/u/w/media/photo.jpg?X-Amz-Signature=ok",
    });
  });

  it("falls back to Supabase Storage when R2 returns null or throws", async () => {
    mockMediaReadClient();
    resolveR2ReadUrlMock.mockResolvedValueOnce(null);

    const miss = await getSignedReadUrlForMediaAssetAction({
      mediaAssetId: "media-1",
    });
    expect(miss).toEqual({
      ok: true,
      signedReadUrl:
        "https://supabase.test/storage/v1/object/sign/walkthrough-assets/u/w/media/photo.jpg?token=s",
    });

    resolveR2ReadUrlMock.mockRejectedValueOnce(new Error("r2 down"));
    const errored = await getSignedReadUrlForMediaAssetAction({
      mediaAssetId: "media-1",
    });
    expect(errored).toEqual({
      ok: true,
      signedReadUrl:
        "https://supabase.test/storage/v1/object/sign/walkthrough-assets/u/w/media/photo.jpg?token=s",
    });
  });

  it("never calls R2 when Storage signing fails or walkthrough access is denied", async () => {
    mockMediaReadClient({ signError: { message: "denied" } });
    const signFailed = await getSignedReadUrlForMediaAssetAction({
      mediaAssetId: "media-1",
    });
    expect(signFailed).toEqual({ ok: false, reason: "Couldn’t open the file. Try again." });
    expect(resolveR2ReadUrlMock).not.toHaveBeenCalled();

    mockMediaReadClient();
    authorizeWalkthroughActionMock.mockResolvedValueOnce(null as never);
    const accessDenied = await getSignedReadUrlForMediaAssetAction({
      mediaAssetId: "media-1",
    });
    expect(accessDenied).toEqual({ ok: false, reason: "Media asset not found." });
    expect(resolveR2ReadUrlMock).not.toHaveBeenCalled();
  });
});
