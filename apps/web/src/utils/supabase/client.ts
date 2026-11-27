import { createBrowserClient } from "@supabase/ssr";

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

  return createBrowserClient(url, publishableKey, {
    db: { schema: dbSchema },
    realtime: { reconnectAfterMs: computeRealtimeReconnectDelayMs },
  });
};
