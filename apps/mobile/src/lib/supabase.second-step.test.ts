// KAL-1086: the phone never takes a sign-in that waits for its code for a
// signed-in person: at start-up, offline, or when the client tells of it.
import { afterEach, expect, it, vi } from "vitest";
import { waitingSignIn } from "../../../web/src/lib/supabase/second-step";
import { halfSignIn, signIn } from "../../../web/src/test/sign-ins";

const disk = vi.hoisted(() => new Map<string, string>());
vi.mock("react-native-url-polyfill/auto", () => ({}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => disk.get(key) ?? null,
  setItem: async (key: string, value: string) => { disk.set(key, value); },
  removeItem: async (key: string) => { disk.delete(key); },
} }));
vi.mock("./env", () => ({ supabaseEnv: () => ({ url: "http://localhost:1", publishableKey: "pk", dbSchema: "walkthru" }) }));

import { supabase } from "./supabase";

const sent: (string | null)[] = [];
vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
  sent.push(new Headers(init?.headers).get("authorization"));
  throw new TypeError(`Network request failed: ${String(input)}`);
});
afterEach(() => { sent.length = 0; });
const keep = (session: unknown) => disk.set("sb-localhost-auth-token", JSON.stringify(session));

it("starts signed out with one kept on the phone, with no connection, and AuthScreen can still see it", async () => {
  const half = halfSignIn();
  keep(half);
  const heard: unknown[] = [];
  const { data } = supabase.auth.onAuthStateChange((_event, session) => { heard.push(session); });
  expect((await supabase.auth.getSession()).data.session).toBeNull();
  expect((await waitingSignIn(supabase.auth))?.user.id).toBe("olive");
  await vi.waitFor(() => expect(heard.length).toBeGreaterThan(0));
  expect(heard.every((session) => session === null)).toBe(true);
  await supabase.from("walkthroughs").select("id").retry(false);
  expect(sent).toEqual(["Bearer pk"]);
  data.subscription.unsubscribe();
});

it("starts signed in with a whole one", async () => {
  keep(signIn({ aal: "aal2" }));
  expect((await supabase.auth.getSession()).data.session?.user.id).toBe("olive");
  expect(await waitingSignIn(supabase.auth)).toBeNull();
});
