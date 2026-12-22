import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runWithRequestContext } from "@/lib/web-runtime/request-context";
import {
  MAX_VERIFIED_TOKENS,
  VERIFIED_TOKEN_TTL_MS,
  resetVerifiedTokenCache,
  verifiedTokenCacheSize,
  withCachedGetClaims,
} from "./claims-cache";

type Answer = { data: { claims: Record<string, unknown> } | null; error: unknown };

function fakeAuth(token: string | null, answer: (jwt?: string) => Answer) {
  const verify = vi.fn(async (jwt?: string) => answer(jwt));
  const auth = {
    getClaims: verify as (jwt?: string, options?: never) => Promise<Answer>,
    getSession: vi.fn(async () => ({
      data: { session: token ? { access_token: token } : null },
      error: null,
    })),
  };
  return { auth, verify };
}

const nowSeconds = () => Math.floor(Date.now() / 1000);
const ok = (sub = "user-1", exp = nowSeconds() + 3600): Answer => ({
  data: { claims: { sub, exp } },
  error: null,
});

describe("withCachedGetClaims", () => {
  beforeEach(() => resetVerifiedTokenCache());

  it("verifies one access token once across clients and calls", async () => {
    const first = fakeAuth("token-a", () => ok());
    const second = fakeAuth("token-a", () => ok());
    withCachedGetClaims(first.auth);
    withCachedGetClaims(second.auth);

    const one = await first.auth.getClaims();
    const two = await first.auth.getClaims();
    const three = await second.auth.getClaims();

    expect(first.verify).toHaveBeenCalledTimes(1);
    expect(first.verify).toHaveBeenCalledWith("token-a");
    expect(second.verify).not.toHaveBeenCalled();
    expect(one.data?.claims.sub).toBe("user-1");
    expect(two).toBe(one);
    expect(three).toBe(one);
  });

  it("shares one verification between concurrent checks", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const verify = vi.fn(async () => {
      await gate;
      return ok();
    });
    const auth = {
      getClaims: verify as (jwt?: string, options?: never) => Promise<Answer>,
      getSession: async () => ({ data: { session: { access_token: "t" } }, error: null }),
    };
    withCachedGetClaims(auth);
    const both = Promise.all([auth.getClaims(), auth.getClaims()]);
    await Promise.resolve();
    release();
    await both;
    expect(verify).toHaveBeenCalledTimes(1);
  });

  describe("on Cloudflare Workers", () => {
    beforeEach(() => vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" }));
    afterEach(() => vi.unstubAllGlobals());

    const inRequest = <T,>(fn: () => Promise<T>) =>
      runWithRequestContext({ request: new Request("https://walkthru.test/") }, fn);

    it("never waits on another request's check", async () => {
      const first = fakeAuth("t", () => ok());
      const second = fakeAuth("t", () => ok());
      withCachedGetClaims(first.auth);
      withCachedGetClaims(second.auth);

      await Promise.all([
        inRequest(() => first.auth.getClaims()),
        inRequest(() => second.auth.getClaims()),
      ]);

      expect(first.verify).toHaveBeenCalledTimes(1);
      expect(second.verify).toHaveBeenCalledTimes(1);
    });

    it("is not held up by a check whose request was cut off", async () => {
      const cutOff = fakeAuth("t", () => ok());
      cutOff.auth.getClaims = () => new Promise(() => {});
      const next = fakeAuth("t", () => ok("user-1"));
      withCachedGetClaims(cutOff.auth);
      withCachedGetClaims(next.auth);

      void inRequest(() => cutOff.auth.getClaims());
      const { result } = await inRequest(() => next.auth.getClaims());

      expect(result.data?.claims.sub).toBe("user-1");
    });

    it("shares a check within one request, and a finished one across requests", async () => {
      const first = fakeAuth("t", () => ok());
      const second = fakeAuth("t", () => ok());
      withCachedGetClaims(first.auth);
      withCachedGetClaims(second.auth);

      await inRequest(() => Promise.all([first.auth.getClaims(), first.auth.getClaims()]));
      await inRequest(() => second.auth.getClaims());

      expect(first.verify).toHaveBeenCalledTimes(1);
      expect(second.verify).not.toHaveBeenCalled();
    });
  });

  it("never keeps a failed or anonymous answer", async () => {
    const failed = fakeAuth("bad", () => ({ data: null, error: new Error("invalid JWT") }));
    withCachedGetClaims(failed.auth);
    await failed.auth.getClaims();
    await failed.auth.getClaims();
    expect(failed.verify).toHaveBeenCalledTimes(2);

    const noSub = fakeAuth("nosub", () => ({ data: { claims: {} }, error: null }));
    withCachedGetClaims(noSub.auth);
    await noSub.auth.getClaims();
    await noSub.auth.getClaims();
    expect(noSub.verify).toHaveBeenCalledTimes(2);
    expect(verifiedTokenCacheSize()).toBe(0);
  });

  it("keeps a token no longer than the TTL or its own expiry", async () => {
    let clock = 1_000_000;
    const { auth, verify } = fakeAuth("token-b", () => ok());
    withCachedGetClaims(auth, () => clock);
    await auth.getClaims();
    clock += VERIFIED_TOKEN_TTL_MS - 1;
    await auth.getClaims();
    expect(verify).toHaveBeenCalledTimes(1);
    clock += 2;
    await auth.getClaims();
    expect(verify).toHaveBeenCalledTimes(2);

    resetVerifiedTokenCache();
    const expSoon = Math.floor(clock / 1000) + 1;
    const short = fakeAuth("token-c", () => ok("user-1", expSoon));
    withCachedGetClaims(short.auth, () => clock);
    await short.auth.getClaims();
    clock = expSoon * 1000;
    await short.auth.getClaims();
    expect(short.verify).toHaveBeenCalledTimes(2);
  });

  it("passes explicit tokens and a missing session straight through", async () => {
    const { auth, verify } = fakeAuth(null, () => ({ data: null, error: null }));
    withCachedGetClaims(auth);
    await auth.getClaims();
    expect(verify).toHaveBeenCalledWith();

    const explicit = fakeAuth("cookie", () => ok());
    withCachedGetClaims(explicit.auth);
    await explicit.auth.getClaims("other-token");
    await explicit.auth.getClaims("other-token");
    expect(explicit.verify).toHaveBeenCalledTimes(2);
    expect(verifiedTokenCacheSize()).toBe(0);
  });

  it("does not mix up two users' tokens", async () => {
    const alice = fakeAuth("alice-token", () => ok("alice"));
    const bob = fakeAuth("bob-token", () => ok("bob"));
    withCachedGetClaims(alice.auth);
    withCachedGetClaims(bob.auth);
    expect((await alice.auth.getClaims()).data?.claims.sub).toBe("alice");
    expect((await bob.auth.getClaims()).data?.claims.sub).toBe("bob");
  });

  it("stays bounded", async () => {
    for (let i = 0; i < MAX_VERIFIED_TOKENS + 25; i += 1) {
      const { auth } = fakeAuth(`token-${i}`, () => ok(`user-${i}`));
      withCachedGetClaims(auth);
      await auth.getClaims();
    }
    expect(verifiedTokenCacheSize()).toBeLessThanOrEqual(MAX_VERIFIED_TOKENS);
  });
});
