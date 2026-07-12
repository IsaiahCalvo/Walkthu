import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolvePublicShareWalkthrough } from "@/lib/public-share-walkthrough";
import { GET } from "./route";

vi.mock("@/lib/public-share-walkthrough", () => ({
  resolvePublicShareWalkthrough: vi.fn(),
}));

const resolvePublicShareWalkthroughMock = vi.mocked(
  resolvePublicShareWalkthrough,
);

describe("public share details API", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns no-store token-bound details", async () => {
    resolvePublicShareWalkthroughMock.mockResolvedValueOnce({
      details: { id: "walk-1" } as never,
      linkMeta: { createdAt: null, expiresAt: null },
    });

    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ token: "share-token" }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("server-timing")).toContain("share;dur=");
    await expect(response.json()).resolves.toMatchObject({
      details: { id: "walk-1" },
    });
  });

  it("returns 404 for invalid, expired, or revoked tokens", async () => {
    resolvePublicShareWalkthroughMock.mockResolvedValueOnce(null);

    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ token: "missing" }),
    });

    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
