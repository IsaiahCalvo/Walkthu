// Match parseSettingsSection in web/Home. Never put the phone's session in
// a browser URL. Web sign-in stays separate from the native session.
export const webSettings = [
  { tab: "connected", label: "Connected services" },
  { tab: "capture", label: "Capture and transcription" },
  { tab: "nodes", label: "Node settings" },
  { tab: "subscription", label: "Plan and workspace" },
] as const;

export type WebSettingsTab = (typeof webSettings)[number]["tab"];

export function settingsLink(appUrl: string, channel: "stable" | "nightly", tab: WebSettingsTab) {
  const origin = channel === "nightly" ? "https://walkthru-nightly.kalvoe.com" : appUrl;
  return new URL(`/?section=settings&tab=${tab}`, origin).href;
}
