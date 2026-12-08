import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase-admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ShareRow = {
  invitee_email: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  accepted_at: string | null;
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
    const db = client();
    // A deleted walk keeps its share rows, but it is gone for everyone:
    // "not found" is the true answer there, never "wrong account".
    const walk = await db
      .from("walkthroughs")
      .select("deleted_at")
      .eq("id", walkthroughId)
      .maybeSingle();
    if (walk.error || !walk.data || (walk.data as { deleted_at: string | null }).deleted_at) return false;

    const { data, error } = await db
      .from("walkthrough_shares")
      .select("invitee_email, expires_at, revoked_at, accepted_at")
      .eq("walkthrough_id", walkthroughId)
      .limit(200);
    if (error || !Array.isArray(data)) return false;
    const rows = data as ShareRow[];
    const mine = normalize(callerEmail);
    // Any invite to this very account, live or not (removed, expired, or one
    // that didn't open), means the account is the right one: that is a
    // different problem, not a wrong account.
    if (mine && rows.some((row) => normalize(row.invitee_email) === mine)) return false;
    return rows.some(
      (row) =>
        normalize(row.invitee_email) &&
        !row.revoked_at &&
        !row.accepted_at &&
        (!row.expires_at || Date.parse(row.expires_at) > now),
    );
  } catch {
    return false;
  }
}
