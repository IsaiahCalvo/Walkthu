import { describe, expect, it, vi } from "vitest";
import { adoptNativeShellSession, inNativeShell } from "./native-shell-session";

type Listener = (event: string, session: unknown) => void;

type FakeSession = { access_token: string; refresh_token: string; user: { id: string } };

function fakeAuth(
  current: { userId: string } | null,
  setError: unknown = null,
  refreshOnSet = false,
) {
  let listener: Listener | null = null;
  let session: FakeSession | null = current
    ? { access_token: "old-a", refresh_token: "old-r", user: { id: current.userId } }
    : null;
  return {
    getSession: vi.fn(async () => ({ data: { session } })),
    setSession: vi.fn(async (t: { access_token: string; refresh_token: string }) => {
      if (setError) return { error: setError };
      // Supabase refreshes inside setSession when the handed access token
      // has expired, so the page ends up with a pair native never saw.
      session = refreshOnSet
        ? { access_token: "a3", refresh_token: "r3", user: { id: "user-1" } }
        : { ...t, user: { id: "user-1" } };
      return { error: null };
    }),
    onAuthStateChange: vi.fn((cb: Listener) => {
      listener = cb;
    }),
    emit(event: string, session: unknown) {
      listener?.(event, session);
    },
  };
}

function shellWindow(session: unknown) {
  const posted: unknown[] = [];
  const win = {
    __walkthruNativeShell: { v: 1, session },
    ReactNativeWebView: { postMessage: (m: string) => posted.push(JSON.parse(m)) },
  } as unknown as Window;
  return { win, posted };
}

const handed = { accessToken: "a", refreshToken: "r", userId: "user-1" };

describe("adoptNativeShellSession", () => {
  it("does nothing outside the phone app", async () => {
    const auth = fakeAuth(null);
    await adoptNativeShellSession(auth, {} as Window);
    expect(inNativeShell({} as Window)).toBe(false);
    expect(auth.getSession).not.toHaveBeenCalled();
  });

  it("takes native's session when the page has none, then says it is ready", async () => {
    const auth = fakeAuth(null);
    const { win, posted } = shellWindow(handed);
    await adoptNativeShellSession(auth, win);
    expect(auth.setSession).toHaveBeenCalledWith({ access_token: "a", refresh_token: "r" });
    expect(posted).toEqual([{ v: 1, type: "ready" }]);
  });

  it("keeps the page's own session when it is already native's account, and hands it to native", async () => {
    const auth = fakeAuth({ userId: "user-1" });
    const { win, posted } = shellWindow(handed);
    await adoptNativeShellSession(auth, win);
    expect(auth.setSession).not.toHaveBeenCalled();
    expect(posted).toEqual([
      { v: 1, type: "session", session: { accessToken: "old-a", refreshToken: "old-r", userId: "user-1" } },
      { v: 1, type: "ready" },
    ]);
  });

  it("hands native the pair setSession refreshed to", async () => {
    const auth = fakeAuth(null, null, true);
    const { win, posted } = shellWindow(handed);
    await adoptNativeShellSession(auth, win);
    expect(posted).toEqual([
      { v: 1, type: "session", session: { accessToken: "a3", refreshToken: "r3", userId: "user-1" } },
      { v: 1, type: "ready" },
    ]);
  });

  it("replaces another account's session with native's", async () => {
    const auth = fakeAuth({ userId: "someone-else" });
    const { win } = shellWindow(handed);
    await adoptNativeShellSession(auth, win);
    expect(auth.setSession).toHaveBeenCalledTimes(1);
  });

  it("signs native out when native's session is refused", async () => {
    const auth = fakeAuth(null, new Error("refresh token revoked"));
    const { win, posted } = shellWindow(handed);
    await adoptNativeShellSession(auth, win);
    expect(posted[0]).toEqual({ v: 1, type: "signed-out" });
  });

  it("hands every refreshed session and a sign-out back to native", async () => {
    const auth = fakeAuth({ userId: "user-1" });
    const { win, posted } = shellWindow(handed);
    await adoptNativeShellSession(auth, win);
    auth.emit("TOKEN_REFRESHED", { access_token: "a2", refresh_token: "r2", user: { id: "user-1" } });
    auth.emit("SIGNED_OUT", null);
    expect(posted.slice(2)).toEqual([
      { v: 1, type: "session", session: { accessToken: "a2", refreshToken: "r2", userId: "user-1" } },
      { v: 1, type: "signed-out" },
    ]);
  });
});
