import { createBrowserClient } from "@supabase/ssr";

import { browserAuthCookies, SHARED_AUTH_KEY, usesSharedAuth } from "@/lib/supabase/kalvoe-shared-auth-storage";
import { getPublicSupabaseEnv } from "@/lib/env";

function computeRealtimeReconnectDelayMs(tries: number): number {
  const attempt = Math.max(1, Math.floor(Number(tries) || 1));
  const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
  const cap = hidden ? 120_000 : 60_000;
  const raw = Math.min(cap, 1_000 * (2 ** Math.min(attempt - 1, 10)));
  const jitter = 0.75 + Math.random() * 0.5;
  return Math.max(1_000, Math.round(raw * jitter));
}

export const createClient = () => {
  const { url, publishableKey, dbSchema } = getPublicSupabaseEnv("Supabase browser client");

  const browser = typeof window !== "undefined";
  const shared = browser && usesSharedAuth(url, window.location.hostname);
  return createBrowserClient(url, publishableKey, {
    ...(browser ? { cookies: browserAuthCookies(url) } : {}),
    ...(shared ? { cookieEncoding: "raw", cookieOptions: { name: SHARED_AUTH_KEY } } : {}),
    db: { schema: dbSchema },
    realtime: { reconnectAfterMs: computeRealtimeReconnectDelayMs },
  });
};
