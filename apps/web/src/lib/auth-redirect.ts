import { publicAppUrl } from "@/lib/public-app-url";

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
    return publicAppUrl() || "http://localhost:3000";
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

/** The sign-in page while an account waits for the code from its authenticator app (KAL-1086). */
export function secondStepPage(next: string): string {
  const query = new URLSearchParams({ view: "code" });
  if (next !== "/") query.set("next", next);
  return `/auth?${query}`;
}

export function authCallbackUrl(origin: string, next?: string): string {
  const url = new URL("/auth/callback", origin);
  if (next) url.searchParams.set("next", safeNextPath(next));
  return url.toString();
}

/** Where the desktop app waits for a sign-in in the person's own browser (KAL-1078). */
export const DESKTOP_RETURN_FIELD = "desktopReturn";
const DESKTOP_RETURN = /^http:\/\/127\.0\.0\.1:\d{4,5}\/[a-f0-9]{24}$/;

/** Only an address on the person's own computer, in the shape the app makes. */
export function desktopReturn(formData: FormData): string | null {
  const value = formData.get(DESKTOP_RETURN_FIELD);
  return typeof value === "string" && DESKTOP_RETURN.test(value) ? value : null;
}

function firstValue(value: string | null): string | null {
  if (!value) return null;
  const first = value.split(",")[0]?.trim();
  return first ? first : null;
}
