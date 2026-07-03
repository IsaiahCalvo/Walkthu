import { describe, expect, it } from "vitest";
import { clientIpFromHeaders, UNKNOWN_IP_BUCKET } from "./request-identity";

function headers(map: Record<string, string>): Headers {
  const h = new Headers();
  for (const [k, v] of Object.entries(map)) h.set(k, v);
  return h;
}

describe("clientIpFromHeaders", () => {
  it("prefers the edge-set x-real-ip", () => {
    expect(
      clientIpFromHeaders(
        headers({ "x-real-ip": "203.0.113.9", "x-forwarded-for": "1.1.1.1" }),
      ),
    ).toBe("203.0.113.9");
  });

  it("uses the RIGHTMOST x-forwarded-for entry, not the spoofable leftmost", () => {
    // An attacker prepends a fake first hop; the real peer is appended last.
    expect(
      clientIpFromHeaders(
        headers({ "x-forwarded-for": "6.6.6.6, 10.0.0.1, 203.0.113.7" }),
      ),
    ).toBe("203.0.113.7");
  });

  it("falls back to a single shared bucket when no trustworthy header exists", () => {
    expect(clientIpFromHeaders(headers({}))).toBe(UNKNOWN_IP_BUCKET);
    expect(clientIpFromHeaders(headers({ "x-forwarded-for": "  , " }))).toBe(
      UNKNOWN_IP_BUCKET,
    );
  });
});
