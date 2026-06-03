import { describe, expect, it } from "vitest";
import type { ShareLinkRecord } from "@/app/actions/share-actions";
import { buildExpiryPolicy, moveShareLinkToRevoked } from "./share-modal-model";

const link = (id: string): ShareLinkRecord => ({
  id,
  walkthroughId: "walkthrough-1",
  token: `${id}-token`,
  tokenPrefix: id.slice(0, 8),
  url: `https://example.com/share/${id}`,
  createdAt: "2026-05-29T12:00:00.000Z",
  expiresAt: null,
  revokedAt: null,
  viewCount: 0,
  lastViewedAt: null,
});

describe("share modal model", () => {
  it("builds expiry policies from the selected choice", () => {
    expect(buildExpiryPolicy("7d", "")).toBe("7d");
    expect(buildExpiryPolicy("30d", "")).toBe("30d");
    expect(buildExpiryPolicy("never", "")).toBe("never");
    expect(buildExpiryPolicy("custom", "")).toBeNull();
    expect(buildExpiryPolicy("custom", "2026-06-01")).toEqual({
      customExpiresAt: "2026-06-01",
    });
  });

  it("moves a revoked active link into the revoked list", () => {
    const result = moveShareLinkToRevoked({
      active: [link("keep"), link("revoke")],
      revoked: [link("old")],
      shareLinkId: "revoke",
      revokedAt: "2026-05-29T12:05:00.000Z",
    });

    expect(result.active.map((item) => item.id)).toEqual(["keep"]);
    expect(result.revoked.map((item) => item.id)).toEqual(["revoke", "old"]);
    expect(result.revoked[0].revokedAt).toBe("2026-05-29T12:05:00.000Z");
  });
});
