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
});
