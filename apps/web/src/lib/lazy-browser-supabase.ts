// Load the browser Supabase client on first use (crash reports only need it
// when something breaks).
export async function lazyBrowserSupabase() {
  const { createClient } = await import("@/utils/supabase/client");
  return createClient();
}
