import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { refreshWalkthroughAssetUrls } from "@/lib/walkthrough-read-model/asset-url-refresh";
import { createClient } from "@/utils/supabase/server";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({ from: vi.fn() })),
}));

vi.mock("@/lib/walkthrough-read-model/asset-url-refresh", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/walkthrough-read-model/asset-url-refresh")
  >("@/lib/walkthrough-read-model/asset-url-refresh");
  return {
    ...actual,
    refreshWalkthroughAssetUrls: vi.fn(async () => ({
      urls: [
        {
          storagePath: "media/photo.jpg",
          signedUrl: "https://signed.test/media/photo.jpg",
          signedUrlExpiresAt: "2026-05-30T12:00:00.000Z",
        },
      ],
    })),
  };
});

const requireUserMock = vi.mocked(requireUser);
const createClientMock = vi.mocked(createClient);
const refreshWalkthroughAssetUrlsMock = vi.mocked(refreshWalkthroughAssetUrls);

describe("walkthrough asset URLs API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requires auth and refreshes owned asset storage paths", async () => {
    const supabase = { from: vi.fn() };
    createClientMock.mockResolvedValueOnce(supabase as never);

    const response = await POST(
      new Request(
        "http://localhost/api/walkthroughs/walkthrough-1/asset-urls",
        {
          method: "POST",
          body: JSON.stringify({
            storagePaths: ["media/photo.jpg", "media/photo.jpg"],
          }),
        },
      ),
      { params: Promise.resolve({ id: "walkthrough-1" }) },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      urls: [
        {
          storagePath: "media/photo.jpg",
          signedUrl: "https://signed.test/media/photo.jpg",
          signedUrlExpiresAt: "2026-05-30T12:00:00.000Z",
        },
      ],
    });
    expect(requireUserMock).toHaveBeenCalledTimes(1);
    expect(refreshWalkthroughAssetUrlsMock).toHaveBeenCalledWith({
      supabase,
      walkthroughId: "walkthrough-1",
      ownerId: "user-1",
      storagePaths: ["media/photo.jpg"],
    });
  });

  it("returns 400 for invalid request bodies", async () => {
    const response = await POST(
      new Request(
        "http://localhost/api/walkthroughs/walkthrough-1/asset-urls",
        {
          method: "POST",
          body: JSON.stringify({ storagePaths: "media/photo.jpg" }),
        },
      ),
      { params: Promise.resolve({ id: "walkthrough-1" }) },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Invalid storagePaths",
    });
    expect(requireUserMock).toHaveBeenCalledTimes(1);
    expect(createClientMock).not.toHaveBeenCalled();
    expect(refreshWalkthroughAssetUrlsMock).not.toHaveBeenCalled();
  });
});
