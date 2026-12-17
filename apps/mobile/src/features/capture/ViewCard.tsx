import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { SurveyIcon, type SurveyIconName } from "@/components/SurveyIcon";
import { makeStyles, useTheme } from "@/appearance";
import { fonts } from "@/theme";
import type { PaperGuide } from "./PlanPaper";
import { MAX_PLAN_ZOOM } from "./planGeometry";
import { fitWord, type FitChoice } from "./viewCardLayout";
import { zoomStep } from "./zoomStep";

export { viewCardWidth, type FitChoice } from "./viewCardLayout";

export const VIEW_FITS: { id: FitChoice; label: string; icon: SurveyIconName }[] = [
  { id: "page", label: "Fit page", icon: "fitPage" },
  { id: "width", label: "Fit width", icon: "fitWidth" },
  { id: "height", label: "Fit height", icon: "fitHeight" },
];
const PAPERS = ["Plain", "Graph", "Ruled"] as const;

// Survey's phone View card (the page pill's chevron; ViewStripMenu `phone`,
// AppShell viewCardBody, ViewStripMenu.css "calm" phone card): the title,
// the − 125% + zoom steps (1.25x a tap), then rows of one shape (the name
// over the chosen value, one segmented control on the right): Fit, and
// Walkthru's Paper guides. The view switches sit on the foot, each a picture
// over its word. A pick changes the view and leaves the card open.
export function ViewCard({ percent, minPercent = 100, fit, zoom, chooseFit, paper, choosePaper, hideMarks, toggleMarks }: {
  percent: number | null; fit: FitChoice | null;
  /** How far the view zooms out (the page column: its whole tallest page; fit width is 100%). */
  minPercent?: number;
  zoom: (percent: number) => void; chooseFit: (fit: FitChoice) => void;
  paper: PaperGuide; choosePaper: (paper: PaperGuide) => void;
  /** Survey's view choice: the plan without its drawn marks (Nodes stay). */
  hideMarks?: boolean; toggleMarks?: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const now = percent ?? 100;
  const max = MAX_PLAN_ZOOM * 100;
  const off = percent === null;
  const outOff = off || now <= minPercent, inOff = off || now >= max;
  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.title}>View</Text>
    <View accessibilityLabel="Zoom level" style={styles.stepper}>
      <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" disabled={outOff} accessibilityState={{ disabled: outOff }}
        hitSlop={4} onPress={() => zoom(zoomStep(now, -1, minPercent))} style={({ pressed }) => [styles.step, pressed && styles.stepPressed]}>
        <SurveyIcon name="minus" size={17} color={outOff ? colors.inkQuiet : colors.inkSoft} />
      </Pressable>
      <Text accessibilityLiveRegion="polite" accessibilityLabel={off ? "Zoom" : `Zoom ${now} percent`} style={styles.percent}>
        {off ? "–" : now + "%"}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" disabled={inOff} accessibilityState={{ disabled: inOff }}
        hitSlop={4} onPress={() => zoom(zoomStep(now, 1, minPercent))} style={({ pressed }) => [styles.step, pressed && styles.stepPressed]}>
        <SurveyIcon name="plus" size={17} color={inOff ? colors.inkQuiet : colors.inkSoft} />
      </Pressable>
    </View>
    <View style={styles.rows}>
      <ViewRow label="Fit" value={fitWord(fit)} off={off}>
        {VIEW_FITS.map(option => <Cell key={option.id} label={option.label} on={fit === option.id} off={off}
          onPick={() => chooseFit(option.id)} icon={option.icon} />)}
      </ViewRow>
      <ViewRow label="Paper" value={paper}>
        {PAPERS.map(option => <Cell key={option} label={option} text={option} on={paper === option}
          onPick={() => choosePaper(option)} />)}
      </ViewRow>
    </View>
    {toggleMarks ? <View accessibilityRole="toolbar" accessibilityLabel="View options" style={styles.toggles}>
      <Pressable accessibilityRole="switch" accessibilityLabel="Hide all marks" accessibilityState={{ checked: Boolean(hideMarks) }}
        onPress={toggleMarks} style={({ pressed }) => [styles.toggle, hideMarks && styles.toggleOn, pressed && styles.togglePressed]}>
        <EyeGlyph open={!hideMarks} color={hideMarks ? colors.accent : colors.inkMuted} />
        <Text numberOfLines={1} style={[styles.toggleWord, hideMarks && { color: colors.ink }]}>Hide marks</Text>
      </Pressable>
    </View> : null}
  </View>;
}

