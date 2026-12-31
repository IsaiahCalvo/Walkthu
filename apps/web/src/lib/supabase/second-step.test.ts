import { AuthSessionMissingError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { halfSignIn, signIn } from "@/test/sign-ins";
import { resetVerifiedTokenCache, withCachedGetClaims } from "./claims-cache";
import { waitingSignIn, withCheckedSecondStep, withSecondStep } from "./second-step";

type Saved = ReturnType<typeof signIn>;

/** A client that keeps `saved`, on a server that knows `account`. */
function client(saved: Saved | null, account = saved?.user) {
  const listeners: ((event: string, session: Saved | null) => void)[] = [];
  const getUser = vi.fn(async (_jwt?: string) => ({ data: { user: account ?? null }, error: null as unknown }));
  const auth = {
    getSession: vi.fn(async () => ({ data: { session: saved }, error: null })),
    getUser,
    // As auth-js: a shared secret asks the server through getUser(), a public key is checked here.
    getClaims: vi.fn(async (jwt?: string): Promise<{ data: { claims: { sub: string }; header: { alg: string } } | null; error: unknown }> => {
      const token = jwt ?? (await auth.getSession()).data.session?.access_token;
      if (!token) return { data: null, error: null };
      const [header, claims] = token.split(".").slice(0, 2).map((text) => JSON.parse(Buffer.from(text, "base64url").toString()));
      if (header.alg.startsWith("HS")) {
        const { error } = await auth.getUser(token);
        if (error) return { data: null, error };
      }
      return { data: { claims, header }, error: null };
    }),
    onAuthStateChange: (callback: (event: string, session: Saved | null) => void) => {
      listeners.push(callback);
      return { data: { subscription: { unsubscribe() {} } } };
    },
  };
  return { auth, asked: getUser, tell: (event: string, session: Saved | null) => listeners.forEach((each) => each(event, session)) };
}

describe("a sign-in that waits for its code is nobody's", () => {
  it("reads as signed out, and only the card that asks for the code sees it", async () => {
    const half = halfSignIn();
    const { auth, tell } = client(half);
    expect(withSecondStep(auth)).toBe(auth);
    expect(await auth.getSession()).toEqual({ data: { session: null }, error: null });
    expect(await auth.getUser()).toEqual({ data: { user: null }, error: expect.any(AuthSessionMissingError) });
    expect(await auth.getUser(half.access_token)).toEqual({ data: { user: null }, error: expect.any(AuthSessionMissingError) });
    expect(await waitingSignIn(auth)).toBe(half);
    const heard = vi.fn();
    auth.onAuthStateChange(heard);
    tell("SIGNED_IN", half);
    expect(heard).toHaveBeenCalledWith("SIGNED_IN", null);
  });

  it.each([
    ["with the code in", signIn({ aal: "aal2" })],
    ["with a passkey", signIn({ method: "passkey" })],
    ["on an account that asks for none", signIn({ twoStep: false })],
  ])("leaves a whole one alone: %s", async (_, whole) => {
    const { auth, tell } = client(whole);
    withSecondStep(auth);
    expect((await auth.getSession()).data.session).toBe(whole);
    expect((await auth.getUser(whole.access_token)).data.user).toBe(whole.user);
    expect(await waitingSignIn(auth)).toBeNull();
    const heard = vi.fn();
    auth.onAuthStateChange(heard);
    tell("TOKEN_REFRESHED", whole);
    expect(heard).toHaveBeenCalledWith("TOKEN_REFRESHED", whole);
  });

  it("says nothing waits for a client it never saw", async () => {
    expect(await waitingSignIn({})).toBeNull();
  });
});

describe("on Walkthru's server", () => {
  beforeEach(() => resetVerifiedTokenCache());
  const onServer = (...args: Parameters<typeof client>) => {
    const made = client(...args);
    withCachedGetClaims(withCheckedSecondStep(made.auth));
    return made;
  };

  it("is signed out, and asks the sign-in server nothing for it", async () => {
    const { auth, asked } = onServer(halfSignIn());
    expect((await auth.getClaims()).data).toBeNull();
    expect(asked).not.toHaveBeenCalled();
  });

  it.each(["HS256", "ES256"])("does not believe a cookie that leaves the second step out (%s)", async (alg) => {
    const saved = halfSignIn({ alg });
    const { auth, asked } = onServer({ ...saved, user: { ...saved.user, factors: [] } }, saved.user);
    const answer = await auth.getClaims();
    expect(answer.data).toBeNull();
    expect(answer.error).toBeInstanceOf(AuthSessionMissingError);
    expect(asked).toHaveBeenCalledTimes(1);
    expect((await auth.getUser()).data.user).toBeNull();
  });

  it.each([
    ["HS256", signIn({ twoStep: false }), 1],
    ["ES256", signIn({ twoStep: false, alg: "ES256" }), 1],
    ["ES256, code in", signIn({ aal: "aal2", alg: "ES256" }), 0],
    ["ES256, passkey", signIn({ method: "passkey", alg: "ES256" }), 0],
  ])("asks the sign-in server once at most for a whole one (%s)", async (_, whole, times) => {
    const { auth, asked } = onServer(whole);
    expect((await auth.getClaims()).data?.claims.sub).toBe("olive");
    expect((await auth.getClaims()).data?.claims.sub).toBe("olive");
    expect(asked).toHaveBeenCalledTimes(times);
  });
});
