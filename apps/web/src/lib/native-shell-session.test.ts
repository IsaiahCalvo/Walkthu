import { describe, expect, it, vi } from "vitest";
import {
  adoptNativeShellSession,
  askShellToSignIn,
  inGuestShell,
  inNativeShell,
  lateNativeShell,
} from "./native-shell-session";

type Listener = (event: string, session: unknown) => void;

type FakeSession = { access_token: string; refresh_token: string; user: { id: string } };

function fakeAuth(
  current: { userId: string } | null,
  setError: unknown = null,
  refreshOnSet = false,
  userError: { status?: number } | null = null,
) {
  let listener: Listener | null = null;
  let session: FakeSession | null = current
    ? { access_token: "old-a", refresh_token: "old-r", user: { id: current.userId } }
    : null;
  return {
    getSession: vi.fn(async () => ({ data: { session } })),
    getUser: vi.fn(async () => ({ data: { user: userError || !session ? null : session.user }, error: userError })),
    signOut: vi.fn(async () => {
      session = null;
    }),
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

function shellWindow(session: unknown, more: object = {}) {
  const posted: unknown[] = [];
  const win = {
    __walkthruNativeShell: { v: 1, session, ...more },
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

describe("the phone app with nobody signed in (KAL-992)", () => {
  const guest = { signIn: true };

  it("is ready at once when the page holds no session either", async () => {
    const auth = fakeAuth(null);
    const { win, posted } = shellWindow(null, guest);
    await adoptNativeShellSession(auth, win);
    expect(inGuestShell(win)).toBe(true);
    expect(posted).toEqual([{ v: 1, type: "ready" }]);
  });

  it("hands native a session the page still holds and the server still knows", async () => {
    const auth = fakeAuth({ userId: "user-1" });
    const { win, posted } = shellWindow(null, guest);
    await adoptNativeShellSession(auth, win);
    expect(posted).toEqual([
      { v: 1, type: "session", session: { accessToken: "old-a", refreshToken: "old-r", userId: "user-1" } },
      { v: 1, type: "ready" },
    ]);
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("drops a session the server has ended", async () => {
    const auth = fakeAuth({ userId: "user-1" }, null, false, { status: 403 });
    const { win, posted } = shellWindow(null, guest);
    await adoptNativeShellSession(auth, win);
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(posted).toEqual([{ v: 1, type: "ready" }]);
  });

  it("keeps it when the server could not be asked", async () => {
    const auth = fakeAuth({ userId: "user-1" }, null, false, { status: 503 });
    const { win } = shellWindow(null, guest);
    await adoptNativeShellSession(auth, win);
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("asks for the phone's own sign-in, and only there", () => {
    const { win, posted } = shellWindow(null, guest);
    expect(askShellToSignIn("/try?file=1", win)).toBe(true);
    expect(posted).toEqual([{ v: 1, type: "sign-in", next: "/try?file=1" }]);
    // An older phone app has no such screen for the page to ask for.
    expect(askShellToSignIn("/try", shellWindow(null).win)).toBe(false);
    expect(askShellToSignIn("/try", {} as Window)).toBe(false);
  });
});

describe("lateNativeShell", () => {
  const caps = { v: 1, session: handed };
  function lateWindow(search: string, onAsk: (win: Record<string, unknown>) => void) {
    const posted: unknown[] = [];
    const win: Record<string, unknown> = {
      location: { search },
      setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
      ReactNativeWebView: {
        postMessage: (m: string) => {
          posted.push(JSON.parse(m));
          onAsk(win);
        },
      },
    };
    return { win: win as unknown as Window, posted };
  }

  it("asks nothing in a browser, or when the caps came in time", () => {
    expect(lateNativeShell({ location: { search: "" } } as Window)).toBeNull();
    const { win, posted } = shellWindow(handed);
    expect(lateNativeShell(win)).toBeNull();
    expect(posted).toEqual([]);
  });

  it("asks native again and waits for the answer", async () => {
    const { win, posted } = lateWindow("?nativeShell=expo", (w) => {
      setTimeout(() => (w.__walkthruNativeShell = caps), 60);
    });
    await expect(lateNativeShell(win)).resolves.toBe(true);
    expect(posted).toEqual([{ v: 1, type: "caps" }]);
    expect(inNativeShell(win)).toBe(true);
  });

  it("gives up after a while, sooner in another app's web view", async () => {
    vi.useFakeTimers();
    try {
      const answers: string[] = [];
      void lateNativeShell(lateWindow("", () => {}).win)?.then((ok) => answers.push(`other ${ok}`));
      void lateNativeShell(lateWindow("?nativeShell=expo", () => {}).win)?.then((ok) => answers.push(`own ${ok}`));
      await vi.advanceTimersByTimeAsync(1100);
      expect(answers).toEqual(["other false"]);
      await vi.advanceTimersByTimeAsync(4000);
      expect(answers).toEqual(["other false", "own false"]);
    } finally {
      vi.useRealTimers();
    }
  });
});
