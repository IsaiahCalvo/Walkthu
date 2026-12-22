// Helpers for sign-in flows that leave the app and come back: password reset
// emails, email confirmation links, and Google / Microsoft sign-in.

// "custom:kalvoe" is the shared Kal Voe account: Survey's Supabase project
// acting as the sign-in provider for every Kal Voe app, so one login works in
// Walkthru, Plot and Survey. "google" and "azure" (Microsoft) are Supabase's
// built-in providers, kept for a direct setup.
export type OAuthProvider = "custom:kalvoe" | "google" | "azure";

const OAUTH_PROVIDERS: readonly OAuthProvider[] = [
  "custom:kalvoe",
  "google",
  "azure",
];

export const OAUTH_PROVIDER_LABELS: Record<OAuthProvider, string> = {
  "custom:kalvoe": "Continue with Kal Voe account",
  google: "Continue with Google",
  azure: "Continue with Microsoft",
};

// A provider button only shows once that provider is switched on in Supabase
// Auth. AUTH_OAUTH_PROVIDERS lists them, comma separated
// ("custom:kalvoe" or "google,azure").
export function enabledOAuthProviders(
  env: Record<string, string | undefined> = process.env,
): OAuthProvider[] {
  const raw = env.AUTH_OAUTH_PROVIDERS ?? "";
  const wanted = new Set(
    raw
      .split(",")
      .map((part) => part.trim().toLowerCase())
      .filter(Boolean),
  );
  return OAUTH_PROVIDERS.filter((provider) => wanted.has(provider));
}

/**
 * The ways to sign in that Home names, from the same list as the buttons on
 * Sign in: "Google, Microsoft or your email", or just "your email" (#736).
 */
export function signInWaysText(providers: readonly OAuthProvider[]): string {
  const names = [
    providers.includes("google") ? "Google" : null,
    providers.includes("azure") ? "Microsoft" : null,
  ].filter((name): name is string => name !== null);
  return names.length ? `${names.join(", ")} or your email` : "your email";
}

export function isOAuthProvider(value: unknown): value is OAuthProvider {
  return (
    typeof value === "string" &&
    (OAUTH_PROVIDERS as readonly string[]).includes(value)
  );
}

// Build the origin from the request, not NEXT_PUBLIC_APP_URL, so Nightly and
// preview deployments send people back to the deployment they started on.
// Supabase still checks the full redirect URL against its allow list, so a
// forged Host header cannot send a sign-in anywhere unapproved.
export function requestOrigin(headerList: Pick<Headers, "get">): string {
  const host =
    firstValue(headerList.get("x-forwarded-host")) ??
    firstValue(headerList.get("host"));
  if (!host) {
    return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(
      /\/+$/,
      "",
    );
  }
  const forwardedProto = firstValue(headerList.get("x-forwarded-proto"));
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const proto = forwardedProto ?? (isLocal ? "http" : "https");
  return `${proto}://${host}`;
}

// Only same-site paths are allowed after sign-in, never another origin
// ("//evil.example" or "https://...").
export function safeNextPath(next: unknown, fallback = "/"): string {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) {
    return fallback;
  }
  return next;
}

export function authCallbackUrl(origin: string, next?: string): string {
  const url = new URL("/auth/callback", origin);
  if (next) url.searchParams.set("next", safeNextPath(next));
  return url.toString();
}

function firstValue(value: string | null): string | null {
  if (!value) return null;
  const first = value.split(",")[0]?.trim();
  return first ? first : null;
}
