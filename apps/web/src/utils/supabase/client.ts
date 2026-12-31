import { createBrowserClient } from "@supabase/ssr";

import { browserAuthCookies, readBrowserAuth, SHARED_AUTH_KEY, usesSharedAuth } from "@/lib/supabase/kalvoe-shared-auth-storage";
import { withSecondStep } from "@/lib/supabase/second-step";
import { getPublicSupabaseEnv } from "@/lib/env";
import { signedInAsSomeoneElse } from "@/lib/page-account";
import { serverWatch } from "@/lib/server-watch";
import { withQuickOfflineAuth } from "@/vendor/survey-home/quickOfflineAuth.js";
import { sessionNeedsSecondStep } from "@/vendor/survey-home/secondStep.js";
import { withDeviceClock, withRenewedSignIn } from "@/vendor/survey-home/signInClock.js";
import { readStoredSession, withSignedInGuard } from "@/vendor/survey-home/signedInRequestGuard.js";
import { withoutFilterAnswers } from "@/vendor/survey-home/webFilterAnswer.js";
import { isPageLeaving, withLeavingKeepalive } from "@/vendor/survey-home/undoWindow.js";

function computeRealtimeReconnectDelayMs(tries: number): number {
  const attempt = Math.max(1, Math.floor(Number(tries) || 1));
  const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
  const cap = hidden ? 120_000 : 60_000;
  const raw = Math.min(cap, 1_000 * (2 ** Math.min(attempt - 1, 10)));
  const jitter = 0.75 + Math.random() * 0.5;
  return Math.max(1_000, Math.round(raw * jitter));
}

/** Everything but the sign-in itself. */
const DATA_URL = /\/(rest|storage|functions)\/v1\//;

// The browser has one client; every call here gets the same one.
const ready = new WeakSet<object>();

export const createClient = () => {
  const { url, publishableKey, dbSchema } = getPublicSupabaseEnv("Supabase browser client");

  const browser = typeof window !== "undefined";
  const shared = browser && usesSharedAuth(url, window.location.hostname);
  const readSaved = () => {
    const saved = readBrowserAuth(url);
    // One that waits for its code signs nothing (second-step.ts).
    return sessionNeedsSecondStep(readStoredSession(() => saved)) ? null : saved;
  };
  // A sign-in key newer than `used`: one the server or another tab saved, or a fresh one.
  const renew = async (used: string) => {
    if (isPageLeaving()) return null;
    const { data } = await client.auth.getSession();
    if (data.session && data.session.access_token !== used) return data.session.access_token;
    const renewed = (await client.auth.refreshSession()).data.session;
    return sessionNeedsSecondStep(renewed) ? null : renewed?.access_token ?? null;
  };
  // A wrong clock on this computer never ends a sign-in (signInClock.js).
  // Nor does a company's web filter that answers in the server's place (webFilterAnswer.js).
  const plain = withDeviceClock(serverWatch.wrap(withoutFilterAnswers(withLeavingKeepalive((input, init) => fetch(input, init)))));
  const guarded = withSignedInGuard(withRenewedSignIn(plain, { publicKey: publishableKey, renew }), {
    publicKey: publishableKey,
    readItem: readSaved,
  });
  const client = createBrowserClient(url, publishableKey, {
    ...(browser ? { cookies: browserAuthCookies(url) } : {}),
    ...(shared ? { cookieEncoding: "raw", cookieOptions: { name: SHARED_AUTH_KEY } } : {}),
    db: { schema: dbSchema },
    // As Survey's client: a change sent as the page closes still arrives, and a
    // server that stops answering is known (server-watch.ts). A read never goes
    // out as a stranger's while a sign-in is saved here.
    ...(browser ? {
      global: {
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          if (DATA_URL.test(input instanceof Request ? input.url : String(input)) && signedInAsSomeoneElse()) {
            throw new TypeError("Failed to fetch: someone else is signed in here now.");
          }
          try {
            return await guarded(input, init);
          } catch (error) {
            // Someone wants it now: look now, not at the watch's next try.
            if (serverWatch.isGone()) void serverWatch.ask();
            throw error;
          }
        },
      },
    } : {}),
    realtime: { reconnectAfterMs: computeRealtimeReconnectDelayMs },
  });
  // A sign-in that ran out with no internet doesn't hold the app, and is
  // renewed as soon as the server is back.
  if (browser && !ready.has(client)) {
    ready.add(client);
    withQuickOfflineAuth(client, { watch: serverWatch, readSaved: () => readStoredSession(readSaved) });
    withSecondStep(client.auth);
  }
  return client;
};
