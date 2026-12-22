import { supabase } from "@/lib/supabase";
import { confirm } from "@/components/dialogStore";
import { toast } from "@/components/toastStore";
import { haptics } from "@/lib/haptics";

/** Survey's sign-out confirm words (HubShell ProfileMenu), with Walkthru's name. */
export const SIGN_OUT_QUESTION = "Sign out of Walkthru?";
export const SIGN_OUT_NOTE = "Documents saved on this device stay here until you sign in again.";

/**
 * Signs out now: the account menu has already asked, inline, as Survey's
 * does. A failure says so in a toast and leaves you signed in.
 */
export async function signOutNow(): Promise<boolean> {
  try {
    // This device only: the default scope ends the account's other sessions too.
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw error;
    return true;
  } catch {
    haptics.error();
    toast.error("Couldn't sign out. Check your connection and try again.");
    return false;
  }
}

/** Asks in the app's own dialog, then signs out. */
export async function confirmSignOut(): Promise<void> {
  const yes = await confirm({ title: SIGN_OUT_QUESTION, message: SIGN_OUT_NOTE, confirmLabel: "Sign out", danger: true });
  if (yes) await signOutNow();
}
