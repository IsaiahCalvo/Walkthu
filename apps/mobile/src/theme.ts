// Walkthru's desktop look on the phone: the same grey and coral, Geist type
// and square 2px corners as the web app, laid out like Survey's phone app
// (title row, search, bordered list, bottom tab bar).
//
// Values from the suite colour rule (docs/suite/SUITE-RULES.md, "One colour
// set"). Components read them through useTheme() / makeStyles() in
// src/appearance.tsx, never from these objects directly. Walkthru is dark
// only (owner 2026-11-24).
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

export const fonts = {
  regular: "Geist_400Regular",
  medium: "Geist_500Medium",
  semibold: "Geist_600SemiBold",
  mono: "GeistMono_400Regular",
  monoMedium: "GeistMono_500Medium",
} as const;

export const radius = 2;

export function makeType(colors: Colors) {
  return StyleSheet.create({
    screenTitle: { fontFamily: fonts.semibold, fontSize: 24, color: colors.ink, letterSpacing: -0.3 },
    title: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
    body: { fontFamily: fonts.regular, fontSize: 14, color: colors.inkSoft, lineHeight: 20 },
    meta: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.inkMuted },
    // The desktop's small uppercase mono labels (section heads, counts, states).
    label: {
      fontFamily: fonts.monoMedium,
      fontSize: 10.5,
      letterSpacing: 0.8,
      textTransform: "uppercase",
      color: colors.inkMuted,
    },
  });
}

export type TypeStyles = ReturnType<typeof makeType>;
