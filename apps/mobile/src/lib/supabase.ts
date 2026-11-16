import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

const env = supabaseEnv();
export const mobileSupabaseUrl = env.url;

export function createMobileSupabaseReplayClient(accessToken: string) {
  return createClient(env.url, env.publishableKey, {
    db: { schema: env.dbSchema },
    accessToken: async () => accessToken,
  });
}

export const supabase = createClient(env.url, env.publishableKey, {
  db: { schema: env.dbSchema },
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    // Google and Microsoft sign-in return a one-time code to
    // walkthrough://auth-callback (features/auth/oauthCallback.ts).
    flowType: "pkce",
  },
});
