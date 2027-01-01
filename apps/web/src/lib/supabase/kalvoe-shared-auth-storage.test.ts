// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://walkthru.kalvoe.com/"}
import { afterEach, describe, expect, it, vi } from "vitest";
import { stringToBase64URL } from "@supabase/ssr";
import { browserAuthCookies, readSharedAuth, sharedAuthWrites, sharedServerCookies, SHARED_AUTH_KEY, SHARED_ISSUER, usesSharedAuth, watchSharedAccount, ACCOUNT_CHANGE_CONFIRM_MS, readBrowserAccount, readSharedAccount } from "./kalvoe-shared-auth-storage";
import { halfSignIn, signIn } from "@/test/sign-ins";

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
  vi.useFakeTimers();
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
    vi.advanceTimersByTime(ACCOUNT_CHANGE_CONFIRM_MS * 2);
    expect(refresh).not.toHaveBeenCalled();

    if (change === "sign out") {
      storage.setAll([{ name: SHARED_AUTH_KEY, value: "", options: { maxAge: 0 } }]);
      document.dispatchEvent(new Event("visibilitychange"));
    } else {
      setAccount("vera", "new");
      window.dispatchEvent(new Event("focus"));
    }
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(ACCOUNT_CHANGE_CONFIRM_MS);
    expect(refresh).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("focus"));
    vi.advanceTimersByTime(ACCOUNT_CHANGE_CONFIRM_MS * 2);
    expect(refresh).toHaveBeenCalledTimes(1);
  } finally {
    stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  }
});

