import { afterEach, expect, it, vi } from "vitest";
import { expiryPolicyToTimestamp, MAX_SHARE_LINK_EXPIRY_MS } from "@/lib/share-links";
import { customExpiryDayRange, endOfLocalDay, withLocalEndOfDay } from "./share-expiry-day";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("accepts today and tomorrow in a US evening until the chosen local day ends (#646)", () => {
  vi.stubEnv("TZ", "America/Los_Angeles");
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-04T04:00:00.000Z"));
  const policy = withLocalEndOfDay({ customExpiresAt: "2026-12-03" })!;
  expect(expiryPolicyToTimestamp(policy)).toBe("2026-12-04T07:59:59.999Z");
  expect(expiryPolicyToTimestamp(withLocalEndOfDay({ customExpiresAt: "2026-12-04" })!)).toBe("2026-12-05T07:59:59.999Z");
  vi.setSystemTime(new Date("2026-12-04T08:00:00.000Z"));
  expect(expiryPolicyToTimestamp(policy)).toBeNull();
});

it("keeps the last offered local day inside the cap when clocks fall back", () => {
  vi.stubEnv("TZ", "America/New_York");
  vi.useFakeTimers();
  const now = new Date("2026-10-17T04:05:00.000Z");
  vi.setSystemTime(now);
  const { min, max } = customExpiryDayRange(now);
  expect({ min, max }).toEqual({ min: "2026-10-17", max: "2026-11-14" });
  expect(expiryPolicyToTimestamp(withLocalEndOfDay({ customExpiresAt: max })!)).not.toBeNull();
  expect(expiryPolicyToTimestamp(withLocalEndOfDay({ customExpiresAt: "2026-11-15" })!)).toBeNull();
  expect(expiryPolicyToTimestamp("30d")).toBe(new Date(now.getTime() + MAX_SHARE_LINK_EXPIRY_MS).toISOString());
});

it("rejects invalid calendar dates instead of rolling them into March", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-02-20T17:00:00.000Z"));
  expect(endOfLocalDay("2027-02-29")).toBeNull();
  expect(withLocalEndOfDay({ customExpiresAt: "2027-02-29" })).toBeNull();
  expect(expiryPolicyToTimestamp({ customExpiresAt: "2027-02-29" })).toBeNull();
});
