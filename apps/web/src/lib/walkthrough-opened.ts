import { lazyBrowserSupabase } from "@/lib/lazy-browser-supabase";

/**
 * Home's Last opened (KAL-907 round 4, Survey's document_opens): written
 * once each time a walkthrough opens, through the one database call that
 * stamps the server's clock. It is per person. A database without the
 * round 4 migration says no, and nothing else changes.
 */
export function markWalkthroughOpened(walkthroughId: string): Promise<void> {
  return lazyBrowserSupabase()
    .then((supabase) => supabase.rpc("mark_walkthrough_opened", { p_walkthrough_id: walkthroughId }))
    .then(() => undefined, () => undefined);
}
