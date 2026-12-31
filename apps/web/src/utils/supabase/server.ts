import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";

import { requestOrigin } from "@/lib/auth-redirect";
import { sharedServerCookies } from "@/lib/supabase/kalvoe-shared-auth-storage";
import { createTimeoutFetch } from "@/lib/auth-errors";
import { getPublicSupabaseEnv } from "@/lib/env";
import { withCachedGetClaims } from "@/lib/supabase/claims-cache";
import { withKeyTime } from "@/lib/supabase/key-time";
import { withCheckedSecondStep } from "@/lib/supabase/second-step";

export type CreateServerClientOptions = {
  /** Aborts stalled upstream Supabase fetches after this many milliseconds. */
  timeoutMs?: number;
};

export const createClient = async (options?: CreateServerClientOptions) => {
  const cookieStore = await cookies();
  const { url, publishableKey, dbSchema } = getPublicSupabaseEnv("Supabase server client");
  const incoming = await headers();
  const shared = sharedServerCookies(url, new URL(requestOrigin(incoming)).hostname, incoming.get("cookie") ?? "");
  const timeoutMs = options?.timeoutMs;

  const client = createServerClient(
    url,
    publishableKey,
    {
      ...shared?.config,
      db: { schema: dbSchema },
      ...(typeof timeoutMs === "number" && timeoutMs > 0
        ? { global: { fetch: createTimeoutFetch(timeoutMs) } }
        : {}),
      cookies: {
        getAll() {
          const entries = cookieStore.getAll();
          return shared?.read(entries) ?? entries;
        },
        setAll(cookiesToSet) {
          try {
            const writes = shared?.write(cookiesToSet, cookieStore.getAll()) ?? cookiesToSet;
            writes.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Server Components cannot write cookies directly.
          }
        },
      },
    },
  );
  // One Supabase Auth check per access token, not per call (KAL-944).
  withCachedGetClaims(withCheckedSecondStep(withKeyTime(client.auth)));
  return client;
};
