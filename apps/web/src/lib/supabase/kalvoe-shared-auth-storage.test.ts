// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://walkthru.kalvoe.com/"}
import { afterEach, describe, expect, it, vi } from "vitest";
import { stringToBase64URL } from "@supabase/ssr";
import { browserAuthCookies, readSharedAuth, sharedAuthWrites, sharedServerCookies, SHARED_AUTH_KEY, SHARED_ISSUER, usesSharedAuth, watchSharedAccount } from "./kalvoe-shared-auth-storage";

const issuer = `https://${SHARED_ISSUER}`;
const legacy = "sb-cvamwtpsuvxvjdnotbeg-auth-token";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sharedAuthWrites(null).forEach(({ name }) => {
    document.cookie = `${name}=; Domain=.kalvoe.com; Path=/; Max-Age=0; Secure`;
    document.cookie = `${name}=; Path=/; Max-Age=0; Secure`;
  });
  document.cookie = `${legacy}=; Path=/; Max-Age=0`;
  document.cookie = "wt_guest_auth=; Path=/; Max-Age=0; Secure";
  document.cookie = "wt_preview_signed_out=; Path=/; Max-Age=0";
});

describe("Kal Voe session cookies", () => {
  it("uses only the Kal Voe domains and shared issuer", () => {
    expect(usesSharedAuth(issuer, "kalvoe.com")).toBe(true);
    expect(usesSharedAuth(issuer, "walkthru.kalvoe.com")).toBe(true);
    expect(usesSharedAuth(issuer, "xkalvoe.com")).toBe(false);
    expect(usesSharedAuth(issuer, "kalvoe.com.pages.dev")).toBe(false);
    expect(usesSharedAuth("https://other.supabase.co", "kalvoe.com")).toBe(false);
  });

  it("writes stable UTF-8 chunks and reads chunks split inside an escape from another app", () => {
    const value = JSON.stringify({ user: "試🙂".repeat(800), access_token: "test" });
    const writes = sharedAuthWrites(value);
    const active = writes.filter(({ options }) => options.maxAge);
    expect(active[0]).toMatchObject({
      name: "kv_sb_auth.0", options: { domain: ".kalvoe.com", path: "/", maxAge: 34_560_000, sameSite: "lax", secure: true },
    });
    for (const chunk of active) expect(encodeURIComponent(chunk.value).length).toBeLessThanOrEqual(3000);
    const raw = encodeURIComponent(value);
    const split = raw.match(/.{1,3000}/g) ?? [];
    expect(readSharedAuth(split.map((part, index) => `kv_sb_auth.${index}=${part}`).join("; "))).toBe(value);
  });

  it("migrates legacy storage and clears every chunk on sign-out", () => {
    const value = '{"access_token":"legacy"}';
    localStorage.setItem(legacy, value);
    const browser = browserAuthCookies(issuer);
    expect(browser.getAll()).toContainEqual({ name: SHARED_AUTH_KEY, value });
    expect(readSharedAuth(document.cookie)).toBe(value);
    expect(localStorage.getItem(legacy)).toBeNull();
    const server = sharedServerCookies(issuer, window.location.hostname, document.cookie)!;
    expect(server.read([])).toContainEqual({ name: SHARED_AUTH_KEY, value });
    expect(sharedAuthWrites(null)).toHaveLength(17);
    localStorage.setItem(legacy, value);
    browser.setAll([{ name: SHARED_AUTH_KEY, value: "", options: { maxAge: 0 } }]);
    expect(readSharedAuth(document.cookie)).toBeNull();
    expect(localStorage.getItem(legacy)).toBeNull();
  });

  it("keeps a guest session in Walkthru's host-only cookie", () => {
    const value = '{"user":{"is_anonymous":true}}';
    const browser = browserAuthCookies(issuer);
    browser.setAll([{ name: SHARED_AUTH_KEY, value, options: {} }]);
    expect(readSharedAuth(document.cookie)).toBeNull();
    expect(document.cookie).toContain("wt_guest_auth=");
    expect(browser.getAll()).toContainEqual({ name: SHARED_AUTH_KEY, value });
  });

  it("keeps preview sessions on the preview host", () => {
    vi.stubGlobal("window", { location: { hostname: "walkthru.pages.dev" } });
    localStorage.setItem(legacy, '{"access_token":"preview"}');
    expect(browserAuthCookies(issuer).getAll()).toContainEqual({ name: legacy, value: '{"access_token":"preview"}' });
    expect(readSharedAuth(document.cookie)).toBeNull();
    expect(localStorage.getItem(SHARED_AUTH_KEY)).toBe('{"access_token":"preview"}');
    expect(localStorage.getItem(legacy)).toBeNull();
    const server = sharedServerCookies(issuer, "walkthru.pages.dev", "")!;
    const expiry = server.write([{ name: legacy, value: "", options: { maxAge: 0 } }], []);
    expect(expiry).toContainEqual(expect.objectContaining({ name: "wt_preview_signed_out", value: "1" }));
    document.cookie = `${legacy}=; Path=/; Max-Age=0`;
    document.cookie = "wt_preview_signed_out=1; Path=/";
    expect(browserAuthCookies(issuer).getAll().some(({ name }) => name === legacy)).toBe(false);
    expect(localStorage.getItem(SHARED_AUTH_KEY)).toBeNull();
  });

  it("converts an old SSR cookie into raw auth, and sees a sign-out in the same request", () => {
    const session = '{"access_token":"existing"}';
    const server = sharedServerCookies(issuer, "kalvoe.com", "")!;
    const entries = [{ name: legacy, value: `base64-${stringToBase64URL(session)}` }];
    expect(server.read(entries)).toContainEqual({ name: SHARED_AUTH_KEY, value: session });
    server.write([{ name: SHARED_AUTH_KEY, value: "", options: { maxAge: 0 } }], entries);
    expect(server.read(entries).some(({ name }) => name === SHARED_AUTH_KEY)).toBe(false);
  });
});

it.each(["sign out", "switch users"])("reconciles shared tabs on %s", (change) => {
  const storage = browserAuthCookies(issuer);
  function setAccount(id: string, token: string) {
    storage.setAll([{ name: SHARED_AUTH_KEY, value: JSON.stringify({
      user: { id }, access_token: token,
    }), options: {} }]);
  }
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  setAccount("olive", "first");
  const refresh = vi.fn();
  const stop = watchSharedAccount(refresh);
  try {
    setAccount("olive", "refreshed");
    window.dispatchEvent(new Event("focus"));
    expect(refresh).not.toHaveBeenCalled();

    if (change === "sign out") {
      storage.setAll([{ name: SHARED_AUTH_KEY, value: "", options: { maxAge: 0 } }]);
      document.dispatchEvent(new Event("visibilitychange"));
    } else {
      setAccount("vera", "new");
      window.dispatchEvent(new Event("focus"));
    }
    expect(refresh).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("focus"));
    expect(refresh).toHaveBeenCalledTimes(1);
  } finally {
    stop();
    vi.restoreAllMocks();
  }
});
