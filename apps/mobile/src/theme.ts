// Walkthru's desktop look on the phone: the same dark "ink" palette, Geist
// type and square 2px corners as the web home and viewer
// (apps/web/src/components/upload/home-tab-content.tsx), laid out like
// Survey's phone app (title row, search, bordered list, bottom tab bar).
import { StyleSheet } from "react-native";

// Values from the suite colour rule (docs/suite/SUITE-RULES.md, "One colour
// set"), dark column, the same names as the web app's globals.css.
export const colors = {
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
  pageWhite: "#f5f2ea",
} as const;

export const fonts = {
  regular: "Geist_400Regular",
  medium: "Geist_500Medium",
  semibold: "Geist_600SemiBold",
  mono: "GeistMono_400Regular",
  monoMedium: "GeistMono_500Medium",
} as const;

export const radius = 2;

export const type = StyleSheet.create({
  screenTitle: { fontFamily: fonts.semibold, fontSize: 26, color: colors.ink, letterSpacing: -0.3 },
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
