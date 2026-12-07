import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";

import { requestOrigin } from "@/lib/auth-redirect";
import { sharedServerCookies } from "@/lib/supabase/kalvoe-shared-auth-storage";
import { createTimeoutFetch } from "@/lib/auth-errors";
import { getPublicSupabaseEnv } from "@/lib/env";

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

  return createServerClient(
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
};
