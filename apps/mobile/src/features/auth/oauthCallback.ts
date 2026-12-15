// Google and Microsoft sign-in on the phone. The app opens the provider's page
// in the browser, and the sign-in server sends the person back with a one-time
// code (PKCE flow): to walkthrough://auth-callback in the installed app, or to
// exp://<host>/--/auth-callback inside Expo Go (expo-linking's createURL).

export const MOBILE_AUTH_CALLBACK = "walkthrough://auth-callback";

export type MobileOAuthProvider = "google" | "azure";

export const MOBILE_OAUTH_PROVIDERS: { provider: MobileOAuthProvider; label: string }[] = [
  { provider: "google", label: "Continue with Google" },
  { provider: "azure", label: "Continue with Microsoft" },
];

export type AuthCallback =
  | { kind: "code"; code: string }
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
  const error = params.get("error_description") ?? params.get("error");
  if (error) return { kind: "error", message: error.replace(/\+/g, " ") };
  const code = params.get("code");
  return code ? { kind: "code", code } : null;
}
