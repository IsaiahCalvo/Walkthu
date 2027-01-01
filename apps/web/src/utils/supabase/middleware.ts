import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

import {
  createTimeoutFetch,
  SESSION_CHECK_TIMEOUT_MS,
  withAuthTimeout,
} from "@/lib/auth-errors";
import { sharedServerCookies } from "@/lib/supabase/kalvoe-shared-auth-storage";
import { getPublicSupabaseEnv } from "@/lib/env";
import { withCachedGetClaims } from "@/lib/supabase/claims-cache";
import { withKeyTime } from "@/lib/supabase/key-time";
import { withCheckedSecondStep } from "@/lib/supabase/second-step";

export const updateSession = async (request: NextRequest) => {
  let supabaseResponse = NextResponse.next({
    request,
  });
  const { url, publishableKey, dbSchema } = getPublicSupabaseEnv("Supabase middleware client");

  const shared = sharedServerCookies(url, request.nextUrl.hostname, request.headers.get("cookie") ?? "");
  const supabase = createServerClient(
    url,
    publishableKey,
    {
      ...shared?.config,
      db: { schema: dbSchema },
      global: { fetch: createTimeoutFetch(SESSION_CHECK_TIMEOUT_MS) },
      cookies: {
        getAll() {
          const entries = request.cookies.getAll();
          return shared?.read(entries) ?? entries;
        },
        setAll(cookiesToSet) {
          const writes = shared?.write(cookiesToSet, request.cookies.getAll()) ?? cookiesToSet;
          writes.forEach(({ name, value }) =>
            value ? request.cookies.set(name, value) : request.cookies.delete(name),
          );

          supabaseResponse = NextResponse.next({
            request,
          });

          writes.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  withCachedGetClaims(withCheckedSecondStep(withKeyTime(supabase.auth)));
  try {
    await withAuthTimeout(supabase.auth.getClaims(), SESSION_CHECK_TIMEOUT_MS);
  } catch {
    // A transient auth outage or timeout must not stall or crash the route;
    // downstream auth checks surface a clear error message if needed.
  }

  return supabaseResponse;
};
