import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { createSignedUploadUrlAction } from "./walkthrough-upload-actions";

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
