// Google and Microsoft sign-in on the phone. The app opens the provider's page
// in the browser with the core Linking API (no extra native module, so it can
// ship as an over-the-air update), and the sign-in server sends the person
// back to walkthrough://auth-callback with a one-time code (PKCE flow).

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
export function parseAuthCallback(url: string | null | undefined): AuthCallback {
  if (!url || !url.startsWith(MOBILE_AUTH_CALLBACK)) return null;
  const rest = url.slice(MOBILE_AUTH_CALLBACK.length);
  const params = new URLSearchParams(rest.replace(/^[/?#]+/, "").replace(/#/g, "&"));
  const error = params.get("error_description") ?? params.get("error");
  if (error) return { kind: "error", message: error.replace(/\+/g, " ") };
  const code = params.get("code");
  return code ? { kind: "code", code } : null;
}
