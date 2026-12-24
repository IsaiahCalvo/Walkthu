import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import {
  getWalkthroughDetails,
  getWalkthroughRest,
  WalkthroughFloorsLoadError,
} from "@/lib/walkthroughs";
import { GET } from "./route";

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@/lib/walkthroughs", async () => {
  const { WalkthroughFloorsLoadError } = await import(
    "@/lib/walkthrough-read-model/details-errors"
  );
  return {
    WalkthroughFloorsLoadError,
    getWalkthroughRest: vi.fn(async () => ({ id: "walkthrough-1", detailLevel: "rest" })),
    getWalkthroughDetails: vi.fn(async () => ({
      id: "walkthrough-1",
      detailLevel: "initial",
      nodeContentAuditComplete: true,
    })),
  };
});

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

  it("answers level=rest with the second load only, and 404 when the walk is gone (KAL-982)", async () => {
    const ask = () =>
      GET(new Request("http://localhost/api/walkthroughs/walkthrough-1/details?level=rest"), {
        params: Promise.resolve({ id: "walkthrough-1" }),
      });
    const response = await ask();
    expect(requireUserMock).toHaveBeenCalledTimes(1);
    expect(getWalkthroughDetailsMock).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toEqual({ details: { id: "walkthrough-1", detailLevel: "rest" } });

    vi.mocked(getWalkthroughRest).mockResolvedValueOnce(null);
    expect((await ask()).status).toBe(404);
  });

  it("does not open a walk that is in Archive (#1079)", async () => {
    getWalkthroughDetailsMock.mockResolvedValueOnce({
      id: "walkthrough-1",
      archivedAt: "2026-12-20T00:00:00Z",
    } as unknown as Awaited<ReturnType<typeof getWalkthroughDetails>>);
    const response = await GET(
      new Request("http://localhost/api/walkthroughs/walkthrough-1/details?level=initial"),
      { params: Promise.resolve({ id: "walkthrough-1" }) },
    );
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ reason: "archived" });
  });

  it("returns 503 instead of empty floors when the floors query fails (#417)", async () => {
    getWalkthroughDetailsMock.mockRejectedValueOnce(
      new WalkthroughFloorsLoadError("walkthrough-1", { message: "502" }),
    );

    const response = await GET(
      new Request(
        "http://localhost/api/walkthroughs/walkthrough-1/details?level=initial",
      ),
      { params: Promise.resolve({ id: "walkthrough-1" }) },
    );

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual({
      error: "Couldn’t load floor plans. Try again.",
    });
  });
});
