// Appearance: Light, Dark or Match system, saved on this phone (not the
// account), as the suite colour rule asks. Pure helpers, so they test without
// React Native.
export type Appearance = "light" | "dark" | "system";
export type Theme = "light" | "dark";

export const APPEARANCE_STORAGE_KEY = "walkthrough.appearance";

export const APPEARANCE_OPTIONS: ReadonlyArray<{ value: Appearance; label: string }> = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Match system" },
];

// Walkthru opens dark until the user picks.
export function parseAppearance(value: string | null | undefined): Appearance {
  return value === "light" || value === "system" ? value : "dark";
}

export function resolveTheme(
  appearance: Appearance,
  systemScheme: string | null | undefined,
): Theme {
  if (appearance === "system") return systemScheme === "light" ? "light" : "dark";
  return appearance;
}
