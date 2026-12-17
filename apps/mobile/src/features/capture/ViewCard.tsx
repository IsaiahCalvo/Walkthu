import { Pressable, Text, View } from "react-native";
import { SurveyIcon } from "@/components/SurveyIcon";
import { makeStyles, useTheme } from "@/appearance";
import { fonts } from "@/theme";
import { MenuHeading, MenuRow, MenuRule } from "./PlanPopover";
import { Segmented } from "./Segmented";
import type { PaperGuide } from "./PlanPaper";
import { MAX_PLAN_ZOOM, type ZoomTarget } from "./planGeometry";
import { zoomStep } from "./zoomStep";

export type FitChoice = Exclude<ZoomTarget, number>;

// Survey's View card (MobilePdfViewerChrome, the page pill's chevron): a
// − 125% + stepper in steps of 1.25x, the fit choices with a check on the
// one in use, then the view choices. Walkthru's are the paper guides.
export function ViewCard({ percent, fit, zoom, chooseFit, paper, choosePaper, hideMarks, toggleMarks }: {
  percent: number | null; fit: FitChoice | null;
  zoom: (percent: number) => void; chooseFit: (fit: FitChoice) => void;
  paper: PaperGuide; choosePaper: (paper: PaperGuide) => void;
  /** Survey's view choice: the plan without its drawn marks (Nodes stay). */
  hideMarks?: boolean; toggleMarks?: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const now = percent ?? 100;
  const max = MAX_PLAN_ZOOM * 100;
  return <>
    <View style={styles.stepper}>
      <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" disabled={percent === null || now <= 100}
        hitSlop={4} onPress={() => zoom(zoomStep(now, -1))} style={({ pressed }) => [styles.step, pressed && styles.pressed]}>
        <View style={[styles.minus, { backgroundColor: now <= 100 ? colors.inkQuiet : colors.ink }]} />
      </Pressable>
      <Text accessibilityLiveRegion="polite" accessibilityLabel={`Zoom ${now} percent`} style={styles.percent}>{percent === null ? "–" : now + "%"}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" disabled={percent === null || now >= max}
        hitSlop={4} onPress={() => zoom(zoomStep(now, 1))} style={({ pressed }) => [styles.step, pressed && styles.pressed]}>
        <SurveyIcon name="plus" size={16} color={now >= max ? colors.inkQuiet : colors.ink} />
      </Pressable>
    </View>
    <MenuRule />
    <MenuRow label="Fit page" checked={fit === "page"} disabled={percent === null} onPress={() => chooseFit("page")} />
    <MenuRow label="Fit width" checked={fit === "width"} disabled={percent === null} onPress={() => chooseFit("width")} />
    <MenuRow label="Fit height" checked={fit === "height"} disabled={percent === null} onPress={() => chooseFit("height")} />
    {toggleMarks ? <MenuRow label="Hide marks" checked={Boolean(hideMarks)} onPress={toggleMarks} /> : null}
    <MenuRule />
    <MenuHeading>Paper</MenuHeading>
    <View style={styles.paper}>
      <Segmented label="Paper guides" value={paper} options={["Plain", "Graph", "Ruled"] as const} onChange={choosePaper} />
    </View>
  </>;
}

const useStyles = makeStyles(colors => ({
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4, minHeight: 44 },
  step: { width: 44, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 6 },
  pressed: { backgroundColor: colors.pressed },
  minus: { width: 12, height: 1.5, borderRadius: 1 },
  percent: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink, fontVariant: ["tabular-nums"] },
  paper: { paddingHorizontal: 10, paddingTop: 4, paddingBottom: 8 },
}));
