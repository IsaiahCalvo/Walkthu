import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { getWalkthroughDetails } from "@/lib/walkthroughs";
import { GET } from "./route";

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@/lib/walkthroughs", () => ({
  getWalkthroughDetails: vi.fn(async () => ({
    id: "walkthrough-1",
    detailLevel: "initial",
    nodeContentAuditComplete: true,
  })),
}));

const requireUserMock = vi.mocked(requireUser);
const getWalkthroughDetailsMock = vi.mocked(getWalkthroughDetails);

describe("walkthrough details API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("serves one private initial-details path with server timing", async () => {
    const response = await GET(
      new Request(
        "http://localhost/api/walkthroughs/walkthrough-1/details?level=initial",
      ),
      { params: Promise.resolve({ id: "walkthrough-1" }) },
    );

    expect(requireUserMock).toHaveBeenCalledTimes(1);
    expect(getWalkthroughDetailsMock).toHaveBeenCalledWith("walkthrough-1", {
      detailLevel: "initial",
    });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("server-timing")).toContain("details;dur=");
    await expect(response.json()).resolves.toEqual({
      details: expect.objectContaining({
        id: "walkthrough-1",
        detailLevel: "initial",
        nodeContentAuditComplete: true,
      }),
    });
  });
});
