// SHARE-01 / SHARE-02 — pure-function tests for token generation + expiry
// label formatting. The action-level tests live in app/actions.test.ts.

import { describe, it, expect } from "vitest";
import {
  formatExpiryLabel,
  expiryPolicyToTimestamp,
  shareTitle,
} from "./share-links";
import {
  generateShareToken,
  SHARE_TOKEN_LENGTH,
} from "./share-links-server";

describe("generateShareToken", () => {
  it("returns a 32-char URL-safe base64url string", () => {
    const t = generateShareToken();
    expect(t).toHaveLength(SHARE_TOKEN_LENGTH);
    // base64url: A-Z a-z 0-9 - _ — no =, no +, no /
    expect(t).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(t).not.toContain("=");
    expect(t).not.toContain("+");
    expect(t).not.toContain("/");
  });

  it("produces unique tokens across many calls", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      seen.add(generateShareToken());
    }
    expect(seen.size).toBe(200);
  });
});

describe("formatExpiryLabel", () => {
  const now = new Date("2026-04-30T12:00:00Z");

  it("returns 'Never expires' for null", () => {
    expect(formatExpiryLabel(null, now)).toBe("Never expires");
  });

  it("returns 'Expired' for a past timestamp", () => {
    expect(formatExpiryLabel("2026-04-29T12:00:00Z", now)).toBe("Expired");
  });

  it("returns 'Expires in N days' when more than 24h away", () => {
    expect(formatExpiryLabel("2026-05-06T12:00:00Z", now)).toBe(
      "Expires in 6 days",
    );
  });

  it("uses singular 'day' at the boundary", () => {
    expect(formatExpiryLabel("2026-05-01T12:01:00Z", now)).toBe(
      "Expires in 1 day",
    );
  });

  it("returns 'Expires in N hours' under 24h but over 1h", () => {
    expect(formatExpiryLabel("2026-04-30T18:20:00Z", now)).toBe(
      "Expires in 6 hours",
    );
  });

  it("returns 'Expires in N minutes' under 1h", () => {
    expect(formatExpiryLabel("2026-04-30T12:25:00Z", now)).toBe(
      "Expires in 25 minutes",
    );
  });

  it("says the length a link was just made for, not one less", () => {
    expect(formatExpiryLabel("2026-05-07T11:59:58Z", now)).toBe("Expires in 7 days");
    expect(formatExpiryLabel("2026-05-01T11:59:58Z", now)).toBe("Expires in 1 day");
    expect(formatExpiryLabel("2026-04-30T12:59:30Z", now)).toBe("Expires in 1 hour");
    expect(formatExpiryLabel("2026-04-30T12:00:10Z", now)).toBe("Expires in 1 minute");
  });

  it("handles Date input as well as string", () => {
    expect(formatExpiryLabel(new Date("2026-05-06T12:00:00Z"), now)).toBe(
      "Expires in 6 days",
    );
  });
});

describe("expiryPolicyToTimestamp", () => {
  it("returns null for 'never'", () => {
    expect(expiryPolicyToTimestamp("never")).toBeNull();
  });

  it("returns ~7 days from now for '7d'", () => {
    const out = expiryPolicyToTimestamp("7d");
    expect(out).not.toBeNull();
    const delta = Date.parse(out!) - Date.now();
    expect(delta).toBeGreaterThan(6.9 * 24 * 60 * 60 * 1000);
    expect(delta).toBeLessThan(7.1 * 24 * 60 * 60 * 1000);
  });

  it("returns ~30 days from now for '30d'", () => {
    const out = expiryPolicyToTimestamp("30d");
    expect(out).not.toBeNull();
    const delta = Date.parse(out!) - Date.now();
    expect(delta).toBeGreaterThan(29.9 * 24 * 60 * 60 * 1000);
    expect(delta).toBeLessThan(30.1 * 24 * 60 * 60 * 1000);
  });

  it("rejects past custom expiry", () => {
    const past = new Date(Date.now() - 1000).toISOString();
    expect(expiryPolicyToTimestamp({ customExpiresAt: past })).toBeNull();
  });

  it("accepts future custom expiry", () => {
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    expect(expiryPolicyToTimestamp({ customExpiresAt: future })).toBe(
      future,
    );
  });

  it("rejects custom expiry beyond 30 days", () => {
    const future = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000).toISOString();
    expect(expiryPolicyToTimestamp({ customExpiresAt: future })).toBeNull();
  });

  it("rejects unparseable custom expiry", () => {
    expect(
      expiryPolicyToTimestamp({ customExpiresAt: "not a date" }),
    ).toBeNull();
  });
});

describe("shareTitle", () => {
  it("names the walk, then the app", () => {
    expect(shareTitle("Collier NYC ", false)).toBe("Collier NYC · Walkthru");
    expect(shareTitle("Collier NYC", true)).toBe("Collier NYC · Walkthru Nightly");
    expect(shareTitle("  ", false)).toBe("Walkthru");
    expect(shareTitle(null, true)).toBe("Walkthru Nightly");
  });
});
