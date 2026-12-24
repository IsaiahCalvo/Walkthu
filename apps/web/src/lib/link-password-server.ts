// A guest link's password, from the side of the person who shares.

import { isMissingFunction } from "@/lib/link-password";
import type { createClient } from "@/utils/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Puts the password on a link just made. If that fails the link is turned off: never hand out an open one. */
export async function lockNewLink(
  supabase: Supabase,
  linkId: string,
  password: string,
  turnOff: () => PromiseLike<unknown>,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const { error } = await supabase.rpc("set_walkthrough_link_password", { p_link_id: linkId, p_password: password });
  if (!error) return { ok: true };
  await turnOff();
  if (error.code === "22023") return { ok: false, reason: `${error.message}.` };
  return {
    ok: false,
    reason: isMissingFunction(error)
      ? "Passwords on links are not ready yet. No link was made."
      : "Could not set the password. No link was made.",
  };
}

/** The ids of a walk's links that ask for a password. */
export async function linksWithPassword(supabase: Supabase, walkthroughId: string): Promise<Set<string>> {
  const { data, error } = await supabase.rpc("walkthrough_links_with_password", { p_walkthrough_id: walkthroughId });
  return new Set(!error && Array.isArray(data) ? (data as unknown[]).map(String) : []);
}
