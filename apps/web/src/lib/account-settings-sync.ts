import { createClient } from "@/utils/supabase/client";
import type { GuestLinkExpiry } from "./guest-links";
import { defaultLinkExpiry, preferencesFromMetadata, setDefaultLinkExpiry } from "./user-preferences";

// Pages read the account's settings off the sign-in token, which keeps what it
// was made with for up to an hour. A save therefore asks for a new token, or
// the next page load would bring the old settings back.
export async function refreshSavedSettings(): Promise<void> {
  try {
    await createClient().auth.refreshSession();
  } catch {
    // The save itself is done; the token catches up on its own.
  }
}

/** The account's own time for a new guest link, asked afresh: it can be
 * changed in Survey too, which this app's token would not know yet. */
export async function readDefaultLinkExpiry(): Promise<GuestLinkExpiry> {
  try {
    const { data } = await createClient().auth.getUser();
    if (data.user) setDefaultLinkExpiry(preferencesFromMetadata(data.user.user_metadata).shareExpiry);
  } catch {
    // Offline: keep the time already known.
  }
  return defaultLinkExpiry();
}
