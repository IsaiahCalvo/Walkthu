import { describe, expect, it } from "vitest";
import {
  cleanGuestName,
  guestLinkUrl,
  guestTokenFromHash,
  isGuestLinkExpiry,
  isGuestLinkLive,
} from "./guest-links";

const token = "a".repeat(32) + "0123456789abcdef".repeat(2);

describe("guest links", () => {
  it("puts the secret in the fragment and reads it back", () => {
    const url = guestLinkUrl("https://walkthru.app/", token);
    expect(url).toBe(`https://walkthru.app/guest#token=${token}`);
    expect(guestTokenFromHash(new URL(url).hash)).toBe(token);
    expect(guestTokenFromHash(`#${token.toUpperCase()}`)).toBe(token);
  });

  it("refuses anything that is not a secret", () => {
    for (const bad of ["", "#", "#abc", `#${token}x`, `#${"g".repeat(64)}`, null, undefined]) {
      expect(guestTokenFromHash(bad)).toBeNull();
    }
  });

  it("cleans names", () => {
    expect(cleanGuestName("  Gus\u0007 ")).toBe("Gus");
    expect(cleanGuestName("x".repeat(80))).toHaveLength(60);
    expect(cleanGuestName("   ")).toBe("");
  });

  it("knows the expiry words the database takes", () => {
    expect(isGuestLinkExpiry("1 week")).toBe(true);
    expect(isGuestLinkExpiry("3 days")).toBe(false);
  });

  it("tells live links from ended ones", () => {
    const now = Date.parse("2026-11-16T00:00:00Z");
    expect(isGuestLinkLive({ revokedAt: null, expiresAt: "2026-11-17T00:00:00Z" }, now)).toBe(true);
    expect(isGuestLinkLive({ revokedAt: null, expiresAt: "2026-11-15T00:00:00Z" }, now)).toBe(false);
    expect(isGuestLinkLive({ revokedAt: "2026-11-15T00:00:00Z", expiresAt: "2026-11-17T00:00:00Z" }, now)).toBe(false);
  });
});
