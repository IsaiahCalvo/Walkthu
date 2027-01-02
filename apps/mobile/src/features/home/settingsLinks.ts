import { settingsSections, type SettingsSectionId } from "../../../../web/src/vendor/survey-home/settingsSections.js";

// Settings has the same sections, in the same order and words, in every suite
// app (SUITE-RULES "Settings"). They come from the list all three share
// (KAL-1088); these screens show while the phone is offline, so they leave out
// the two whose settings the web screens keep in the page itself.
// Never put the phone's session in a browser URL. Web sign-in stays separate
// from the native session.
const IN_THE_PAGE: readonly SettingsSectionId[] = ["annotations", "privacy"];
export type WebSettingsTab = SettingsSectionId;
export const webSettings = settingsSections("walkthru", { signedIn: true })
  .filter(({ id }) => !IN_THE_PAGE.includes(id))
  .map(({ id, label, icon }) => ({ tab: id, label, icon }));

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
