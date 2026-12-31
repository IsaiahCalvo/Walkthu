// @vitest-environment jsdom
// KAL-1038: a sign-in that ran out with no internet.
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const URL_ = "http://localhost:1";
const session = (expiresIn: number, token: string) => ({
  access_token: token, refresh_token: `r-${token}`, token_type: "bearer", expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + expiresIn, user: { id: "me" },
});
const net = { up: false, calls: [] as { url: string; auth: string | null }[] };

beforeEach(() => {
  vi.resetModules();
  net.up = false;
  net.calls = [];
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", URL_);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "public");
  document.cookie = `sb-localhost-auth-token=${encodeURIComponent(JSON.stringify(session(-3600, "old")))}; path=/`;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    net.calls.push({ url, auth: new Headers(init?.headers).get("authorization") });
    if (!net.up) throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(url.includes("/token") ? session(3600, "new") : []), { status: 200, headers: { "content-type": "application/json" } });
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); document.cookie = "sb-localhost-auth-token=; path=/; max-age=0"; });

it("answers at once with no internet, and never reads as a stranger", async () => {
  const { createClient } = await import("./client");
  const client = createClient();
  expect(createClient()).toBe(client);
  // The first ask finds out that the server is gone.
  expect((await client.auth.getSession()).data.session).toBeNull();
  const began = Date.now();
  const { error } = await client.from("walkthroughs").select("id");
  expect(error).toBeTruthy();
  expect(Date.now() - began).toBeLessThan(500);
  expect(net.calls.filter(({ url }) => url.includes("/rest/"))).toEqual([]);
});

it("reads as the person again as soon as the server is back", async () => {
  const { createClient } = await import("./client");
  const { serverWatch } = await import("@/lib/server-watch");
  const client = createClient();
  await client.auth.getSession();
  net.up = true;
  await serverWatch.ask();
  const { error } = await client.from("walkthroughs").select("id");
  expect(error).toBeNull();
  expect(net.calls.filter(({ url }) => url.includes("/rest/")).map(({ auth }) => auth)).toEqual(["Bearer new"]);
}, 15_000);

it("keeps working when this computer's clock runs behind (KAL-1054)", async () => {
  net.up = true;
  document.cookie = `sb-localhost-auth-token=${encodeURIComponent(JSON.stringify(session(7200, "finished")))}; path=/`;
  const answer = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await answer(input, init);
    return new Headers(init?.headers).get("authorization") === "Bearer finished"
      ? Response.json({ code: "PGRST303", message: "JWT expired" }, { status: 401 })
      : response;
  });
  const { createClient } = await import("./client");
  const client = createClient();
  const answers = await Promise.all([client.from("a").select("id"), client.from("b").select("id")]);
  expect(answers.map(({ error }) => error)).toEqual([null, null]);
  expect(net.calls.filter(({ url }) => url.includes("/token"))).toHaveLength(1);
}, 15_000);
