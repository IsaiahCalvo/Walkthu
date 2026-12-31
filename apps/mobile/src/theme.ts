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
  ok: "#63be7b",
  warn: "#ffeb84",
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
  groundHover: "#242426", // ground-hover: a control resting on ground
  groundPressed: "#0b0b0c", // ground-pressed: a finger down on a control resting on ground
  focus: "rgba(210,209,204,0.7)", // the 2px keyboard focus ring
  // Survey's solid destructive button (tokens.css --danger-fill, --on-danger, --danger-press).
  dangerFill: "#dc2626",
  onDanger: "#ffffff",
  dangerPress: "#b91c1c",
  // Survey's calm alert (tokens.css --alert-*): a soft tint inside a thin edge.
  dangerSoft: "rgba(239,68,68,0.16)",
  dangerEdge: "rgba(239,68,68,0.45)",
  warnSoft: "rgba(255,235,132,0.16)",
  warnEdge: "rgba(255,235,132,0.45)",
  // Survey's one modal scrim without its blur (--overlay-scrim, blur off).
  dialogScrim: "rgba(10,10,11,0.72)",
};

/**
 * Survey's shadows (tokens.css): popover 0 12 28 .5, sheet 0 -15 38 .5,
 * dialog 0 24 60 .55. React Native's shadowRadius is about half a CSS blur.
 */
export const shadows = {
  popover: { shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 14, shadowOffset: { width: 0, height: 12 }, elevation: 12 },
  sheet: { shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 19, shadowOffset: { width: 0, height: -15 }, elevation: 16 },
  dialog: { shadowColor: "#000", shadowOpacity: 0.55, shadowRadius: 30, shadowOffset: { width: 0, height: 24 }, elevation: 24 },
  toast: { shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 15, shadowOffset: { width: 0, height: 12 }, elevation: 12 },
} as const;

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
  ok: "#107c41",
  warn: "#9c5700",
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
  // KAL-945's tokens, light values from Survey's light set (KAL-907).
  groundHover: "#ebebeb", // ground-hover
  groundPressed: "#e0e0e0", // ground-pressed
  focus: "rgba(75,75,75,0.7)",
  dangerFill: "#d92d20", // a white label on it measures 4.83:1
  onDanger: "#ffffff",
  dangerPress: "#b42318",
  dangerSoft: "rgba(217,45,32,0.10)",
  dangerEdge: "rgba(217,45,32,0.45)",
  warnSoft: "rgba(156,87,0,0.10)",
  warnEdge: "rgba(156,87,0,0.45)",
  dialogScrim: "rgba(19,19,21,0.45)", // Survey's light --overlay-scrim, blur off
};

/**
 * Survey's light shadows (tokens.css under data-theme="light"): popover
 * 0 12 28 .12, sheet 0 -10 30 .10, dialog 0 24 60 .16, toast as the popover;
 * the light hairline is each card's own 1px border.
 */
type Shadow = {
  shadowColor: string;
  shadowOpacity: number;
  shadowRadius: number;
  shadowOffset: { width: number; height: number };
  elevation: number;
};
export type Shadows = Record<keyof typeof shadows, Shadow>;

export const lightShadows: Shadows = {
  popover: { shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 12 }, elevation: 6 },
  sheet: { shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 15, shadowOffset: { width: 0, height: -10 }, elevation: 8 },
  dialog: { shadowColor: "#000", shadowOpacity: 0.16, shadowRadius: 30, shadowOffset: { width: 0, height: 24 }, elevation: 12 },
  toast: { shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 12 }, elevation: 6 },
};

/** The shadows for the mode whose colours a makeStyles factory was given. */
export function shadowsFor(colors: Colors): Shadows {
  return colors === lightColors ? lightShadows : shadows;
}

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
