// @vitest-environment jsdom
// KAL-1086: a sign-in that still waits for the code from the authenticator app.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { waitingSignIn } from "@/lib/supabase/second-step";
import { halfSignIn, signIn } from "@/test/sign-ins";
import { createClient } from "./client";

const calls: { url: string; auth: string | null }[] = [];
const keep = (session: unknown) => {
  document.cookie = `sb-localhost-auth-token=${encodeURIComponent(JSON.stringify(session))}; path=/`;
};

beforeEach(() => {
  calls.length = 0;
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:1");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "public");
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const auth = new Headers(init?.headers).get("authorization");
    calls.push({ url, auth });
    if (url.endsWith("/challenge")) return Response.json({ id: "asked", type: "totp", expires_at: 0 });
    if (url.endsWith("/verify")) return Response.json(signIn({ aal: "aal2", name: "whole" }));
    return Response.json([]);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("is signed out in the browser, sends nothing with its key, and is whole once the code is in", async () => {
  const half = halfSignIn();
  keep(half);
  const client = createClient();
  const read = async () => {
    calls.length = 0;
    await client.from("walkthroughs").select("id");
    return calls.find(({ url }) => url.includes("/rest/"))?.auth;
  };
  expect((await client.auth.getSession()).data.session).toBeNull();
  expect(await read()).toBe("Bearer public");
  expect((await waitingSignIn(client.auth))?.access_token).toBe(half.access_token);

  const { error } = await client.auth.mfa.challengeAndVerify({ factorId: "phone", code: "123456" });
  expect(error).toBeNull();
  const whole = (await client.auth.getSession()).data.session;
  expect(whole?.user.id).toBe("olive");
  expect(await read()).toBe(`Bearer ${whole?.access_token}`);
  expect(await waitingSignIn(client.auth)).toBeNull();
});
