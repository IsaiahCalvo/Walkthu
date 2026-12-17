// Appearance: Light, Dark or Match system, the same setting in all three
// suite apps (KAL-907, owner 2026-12-17: the theme choices match across
// Survey, Walkthru and Plot). The choice is saved on this device, never on
// the account, under one key every suite app reads. It sits on <html> as
// data-theme="light" | "dark"; every colour name in globals.css takes its
// value from that one attribute, so no component asks which mode it is in.
//
// public/boot-frame.js sets the attribute before the first paint (a twin of
// resolveTheme below, kept in step by appearance-setting.test.tsx), so the app
// never flashes the wrong mode. This module keeps it right after that.

export type Appearance = "light" | "dark" | "system";
export type Theme = "light" | "dark";

export const APPEARANCE_STORAGE_KEY = "kalvoe.appearance";
const APPEARANCE_EVENT = "kalvoe:appearance";
const DARK_QUERY = "(prefers-color-scheme: dark)";

/** Walkthru opens dark until the user picks, as Survey and Plot do. */
export const DEFAULT_APPEARANCE: Appearance = "dark";

export const APPEARANCE_OPTIONS: ReadonlyArray<{ id: Appearance; label: string }> = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "system", label: "Match system" },
];

export function parseAppearance(raw: unknown): Appearance {
  return raw === "light" || raw === "dark" || raw === "system" ? raw : DEFAULT_APPEARANCE;
}

export function resolveTheme(appearance: Appearance, systemPrefersDark: boolean): Theme {
  if (appearance === "system") return systemPrefersDark ? "dark" : "light";
  return appearance;
}

export function loadAppearance(): Appearance {
  try {
    return parseAppearance(window.localStorage.getItem(APPEARANCE_STORAGE_KEY));
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

function darkQuery(): MediaQueryList | null {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(DARK_QUERY)
    : null;
}

/** With no answer from the system, Match system paints dark, the default. */
function systemPrefersDark(): boolean {
  const query = darkQuery();
  if (!query) return true;
  if (query.matches) return true;
  return !(typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: light)").matches);
}

export function applyAppearance(appearance: Appearance) {
  if (typeof document === "undefined") return;
  const theme = resolveTheme(appearance, systemPrefersDark());
  const root = document.documentElement;
  if (root.dataset.theme !== theme) root.dataset.theme = theme;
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
 * live while the choice is Match system, and follows a change made in another
 * tab or in this one. Returns the cleanup.
 */
export function watchAppearance(onChange?: (appearance: Appearance) => void): () => void {
  let current = loadAppearance();
  const sync = (next: Appearance = loadAppearance()) => {
    current = next;
    applyAppearance(next);
    onChange?.(next);
  };
  const onEvent = (event: Event) => sync(parseAppearance((event as CustomEvent).detail));
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === APPEARANCE_STORAGE_KEY) sync();
  };
  const onSystem = () => sync(current);
  const media = darkQuery();
  window.addEventListener(APPEARANCE_EVENT, onEvent);
  window.addEventListener("storage", onStorage);
  media?.addEventListener?.("change", onSystem);
  return () => {
    window.removeEventListener(APPEARANCE_EVENT, onEvent);
    window.removeEventListener("storage", onStorage);
    media?.removeEventListener?.("change", onSystem);
  };
}
