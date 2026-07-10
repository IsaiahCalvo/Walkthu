import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

const env = supabaseEnv();
export const mobileSupabaseUrl = env.url;

export function createMobileSupabaseReplayClient(accessToken: string) {
  return createClient(env.url, env.publishableKey, {
    accessToken: async () => accessToken,
  });
}

export const supabase = createClient(env.url, env.publishableKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
