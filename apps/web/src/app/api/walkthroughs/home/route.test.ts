import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { getWalkthroughsPage } from "@/lib/walkthroughs";
import { GET } from "./route";

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@/lib/walkthroughs", async () => {
  const actual = await vi.importActual<typeof import("@/lib/walkthroughs")>(
    "@/lib/walkthroughs",
  );
  return {
    ...actual,
    getWalkthroughsPage: vi.fn(async () => ({
      walkthroughs: [],
      pageInfo: {
        hasNextPage: false,
        nextCursor: null,
      },
    })),
  };
});

const requireUserMock = vi.mocked(requireUser);
const getWalkthroughsPageMock = vi.mocked(getWalkthroughsPage);

describe("home walkthrough list API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requires auth and loads a cursor page", async () => {
    getWalkthroughsPageMock.mockResolvedValueOnce({
      walkthroughs: [
        {
          id: "00000000-0000-4000-8000-000000000011",
          name: "Main house",
          address: null,
          status: "synced",
          updated_at: "2026-05-29T12:00:00Z",
          owner_id: "00000000-0000-4000-8000-000000000101",
          stats: {
            floors: 1,
            nodes: 2,
            notes: 3,
            photos: 4,
            audioMs: 5000,
            fileFormat: "pdf",
          },
        },
      ],
      pageInfo: {
        hasNextPage: true,
        nextCursor: {
          updatedAt: "2026-05-29T12:00:00Z",
          id: "00000000-0000-4000-8000-000000000011",
        },
      },
    });

    const response = await GET(
      new Request(
        "http://localhost/api/walkthroughs/home?limit=25&beforeUpdatedAt=2026-05-28T12%3A00%3A00Z&beforeId=00000000-0000-4000-8000-000000000010",
      ),
    );

    await expect(response.json()).resolves.toEqual({
      walkthroughs: [expect.objectContaining({ name: "Main house" })],
      pageInfo: {
        hasNextPage: true,
        nextCursor: {
          updatedAt: "2026-05-29T12:00:00Z",
          id: "00000000-0000-4000-8000-000000000011",
        },
      },
    });
    expect(requireUserMock).toHaveBeenCalledTimes(1);
    expect(getWalkthroughsPageMock).toHaveBeenCalledWith({
      limit: 25,
      cursor: {
        updatedAt: "2026-05-28T12:00:00Z",
        id: "00000000-0000-4000-8000-000000000010",
      },
    });
  });

  it("returns 400 for invalid cursors", async () => {
    const response = await GET(
      new Request(
        "http://localhost/api/walkthroughs/home?beforeUpdatedAt=2026-05-28T12%3A00%3A00Z",
      ),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Incomplete cursor",
    });
    expect(requireUserMock).toHaveBeenCalledTimes(1);
    expect(getWalkthroughsPageMock).not.toHaveBeenCalled();
  });
});
