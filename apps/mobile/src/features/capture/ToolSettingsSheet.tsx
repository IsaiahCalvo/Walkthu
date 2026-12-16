import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Sheet, SectionLabel } from "@/components/ui";
import { SurveyIcon } from "@/components/SurveyIcon";
import { makeStyles, useTheme } from "@/appearance";
import { fonts } from "@/theme";
import { FadeSwap, PlanSlider } from "./PlanControls";
import { Segmented } from "./Segmented";
import { ColorPicker } from "./ColorSheet";
import { HIGHLIGHT_PRESETS } from "./colorMath";
import { eraserRadii, type DrawTool, type EraserRadius } from "./marks";
import { fontSizes, patterns, pixels, points, widthSteps, type PaintTool, type ToolPaint } from "./toolPaint";

export const TOOL_NAMES: Record<DrawTool, string> = {
  pen: "Pen", highlighter: "Highlighter", eraser: "Eraser", rectangle: "Rectangle", ellipse: "Ellipse",
  polygon: "Polygon", cloud: "Cloud", polyline: "Polyline", line: "Line", arrow: "Arrow", text: "Text box", callout: "Callout",
};

export type ToolSheetPanel = "settings" | "color" | "fill";

const DASH: Record<string, string | undefined> = { solid: undefined, dashed: "8 5", dotted: "1.5 4", longDash: "16 6", dashDot: "10 4 2 4" };

export function canFill(tool: DrawTool) {
  return tool === "rectangle" || tool === "ellipse" || tool === "polygon" || tool === "cloud";
}

/**
 * Survey's tool settings sheet (MobileToolSheetControls): the "…" at the end of
 * the strip opens it. A live preview, Size as a slider and a field, Colour,
 * Opacity, Line style as a segmented control, and Fill. The colour picker
 * opens inside the same sheet: its content swaps with a fade, the dim never
 * changes. No Done: a swipe or a tap outside closes it.
 */
export function ToolSettingsSheet({ tool, panel, setPanel, paint, change, eraserRadius, changeEraser, onClose, bottomInset }: {
  tool: DrawTool | null; panel: ToolSheetPanel; setPanel: (panel: ToolSheetPanel) => void;
  paint: ToolPaint | null; change: (paint: ToolPaint) => void;
  eraserRadius: EraserRadius; changeEraser: (radius: EraserRadius) => void; onClose: () => void;
  /** The plan's dock, which the sheet stands on. */
  bottomInset?: number;
}) {
  const visible = tool !== null;
  const title = !tool ? "Tool" : panel === "color" ? "Colour" : panel === "fill" ? "Fill" : TOOL_NAMES[tool];
  return <Sheet visible={visible} title={title} hideDone={panel === "settings"} bottomInset={bottomInset}
    onClose={onClose} onDone={() => setPanel("settings")}>
    {tool ? <FadeSwap swapKey={panel}>
      {panel === "settings" || !paint || tool === "eraser"
        ? <SettingsBody tool={tool} paint={paint} change={change} eraserRadius={eraserRadius} changeEraser={changeEraser} setPanel={setPanel} />
        : panel === "color"
          ? <ColorPicker color={paint.color} opacity={tool === "text" || tool === "callout" ? undefined : paint.opacity ?? 1}
              presets={tool === "highlighter" ? HIGHLIGHT_PRESETS : undefined}
              onColor={color => color && change({ ...paint, color })} onOpacity={opacity => change({ ...paint, opacity })} />
          : <ColorPicker color={paint.fillColor ?? null} opacity={paint.fillOpacity ?? 1} allowNone
              onColor={fillColor => change({ ...paint, fillColor: fillColor ?? undefined, fillOpacity: fillColor ? paint.fillOpacity ?? 1 : undefined })}
              onOpacity={fillOpacity => change({ ...paint, fillOpacity })} />}
    </FadeSwap> : null}
  </Sheet>;
}

