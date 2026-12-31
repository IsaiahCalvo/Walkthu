import { createServerClient } from "@supabase/ssr";
import { afterEach, expect, it, vi } from "vitest";

import { sessionWithKeyTime, withKeyTime } from "./key-time";

const now = () => Math.floor(Date.now() / 1000);
const key = (exp: number) => `h.${Buffer.from(JSON.stringify({ sub: "me", exp })).toString("base64url")}.s`;
const session = (exp: number, saved: number) => ({ access_token: key(exp), refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: saved, user: { id: "me" } });

afterEach(() => vi.unstubAllGlobals());

it("takes the time from the key, and leaves the rest alone", () => {
  expect(JSON.parse(sessionWithKeyTime(JSON.stringify(session(500, 9000))) as string)).toEqual(session(500, 500));
  const right = JSON.stringify(session(500, 500));
  expect(sessionWithKeyTime(right)).toBe(right);
  for (const other of [null, "", "not json", "null", "{}", JSON.stringify({ access_token: "a.b.c", expires_at: 1 })]) {
    expect(sessionWithKeyTime(other)).toBe(other);
  }
});

async function ask(saved: object) {
  let renewals = 0;
  vi.stubGlobal("fetch", async () => {
    renewals += 1;
    return Response.json(session(now() + 3600, now() + 3600));
  });
  const client = createServerClient("http://localhost:1", "public", {
    cookies: { getAll: () => [{ name: "sb-localhost-auth-token", value: JSON.stringify(saved) }], setAll: () => {} },
  });
  const { data } = await withKeyTime(client.auth).getSession();
  return { renewals, token: data.session?.access_token };
}

it("renews a finished key though the browser's clock called it good", async () => {
  const { renewals, token } = await ask(session(now() - 60, now() + 10_000));
  expect(renewals).toBe(1);
  expect(token).not.toBe(key(now() - 60));
});

it("keeps a good key though the browser's clock called it finished", async () => {
  const good = session(now() + 3000, now() - 10_000);
  expect(await ask(good)).toEqual({ renewals: 0, token: good.access_token });
});
