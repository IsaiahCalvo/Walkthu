import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { createTimeoutFetch } from "@/lib/auth-errors";
import { getPublicSupabaseEnv } from "@/lib/env";

export type CreateServerClientOptions = {
  /** Aborts stalled upstream Supabase fetches after this many milliseconds. */
  timeoutMs?: number;
};

export const createClient = async (options?: CreateServerClientOptions) => {
  const cookieStore = await cookies();
  const { url, publishableKey, dbSchema } = getPublicSupabaseEnv("Supabase server client");
  const timeoutMs = options?.timeoutMs;

  return createServerClient(
    url,
    publishableKey,
    {
      db: { schema: dbSchema },
      ...(typeof timeoutMs === "number" && timeoutMs > 0
        ? { global: { fetch: createTimeoutFetch(timeoutMs) } }
        : {}),
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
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
