import { createBrowserClient } from "@supabase/ssr";

import { getPublicSupabaseEnv } from "@/lib/env";

export const createClient = () => {
  const { url, publishableKey, dbSchema } = getPublicSupabaseEnv("Supabase browser client");

  return createBrowserClient(url, publishableKey, { db: { schema: dbSchema } });
};
