import { createServerClient } from "@supabase/ssr";
import { type NextRequest } from "next/server";

import { getPublicSupabaseEnv } from "@/lib/env";
import { nextWithPathname } from "@/lib/pathname-header";

export const updateSession = async (request: NextRequest) => {
  let supabaseResponse = nextWithPathname(request);
  const { url, publishableKey } = getPublicSupabaseEnv("Supabase middleware client");

  const supabase = createServerClient(
    url,
    publishableKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );

          supabaseResponse = nextWithPathname(request);

          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  await supabase.auth.getClaims();

  return supabaseResponse;
};
