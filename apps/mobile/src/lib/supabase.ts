import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { withSecondStep } from "../../../web/src/lib/supabase/second-step";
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
// A sign-in that still waits for the code from the authenticator app reads as
// signed out everywhere, at start-up and offline too (KAL-1086). Only
// AuthScreen sees it, and asks for the code.
withSecondStep(supabase.auth);
