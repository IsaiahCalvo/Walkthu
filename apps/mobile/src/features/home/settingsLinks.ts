// Settings has the same sections, in the same order, in every suite app
// (SUITE-RULES "Settings"): General first, the app's own tool settings next,
// then Subscription. Walkthru: General, Nodes, Capture & Audio, Connected
// services, Subscription. The ids match parseSettingsSection on the web.
// Never put the phone's session in a browser URL. Web sign-in stays separate
// from the native session.
export const webSettings = [
  { tab: "general", label: "General" },
  { tab: "nodes", label: "Nodes" },
  { tab: "capture", label: "Capture & Audio" },
  { tab: "connected", label: "Connected services" },
  { tab: "subscription", label: "Subscription" },
] as const;

export type WebSettingsTab = (typeof webSettings)[number]["tab"];

export function settingsLink(appUrl: string, channel: "stable" | "nightly", tab: WebSettingsTab) {
  const origin = channel === "nightly" ? "https://walkthru-nightly.kalvoe.com" : appUrl;
  return new URL(`/?section=settings&tab=${tab}`, origin).href;
}

/** The three ways in that Connected services lists, one row each (SUITE-RULES). */
export const connectedServices = [
  { provider: "email", label: "Kal Voe account" },
  { provider: "azure", label: "Microsoft" },
  { provider: "google", label: "Google" },
] as const;

/** The providers an account can sign in with, from Supabase's identities (and its first provider). */
export function linkedProviders(user: {
  identities?: Array<{ provider?: string | null }> | null;
  app_metadata?: { provider?: unknown; providers?: unknown } | null;
}): Set<string> {
  const found = new Set<string>();
  for (const identity of user.identities ?? []) if (identity?.provider) found.add(identity.provider);
  const providers = user.app_metadata?.providers;
  if (Array.isArray(providers)) for (const name of providers) if (typeof name === "string") found.add(name);
  if (typeof user.app_metadata?.provider === "string") found.add(user.app_metadata.provider);
  return found;
}
