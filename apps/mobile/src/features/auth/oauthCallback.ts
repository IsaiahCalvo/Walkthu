// Google and Microsoft sign-in on the phone. The app opens the provider's page
// in the browser, and the sign-in server sends the person back with a one-time
// code (PKCE flow): to walkthrough://auth-callback in the installed app, or to
// exp://<host>/--/auth-callback inside Expo Go (expo-linking's createURL).
//
// From accounts.kalvoe.com the person comes back with the provider's signed
// answer instead of a code (KAL-1075), so the sign-in server's own address is
// never on the way. Only this app holds the number that answer needs.

import { PUBLIC_DEFAULTS } from "@/lib/publicDefaults";

export const MOBILE_AUTH_CALLBACK = "walkthrough://auth-callback";

export type MobileOAuthProvider = "google" | "azure";

export const MOBILE_OAUTH_PROVIDERS: { provider: MobileOAuthProvider; label: string }[] = [
  { provider: "google", label: "Continue with Google" },
  { provider: "azure", label: "Continue with Microsoft" },
];

// Survey carries the same rule in src/utils/signInStart.js.
const SIGN_IN_SERVER = PUBLIC_DEFAULTS.supabaseUrl;

/**
 * Where Google or Microsoft sign-in starts. The phone asks "Wants to Use ... to
 * Sign In" with the first address it opens, and that must be Kal Voe's, never
 * the sign-in server's (KAL-1059). accounts.kalvoe.com answers for the server.
 * Any other address, a local stack's too, comes back as it was.
 */
export function kalvoeSignInStart(address: string): string {
  const start = `${SIGN_IN_SERVER}/auth/v1/authorize?`;
  return address.startsWith(start) ? address.replace(SIGN_IN_SERVER, "https://accounts.kalvoe.com") : address;
}

export type SignedAnswerRequest = { provider: MobileOAuthProvider; state: string; nonce: string };

/**
 * Asks accounts.kalvoe.com for the provider's signed answer. `nonce` is a
 * one-time number that stays in the app; `nonceHash` is its SHA-256 in hex.
 * Survey carries the same rule in src/utils/appSignIn.js. An answer with a
 * code, the older way, can still come back.
 */
export function askForSignedAnswer(start: string, state: string, nonceHash: string): string {
  const url = kalvoeSignInStart(start);
  // Only Kal Voe's own page knows how; a local stack answers with a code.
  return url === start ? start : `${url}&app_state=${state}&app_nonce=${nonceHash}`;
}

export type AuthCallback =
  | { kind: "code"; code: string }
  | { kind: "signed"; token: string; state: string }
  /** From accounts.kalvoe.com/passkey: locked, and only passkey.ts can read it (KAL-1086). */
  | { kind: "passkey"; address: string }
  | { kind: "error"; message: string }
  | null;

/** Reads the sign-in server's answer from a return link, or null if the link is something else. */
export function parseAuthCallback(
  url: string | null | undefined,
  callback: string = MOBILE_AUTH_CALLBACK,
): AuthCallback {
  if (!url || !url.startsWith(callback)) return null;
  const rest = url.slice(callback.length);
  if (!/^\/?[?#]/.test(rest)) return null;
  const params = new URLSearchParams(rest.replace(/^[/?#]+/, "").replace(/#/g, "&"));
  // Only that page answers with a state and nothing else but a code or a plain no.
  if (params.get("state") && !params.has("id_token") && !params.has("error_description")) {
    return { kind: "passkey", address: url };
  }
  const error = params.get("error_description") ?? params.get("error");
  if (error) return { kind: "error", message: error.replace(/\+/g, " ") };
  const token = params.get("id_token");
  if (token) return { kind: "signed", token, state: params.get("state") ?? "" };
  const code = params.get("code");
  return code ? { kind: "code", code } : null;
}
