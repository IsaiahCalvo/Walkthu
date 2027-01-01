import { isAuthError, isAuthRetryableFetchError } from "@supabase/supabase-js";
import { getPublicSupabaseEnv } from "@/lib/env";
import { newPasskeySecret, passkeyAsk, passkeysAreOn, PASSKEY_FAILED_MESSAGE, PASSKEY_LOST_MESSAGE } from "@/lib/passkey-sign-in";
import { createClient } from "@/utils/supabase/client";

// Signing in with a passkey in the desktop app (KAL-1086): in the person's own
// browser and back, the way Google goes (addDesktopReturn in desktop-app.ts).
// This page is gone while the person is there, so what opens the answer waits
// in this window's sessionStorage.

const KEPT = "walkthru:passkey-asked";

/** Whether to offer one: the app has a way to the browser, and the server takes passkeys. */
export async function offersPasskey(): Promise<boolean> {
  if (!window.kalvoeDesktop?.signInReturn) return false;
  const { url, publishableKey } = getPublicSupabaseEnv("Passkey sign-in");
  return passkeysAreOn({ url, publicKey: publishableKey });
}

/** Leaves for the passkey page. The answer opens `backPage`. */
export async function askForDesktopPasskey(backPage: string): Promise<void> {
  const returnTo = await window.kalvoeDesktop?.signInReturn?.(backPage).catch(() => "");
  if (!returnTo) throw new Error("Could not open your browser. Try again.");
  const secret = newPasskeySecret((count) => crypto.getRandomValues(new Uint8Array(count)));
  window.sessionStorage.setItem(KEPT, JSON.stringify({ secret, returnTo }));
  window.location.assign(passkeyAsk(secret, returnTo).url);
}

/** Signs in with the answer in this address, once. False: the person cancelled. */
export async function finishDesktopPasskey(address: string): Promise<boolean> {
  const kept = JSON.parse(window.sessionStorage.getItem(KEPT) ?? "null") as { secret: string; returnTo: string } | null;
  window.sessionStorage.removeItem(KEPT);
  if (!kept) throw new Error(PASSKEY_LOST_MESSAGE);
  const answer = passkeyAsk(kept.secret, kept.returnTo).read(address);
  if (answer.cancelled) return false;
  const { error } = await createClient().auth.refreshSession({ refresh_token: answer.refreshToken });
  if (error) throw error;
  return true;
}

export function passkeyErrorMessage(error: unknown): string {
  if (isAuthRetryableFetchError(error)) return "Could not sign in right now. Check your connection and try again.";
  return !isAuthError(error) && error instanceof Error ? error.message : PASSKEY_FAILED_MESSAGE;
}
