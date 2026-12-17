// Appearance: Light, Dark or Match system, the same setting in all three
// suite apps (KAL-907). Saved on this phone, not the account, under the key
// every suite app reads. Pure helpers, so they test without React Native.
export type Appearance = "light" | "dark" | "system";
export type Theme = "light" | "dark";

export const APPEARANCE_STORAGE_KEY = "kalvoe.appearance";

export const APPEARANCE_OPTIONS: ReadonlyArray<{ value: Appearance; label: string }> = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Match system" },
];

// Walkthru opens dark until the user picks, as Survey and Plot do.
export function parseAppearance(value: string | null | undefined): Appearance {
  return value === "light" || value === "dark" || value === "system" ? value : "dark";
}

// Match system follows the phone; with no answer from it, dark.
export function resolveTheme(
  appearance: Appearance,
  systemScheme: string | null | undefined,
): Theme {
  if (appearance === "system") return systemScheme === "light" ? "light" : "dark";
  return appearance;
}