// Walkthu #1107: the walk page reloaded by itself while someone worked.
describe("watchSharedAccount never reloads for the same account", () => {
  function session(id: string, token: string) {
    return JSON.stringify({ user: { id, email: "olive@example.com" }, access_token: token, refresh_token: "r", padding: "x".repeat(4000) });
  }
  function writeChunks(value: string) {
    const encoded = encodeURIComponent(value);
    for (let index = 0; index * 3000 < encoded.length; index += 1) {
      document.cookie = `${SHARED_AUTH_KEY}.${index}=${encoded.slice(index * 3000, (index + 1) * 3000)}; Domain=.kalvoe.com; Path=/; Secure`;
    }
  }

  it("ignores another tab caught between writing its cookie chunks", () => {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    writeChunks(session("olive", "first"));
    const refresh = vi.fn();
    const stop = watchSharedAccount(refresh);
    try {
      // Only the first chunk of the refreshed session has landed.
      const next = encodeURIComponent(session("olive", "second-token-much-longer"));
      document.cookie = `${SHARED_AUTH_KEY}.0=${next.slice(0, 3000)}; Domain=.kalvoe.com; Path=/; Secure`;
      expect(readSharedAuth(document.cookie)).not.toBe(session("olive", "second-token-much-longer"));
      window.dispatchEvent(new Event("focus"));
      vi.advanceTimersByTime(ACCOUNT_CHANGE_CONFIRM_MS * 2);
      writeChunks(session("olive", "second-token-much-longer"));
      window.dispatchEvent(new Event("focus"));
      vi.advanceTimersByTime(ACCOUNT_CHANGE_CONFIRM_MS * 2);
      expect(refresh).not.toHaveBeenCalled();
    } finally {
      stop();
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it("ignores a change that is gone before it is confirmed", () => {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    writeChunks(session("olive", "first"));
    const refresh = vi.fn();
    const stop = watchSharedAccount(refresh);
    try {
      sharedAuthWrites(null).forEach(({ name }) => {
        document.cookie = `${name}=; Domain=.kalvoe.com; Path=/; Max-Age=0; Secure`;
      });
      window.dispatchEvent(new Event("focus"));
      writeChunks(session("olive", "second"));
      vi.advanceTimersByTime(ACCOUNT_CHANGE_CONFIRM_MS * 2);
      expect(refresh).not.toHaveBeenCalled();
    } finally {
      stop();
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it("reads the session's user, not its tokens", () => {
    writeChunks(session("olive", "first"));
    expect(readSharedAccount(document.cookie)).toEqual({ kind: "account", id: "olive" });
    document.cookie = `${SHARED_AUTH_KEY}.0=%7B%22user%22; Domain=.kalvoe.com; Path=/; Secure`;
    expect(readSharedAccount(document.cookie)).toEqual({ kind: "unreadable" });
  });

  it("treats a cookie split inside an escape as mid-write, not signed out", () => {
    document.cookie = `${SHARED_AUTH_KEY}.0=%7B%22user%22%3; Domain=.kalvoe.com; Path=/; Secure`;
    expect(readSharedAccount(document.cookie)).toEqual({ kind: "unreadable" });
  });

  it("still reloads for a real switch that another write overlaps", () => {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    writeChunks(session("olive", "first"));
    const refresh = vi.fn();
    const stop = watchSharedAccount(refresh);
    try {
      writeChunks(session("vera", "new"));
      window.dispatchEvent(new Event("focus"));
      // Mid-write when the change is checked again.
      document.cookie = `${SHARED_AUTH_KEY}.0=%7B%22user%22; Domain=.kalvoe.com; Path=/; Secure`;
      vi.advanceTimersByTime(ACCOUNT_CHANGE_CONFIRM_MS);
      expect(refresh).not.toHaveBeenCalled();
      writeChunks(session("vera", "newer"));
      vi.advanceTimersByTime(ACCOUNT_CHANGE_CONFIRM_MS);
      expect(refresh).toHaveBeenCalledTimes(1);
    } finally {
      stop();
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });
});

// KAL-1086: the accounts page keeps a sign-in in the shared cookie while the
// person still types the code from their authenticator app.
describe("a sign-in that waits for its code", () => {
  const storage = browserAuthCookies(issuer);
  const keep = (session: unknown) => storage.setAll([{ name: SHARED_AUTH_KEY, value: session ? JSON.stringify(session) : "", options: session ? {} : { maxAge: 0 } }]);

  it("is nobody in the shared cookie, and stays in it", () => {
    keep(halfSignIn());
    expect(readSharedAccount(document.cookie)).toEqual({ kind: "signed-out" });
    expect(readBrowserAccount(issuer)).toEqual({ kind: "signed-out" });
    storage.getAll();
    expect(JSON.parse(readSharedAuth(document.cookie)!).refresh_token).toBe("refresh-half");
    keep(signIn({ aal: "aal2" }));
    expect(readSharedAccount(document.cookie)).toEqual({ kind: "account", id: "olive" });
  });

  it("reloads a signed-out page once, when the code is in, and never before", () => {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    keep(null);
    const refresh = vi.fn();
    const stop = watchSharedAccount(refresh);
    const look = () => {
      window.dispatchEvent(new Event("focus"));
      vi.advanceTimersByTime(ACCOUNT_CHANGE_CONFIRM_MS * 2);
    };
    try {
      keep(halfSignIn());
      look();
      look();
      expect(refresh).not.toHaveBeenCalled();
      keep(signIn({ aal: "aal2" }));
      look();
      look();
      expect(refresh).toHaveBeenCalledTimes(1);
    } finally {
      stop();
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it("reloads a signed-in page once when somebody starts to sign in elsewhere, and the new page stays put", () => {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    keep(signIn({ aal: "aal2" }));
    const refresh = vi.fn();
    const look = () => {
      window.dispatchEvent(new Event("focus"));
      vi.advanceTimersByTime(ACCOUNT_CHANGE_CONFIRM_MS * 2);
    };
    let stop = watchSharedAccount(refresh);
    try {
      keep(halfSignIn({ id: "vera" }));
      look();
      expect(refresh).toHaveBeenCalledTimes(1);
      stop();
      stop = watchSharedAccount(refresh);
      look();
      expect(refresh).toHaveBeenCalledTimes(1);
    } finally {
      stop();
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });
});