/** One row: the name over the chosen value, then one segmented control. */
function ViewRow({ label, value, off, children }: { label: string; value: string; off?: boolean; children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.row}>
    <View style={styles.name}>
      <Text style={[styles.label, off && styles.labelOff]}>{label}</Text>
      <Text numberOfLines={1} style={[styles.value, off && styles.labelOff]}>{value}</Text>
    </View>
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.seg}>{children}</View>
  </View>;
}

function Cell({ label, icon, text, on, off, onPick }: {
  label: string; icon?: SurveyIconName; text?: string; on: boolean; off?: boolean; onPick: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const ink = off ? colors.inkQuiet : on ? colors.accent : colors.inkMuted;
  return <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: on, disabled: off }}
    disabled={off} hitSlop={{ top: 8, bottom: 8 }} onPress={() => { if (!on) onPick(); }}
    style={({ pressed }) => [styles.cell, on && styles.cellOn, pressed && !on && styles.cellPressed]}>
    {icon ? <SurveyIcon name={icon} size={18} color={ink} />
      : <Text style={[styles.cellText, { color: ink }, on && styles.cellTextOn]}>{text}</Text>}
  </Pressable>;
}

/** Survey's EyeGlyph (AppShell's Hide marks): Lucide eye, struck through while the marks are hidden. */
function EyeGlyph({ open, color }: { open: boolean; color: string }) {
  return <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
    {open ? <>
      <Path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0" />
      <Circle cx="12" cy="12" r="3" />
    </> : <>
      <Path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c4.4 0 8.4 2.7 9.94 6.65a1 1 0 0 1 0 .7 10.75 10.75 0 0 1-1.44 2.49" />
      <Path d="M14.08 14.16a3 3 0 0 1-4.24-4.24" />
      <Path d="M17.48 17.5A10.75 10.75 0 0 1 2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 4.44-5.14" />
      <Path d="m2 2 20 20" />
    </>}
  </Svg>;
}

const useStyles = makeStyles(colors => ({
  card: { paddingHorizontal: 12, paddingVertical: 8 },
  title: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: colors.ink, paddingHorizontal: 2, paddingBottom: 2 },
  // Survey's steppers: 28pt buttons (36 to the finger), the live reading
  // centred between them in 400 14/18 text-2, a hairline under the row.
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4,
    borderBottomWidth: 1, borderColor: colors.rule },
  step: { width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: 6 },
  stepPressed: { backgroundColor: colors.pressed },
  percent: { flex: 1, textAlign: "center", fontFamily: fonts.regular, fontSize: 14, lineHeight: 18, color: colors.inkSoft, fontVariant: ["tabular-nums"] },
  rows: { gap: 12, paddingVertical: 12 },
  // Every row the same two columns: a 72pt name column, then the choices.
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { width: 72, gap: 1 },
  label: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 16, color: colors.ink },
  value: { height: 13, fontFamily: fonts.regular, fontSize: 11, lineHeight: 13, color: colors.inkMuted },
  labelOff: { color: colors.inkQuiet },
  // The well: raised, 2pt in and between; a chosen cell is raised-2 with a
  // hairline and an accent picture. A press is pressed-2, never a fade.
  seg: { flex: 1, flexDirection: "row", gap: 2, padding: 2, borderRadius: 6, backgroundColor: colors.paperRaised },
  cell: { flex: 1, height: 28, alignItems: "center", justifyContent: "center", borderRadius: 4 },
  cellOn: { backgroundColor: colors.paperRaised2, borderWidth: 1, borderColor: colors.rule },
  cellPressed: { backgroundColor: colors.pressedOnRaised },
  cellText: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 14 },
  cellTextOn: { fontFamily: fonts.semibold },
  // The foot: a hairline, then the view switches three a row, each a picture over its word.
  toggles: { flexDirection: "row", paddingTop: 6, borderTopWidth: 1, borderColor: colors.rule },
  toggle: { width: "33.333%", minHeight: 46, alignItems: "center", justifyContent: "center", gap: 3, borderRadius: 6, paddingHorizontal: 2 },
  toggleOn: { backgroundColor: colors.paperRaised2 },
  togglePressed: { backgroundColor: colors.pressed },
  toggleWord: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 13, color: colors.inkSoft },
}));
