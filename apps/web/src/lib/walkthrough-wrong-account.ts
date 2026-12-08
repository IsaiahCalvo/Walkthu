import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase-admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ShareRow = {
  invitee_email: string | null;
  expires_at: string | null;
};

function normalize(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

/**
 * True when a walk this account can't open has a live, unopened email invite
 * for some other address: the person most likely followed an invite email
 * while signed in with the wrong account. Survey's invite page says "Wrong
 * account" in the same case; Walkthru's email links open the walk itself, so
 * the check runs here when the walk comes back not found.
 *
 * Only a yes or no leaves this function: never the invited address. The walk's
 * id (a random UUID from the link) is needed to ask. Any read failure is a no,
 * so the page falls back to "not found".
 */
export async function isWrongAccountForWalkthrough(
  walkthroughId: string,
  callerEmail: string | null,
  now: number = Date.now(),
  client: () => ReturnType<typeof createSupabaseAdminClient> = createSupabaseAdminClient,
): Promise<boolean> {
  if (!UUID_RE.test(walkthroughId)) return false;
  try {
    const { data, error } = await client()
      .from("walkthrough_shares")
      .select("invitee_email, expires_at")
      .eq("walkthrough_id", walkthroughId)
      .is("revoked_at", null)
      .is("accepted_at", null)
      .limit(50);
    if (error || !Array.isArray(data)) return false;
    const live = (data as ShareRow[]).filter(
      (row) => normalize(row.invitee_email) && (!row.expires_at || Date.parse(row.expires_at) > now),
    );
    if (live.length === 0) return false;
    const mine = normalize(callerEmail);
    // An invite to this very account that didn't open is a different problem
    // (an unconfirmed email, say): not a wrong account.
    return !live.some((row) => normalize(row.invitee_email) === mine);
  } catch {
    return false;
  }
}
