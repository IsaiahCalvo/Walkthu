// Walkthru's desktop look on the phone: the same dark "ink" palette, Geist
// type and square 2px corners as the web home and viewer
// (apps/web/src/components/upload/home-tab-content.tsx), laid out like
// Survey's phone app (title row, search, bordered list, bottom tab bar).
import { StyleSheet } from "react-native";

export const colors = {
  paper: "#1c1c1e",
  paperDeep: "#131315",
  paperRaised: "#242426",
  ink: "#e8e7e2",
  inkSoft: "#d2d1cc",
  inkMuted: "#8c8c8a",
  inkQuiet: "#5c5c5a",
  rule: "#2c2c2f",
  ruleStrong: "#3f3f43",
  accent: "#e07a5e",
  accentTint: "#e07a5e26",
  ok: "#8baa6e",
  danger: "#e5534b",
  dangerTint: "#e5534b26",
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