function SettingsBody({ tool, paint, change, eraserRadius, changeEraser, setPanel }: {
  tool: DrawTool; paint: ToolPaint | null; change: (paint: ToolPaint) => void;
  eraserRadius: EraserRadius; changeEraser: (radius: EraserRadius) => void; setPanel: (panel: ToolSheetPanel) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  if (tool === "eraser" || !paint) {
    return <>
      <Text style={styles.note}>Erases whole marks.</Text>
      <SectionLabel>Size</SectionLabel>
      <Segmented label="Eraser size" value={String(eraserRadius)}
        options={eraserRadii.map(radius => ({ value: String(radius), label: String(radius * 2) }))}
        onChange={value => changeEraser(Number(value) as EraserRadius)} />
    </>;
  }
  const paintTool = tool as PaintTool;
  const text = tool === "text" || tool === "callout";
  const sizes = text ? fontSizes : widthSteps(paintTool);
  const size = text ? points(paint.fontSizePx ?? pixels(12)) : points(paint.widthPx);
  const setSize = (pt: number) => change(text ? { ...paint, fontSizePx: pixels(pt) } : { ...paint, widthPx: pixels(pt) });
  return <>
    <Preview tool={tool} paint={paint} />
    <SectionLabel>{text ? "Text size" : "Size"}</SectionLabel>
    <View style={styles.sizeRow}>
      <View style={styles.grow}>
        <PlanSlider label={text ? "Text size" : "Stroke width"} min={0} max={sizes.length - 1} step={1}
          value={nearestIndex(sizes, size)} valueText={size + " pt"} onChange={index => setSize(sizes[Math.round(index)]!)} />
      </View>
      <SizeField value={size} max={text ? 144 : 72} onCommit={setSize} />
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={"Colour, " + paint.color} onPress={() => setPanel("color")}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Text style={styles.rowWord}>Colour</Text>
      <View style={[styles.disc, { backgroundColor: paint.color }]} />
      <SurveyIcon name="next" size={14} color={colors.inkMuted} />
    </Pressable>
    {!text ? <>
      <SectionLabel>Opacity · {Math.round((paint.opacity ?? 1) * 100)}%</SectionLabel>
      <PlanSlider label="Opacity" min={0.05} max={1} step={0.05} value={paint.opacity ?? 1}
        valueText={Math.round((paint.opacity ?? 1) * 100) + "%"} onChange={opacity => change({ ...paint, opacity: Number(opacity.toFixed(2)) })} />
    </> : null}
    {!text && tool !== "cloud" && tool !== "highlighter" ? <>
      <SectionLabel>Line style</SectionLabel>
      <Segmented label="Line style" value={paint.lineStyle ?? "solid"}
        options={patterns.map(([value, label]) => ({ value, label: label === "Long dash" ? "Long" : label === "Dash-dot" ? "Dash·dot" : label }))}
        onChange={lineStyle => change({ ...paint, lineStyle })} />
    </> : null}
    {canFill(tool) ? <>
      <Pressable accessibilityRole="button" accessibilityLabel={"Fill, " + (paint.fillColor ?? "none")} onPress={() => setPanel("fill")}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <Text style={styles.rowWord}>Fill</Text>
        {paint.fillColor ? <View style={[styles.disc, { backgroundColor: paint.fillColor }]} /> : <Text style={styles.rowValue}>None</Text>}
        <SurveyIcon name="next" size={14} color={colors.inkMuted} />
      </Pressable>
      {paint.fillColor ? <>
        <SectionLabel>Fill opacity · {Math.round((paint.fillOpacity ?? 1) * 100)}%</SectionLabel>
        <PlanSlider label="Fill opacity" min={0} max={1} step={0.05} value={paint.fillOpacity ?? 1}
          valueText={Math.round((paint.fillOpacity ?? 1) * 100) + "%"} onChange={fillOpacity => change({ ...paint, fillOpacity: Number(fillOpacity.toFixed(2)) })} />
      </> : null}
    </> : null}
  </>;
}

export function nearestIndex(steps: readonly number[], value: number) {
  let best = 0;
  steps.forEach((step, index) => { if (Math.abs(step - value) < Math.abs(steps[best]! - value)) best = index; });
  return best;
}

function SizeField({ value, max, onCommit }: { value: number; max: number; onCommit: (value: number) => void }) {
  const styles = useStyles();
  const { colors, theme } = useTheme();
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const next = Number((draft ?? "").replace(",", "."));
    if (draft !== null && next > 0 && next <= max) onCommit(Number(next.toFixed(2)));
    setDraft(null);
  };
  return <View style={styles.field}>
    <TextInput accessibilityLabel="Size in points" keyboardType="decimal-pad" selectTextOnFocus keyboardAppearance={theme}
      value={draft ?? String(value)} onChangeText={setDraft} onEndEditing={commit} onSubmitEditing={commit}
      placeholderTextColor={colors.inkMuted} style={styles.fieldInput} maxLength={6} />
    <Text style={styles.unit}>pt</Text>
  </View>;
}

function Preview({ tool, paint }: { tool: DrawTool; paint: ToolPaint }) {
  const styles = useStyles();
  const width = Math.max(1, Math.min(24, paint.widthPx));
  const text = tool === "text" || tool === "callout";
  return <View style={styles.preview} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {text ? <Text style={{ color: paint.color, fontSize: Math.min(40, paint.fontSizePx ?? 16), fontFamily: fonts.medium }}>Aa</Text> :
      <Svg width="100%" height="100%" viewBox="0 0 300 64">
        {canFill(tool) ? <Path d="M70 12 H230 V52 H70 Z" stroke={paint.color} strokeWidth={width} strokeOpacity={paint.opacity ?? 1}
          fill={paint.fillColor ?? "none"} fillOpacity={paint.fillColor ? paint.fillOpacity ?? 1 : 0}
          strokeDasharray={DASH[paint.lineStyle ?? "solid"]} strokeLinejoin="round" /> :
          <Path d="M24 44 C 90 4, 150 60, 210 24 S 270 16, 276 30" stroke={paint.color} strokeWidth={width}
            strokeOpacity={paint.opacity ?? 1} fill="none" strokeLinecap="round" strokeDasharray={DASH[paint.lineStyle ?? "solid"]} />}
      </Svg>}
  </View>;
}

const useStyles = makeStyles(colors => ({
  grow: { flex: 1 },
  note: { fontFamily: fonts.medium, fontSize: 13, color: colors.inkMuted },
  preview: { height: 64, borderRadius: 8, backgroundColor: colors.pageWhite, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  sizeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  field: { flexDirection: "row", alignItems: "center", gap: 4, height: 36, paddingHorizontal: 8, borderRadius: 6,
    borderWidth: 1, borderColor: colors.edge, backgroundColor: colors.paperDeep },
  fieldInput: { width: 44, color: colors.ink, fontFamily: fonts.mono, fontSize: 14, textAlign: "right", padding: 0 },
  unit: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkMuted },
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4, borderRadius: 6 },
  pressed: { backgroundColor: colors.pressed },
  rowWord: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  rowValue: { fontFamily: fonts.medium, fontSize: 13, color: colors.inkMuted },
  disc: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: colors.ruleStrong },
}));
