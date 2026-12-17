// Walkthru's phone look follows Survey's phone layout (owner 2026-12-07:
// "the mobile app should be extremely similar to Survey"): Survey's greys,
// corners and phone type scale, with Walkthru's own coral accent. Sizes and
// layout numbers live in src/phoneLayout.ts.
//
// Values from the suite colour rule (docs/suite/SUITE-RULES.md, "One colour
// set"). Components read them through useTheme() / makeStyles() in
// src/appearance.tsx, never from these objects directly, so Light, Dark and
// Match system all repaint (KAL-907).
import { StyleSheet } from "react-native";

export const darkColors = {
  paper: "#1c1c1e", // panel
  paperDeep: "#131315", // ground
  paperRaised: "#242426", // raised
  paperRaised2: "#2c2c2f", // raised-2
  ink: "#e8e7e2", // text
  inkSoft: "#d2d1cc", // text-2
  inkMuted: "#9a9a97", // text-3: captions, placeholders, quiet icons
  inkQuiet: "#5c5c5a", // text-off: disabled only, too faint to read on purpose
  rule: "#2c2c2f", // line
  ruleStrong: "#3f3f43", // line-strong
  edge: "#737378",
  accent: "#e07a5e",
  accentHover: "#e89179",
  accentPressed: "#c7634a",
  onAccent: "#131315",
  accentTint: "#e07a5e26",
  ok: "#8baa6e",
  warn: "#d4a54a",
  danger: "#ef4444",
  dangerText: "#f87171",
  dangerTint: "#ef444426",
  pressed: "#131315", // a finger down: ground in dark
  pressedOnRaised: "#131315", // pressed-2: a finger down on a control resting on raised
  inkPressed: "#c2c1bc", // a finger down on the light "ink" button (web --ink-pressed)
  dangerTintPressed: "#ef444440", // a finger down on the red-tinted delete button
  pressTint: "#00000052", // web --state-pressed: a press on something already on ground
  scrim: "#00000080",
  pageWhite: "#f5f2ea",
};

export type Colors = typeof darkColors;

// The suite table's Light column and Walkthru's light coral, the same values
// as the web's html[data-theme="light"] and Survey's light set.
export const lightColors: Colors = {
  paper: "#ffffff",
  paperDeep: "#f4f4f6",
  paperRaised: "#f5f5f5",
  paperRaised2: "#ebebeb",
  ink: "#131313",
  inkSoft: "#4b4b4b",
  inkMuted: "#666666",
  inkQuiet: "#a3a3a3",
  rule: "#ececec",
  ruleStrong: "#d4d4d4",
  edge: "#8a8a8f",
  accent: "#ba4f2c",
  accentHover: "#a64525",
  accentPressed: "#8f3a1e",
  onAccent: "#ffffff",
  accentTint: "#ba4f2c1a",
  ok: "#1f7a4d",
  warn: "#9a5b00",
  danger: "#d92d20",
  dangerText: "#b42318",
  dangerTint: "#d92d201a",
  pressed: "#ebebeb", // a finger down: raised-2 in light
  pressedOnRaised: "#e0e0e0",
  inkPressed: "#3f3f43",
  dangerTintPressed: "#d92d2033",
  pressTint: "#00000014",
  scrim: "#13131552",
  pageWhite: "#f5f2ea",
};

export const fonts = {
  regular: "Geist_400Regular",
  medium: "Geist_500Medium",
  semibold: "Geist_600SemiBold",
  bold: "Geist_700Bold",
  mono: "GeistMono_400Regular",
  monoMedium: "GeistMono_500Medium",
} as const;

// Survey's corners (src/styles/tokens.css): 4 chip, 6 control, 8 card or
// popup, 10 list panel or dialog, 16 phone sheet. `radius` is the control one.
export const radii = {
  chip: 4,
  control: 6,
  card: 8,
  panel: 10,
  sheet: 16,
  pill: 999,
} as const;

export const radius = radii.control;

export function makeType(colors: Colors) {
  return StyleSheet.create({
    // Survey's phone type scale (design.md): titles 22/700, rows 14/500,
    // meta 12/500 in text-3, section labels 12/600 in text-3 with no caps.
    screenTitle: { fontFamily: fonts.bold, fontSize: 22, color: colors.ink, letterSpacing: 0 },
    title: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 20, color: colors.ink },
    body: { fontFamily: fonts.regular, fontSize: 14, color: colors.inkSoft, lineHeight: 20 },
    meta: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.inkMuted },
    label: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, color: colors.inkMuted },
  });
}

export type TypeStyles = ReturnType<typeof makeType>;
