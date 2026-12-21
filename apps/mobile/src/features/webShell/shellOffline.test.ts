import { describe, expect, it } from "vitest";
import { phoneIsBackOnline, phoneIsOffline } from "./shellOffline";

describe("web screens and the phone's own screens offline", () => {
  it("counts a load failure as offline only when the phone says so", () => {
    expect(phoneIsOffline({ isConnected: false })).toBe(true);
    expect(phoneIsOffline({ isConnected: true, isInternetReachable: false })).toBe(true);
    expect(phoneIsOffline({ isConnected: true, isInternetReachable: true })).toBe(false);
    expect(phoneIsOffline({ isConnected: null, isInternetReachable: null })).toBe(false);
  });

  it("offers the full app again only once the internet is reachable", () => {
    expect(phoneIsBackOnline({ isConnected: true, isInternetReachable: true })).toBe(true);
    expect(phoneIsBackOnline({ isConnected: true, isInternetReachable: null })).toBe(true);
    expect(phoneIsBackOnline({ isConnected: true, isInternetReachable: false })).toBe(false);
    expect(phoneIsBackOnline({ isConnected: false })).toBe(false);
  });
});
