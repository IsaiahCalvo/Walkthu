import { isWebFeatureOn, webReleaseChannel } from "@/lib/release-channel";

// Appearance (Nightly, flag "appearance"): Light, Dark or Match system, as
// the suite rules set out. The choice is saved on the device, not on the
// account. It sits on <html> as data-theme="light" | "dark"; every colour
// name in globals.css takes its value from that one attribute, so no
// component asks which mode it is in. With the flag off the attribute is
// never set and the app shows the dark set on :root.

export type Appearance = "light" | "dark" | "system";
export type Theme = "light" | "dark";

export const APPEARANCE_STORAGE_KEY = "walkthrough.appearance";
const APPEARANCE_FLAG_KEY = "walkthrough.flag.appearance";
const APPEARANCE_EVENT = "walkthrough:appearance";
const LIGHT_QUERY = "(prefers-color-scheme: light)";

export const APPEARANCE_OPTIONS: ReadonlyArray<{ id: Appearance; label: string }> = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "system", label: "Match system" },
];

export function parseAppearance(raw: unknown): Appearance {
  return raw === "light" || raw === "system" ? raw : "dark";
}

export function resolveTheme(appearance: Appearance, systemPrefersLight: boolean): Theme {
  if (appearance === "system") return systemPrefersLight ? "light" : "dark";
  return appearance;
}

export function isAppearanceOn(): boolean {
  return isWebFeatureOn("appearance");
}

export function loadAppearance(): Appearance {
  try {
    return parseAppearance(window.localStorage.getItem(APPEARANCE_STORAGE_KEY));
  } catch {
    return "dark";
  }
}

function systemPrefersLight(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(LIGHT_QUERY).matches;
}

export function applyAppearance(appearance: Appearance) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = resolveTheme(appearance, systemPrefersLight());
}

export function saveAppearance(appearance: Appearance) {
  try {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, appearance);
  } catch {
    // Blocked storage: the choice still holds until the page reloads.
  }
  applyAppearance(appearance);
  window.dispatchEvent(new CustomEvent(APPEARANCE_EVENT, { detail: appearance }));
}

/**
 * Keeps <html data-theme> right after the first paint: follows the system
 * while the choice is Match system, and follows a change made in another tab.
 * Returns the cleanup.
 */
export function watchAppearance(onChange?: (appearance: Appearance) => void): () => void {
  const sync = () => {
    const appearance = loadAppearance();
    applyAppearance(appearance);
    onChange?.(appearance);
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === APPEARANCE_STORAGE_KEY) sync();
  };
  const media = typeof window.matchMedia === "function" ? window.matchMedia(LIGHT_QUERY) : null;
  window.addEventListener(APPEARANCE_EVENT, sync);
  window.addEventListener("storage", onStorage);
  media?.addEventListener("change", sync);
  return () => {
    window.removeEventListener(APPEARANCE_EVENT, sync);
    window.removeEventListener("storage", onStorage);
    media?.removeEventListener("change", sync);
  };
}

/**
 * The script the root layout puts in <head>. It runs while the browser reads
 * the page, before anything is painted, so the app never flashes the wrong
 * mode. It follows the same rule as isFeatureOn: off in the stable build, on
 * in Nightly, and a test build follows the per-device flag override.
 */
export function appearanceBootScript(
  channel = webReleaseChannel(),
  testBuild = process.env.NODE_ENV !== "production",
): string {
  if (channel !== "nightly" && !testBuild) return "";
  const onByDefault = channel === "nightly";
  return `(function(){try{var s=window.localStorage,f=s.getItem(${JSON.stringify(
    APPEARANCE_FLAG_KEY,
  )}),on=f==="1"?true:f==="0"?false:${onByDefault};if(!on)return;var a=s.getItem(${JSON.stringify(
    APPEARANCE_STORAGE_KEY,
  )}),t=a==="light"?"light":a==="system"&&window.matchMedia&&window.matchMedia(${JSON.stringify(
    LIGHT_QUERY,
  )}).matches?"light":"dark";document.documentElement.setAttribute("data-theme",t)}catch(e){}})();`;
}
