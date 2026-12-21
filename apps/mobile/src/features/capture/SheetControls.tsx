import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { PanResponder, Pressable, Text, TextInput, View, type TextStyle } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Line, LinearGradient, Path, Pattern, Rect, Stop } from "react-native-svg";
import { makeStyles, useTheme } from "@/appearance";
import { fonts } from "@/theme";
import { SurveyIcon } from "@/components/SurveyIcon";
import { lineDashes } from "./marks";
import { checkInk, needsHairline, sameColour } from "./colorMath";
import { fractionOfStops, stopAt } from "./sheetScale";
import type { Ending } from "./toolPaint";

// The phone "<Tool>" settings sheet's building blocks, Survey's
// MobileToolSheetControls: sections with no card round them, split by one
// hairline; 13/600 labels on the left; 44pt rows of label (72) / control /
// value (60); a choice of a few is a segmented row, a number is a slider with
// its value beside it; nothing opens a list outside the sheet.

export const SHEET_LABEL_W = 72;
export const SHEET_VALUE_W = 60;
export const SHEET_CONTROL_H = 32;

/** A labelled group of rows. `aside` sits at the right of the label line. */
export function SheetSection({ label, aside, first = false, children }: {
  label?: string; aside?: ReactNode; first?: boolean; children: ReactNode;
}) {
  const styles = useStyles();
  return <View style={[styles.section, !first && styles.sectionRule]}>
    {label || aside ? <View style={styles.head}>
      {label ? <Text accessibilityRole="header" style={styles.label}>{label}</Text> : <View />}
      {aside}
    </View> : null}
    {children}
  </View>;
}

/** One 44pt row: its label on the left, its control filling the rest, an optional value on the right. */
export function SheetRow({ label, children, value, tall = false }: {
  label: string; children: ReactNode; value?: ReactNode; tall?: boolean;
}) {
  const styles = useStyles();
  return <View style={[styles.row, tall && styles.rowTall]}>
    <Text style={[styles.label, styles.rowLabel]}>{label}</Text>
    <View style={styles.rowControl}>{children}</View>
    {value !== undefined ? <View style={styles.rowValue}>{value}</View> : null}
  </View>;
}

/** The value column's words ("64%"). */
export function SheetValue({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.value}>{children}</Text>;
}

/** Survey's swatch: the chosen one wears a ring of its own colour, a gap and a check. Never the accent. */
export function Swatch({ color, chosen, label, onPick, size = 32 }: {
  color: string; chosen: boolean; label: string; onPick: () => void; size?: number;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const ring = chosen ? (needsHairline(color) ? colors.inkSoft : color) : "transparent";
  const inner = size - 8;
  return <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ selected: chosen, checked: chosen }}
    hitSlop={6} onPress={onPick} style={[styles.swatch, { width: size, height: size, borderRadius: size / 2, borderColor: ring }]}>
    <View style={[styles.swatchFill, { width: inner, height: inner, borderRadius: inner / 2, backgroundColor: color },
      needsHairline(color) && { borderWidth: 1, borderColor: colors.ruleStrong }]}>
      {chosen ? <SurveyIcon name="check" size={12} color={checkInk(color)} /> : null}
    </View>
  </Pressable>;
}

/** The "custom colour" cell: a rainbow ring round a plus (Survey's .mobile-tool-sheet__rainbow). */
export function RainbowRing({ size = 32, plusSize = 12 }: { size?: number; plusSize?: number }) {
  const { colors } = useTheme();
  const hues = ["#f43f5e", "#f59e0b", "#22c55e", "#06b6d4", "#3b82f6", "#a855f7"];
  const r = size / 2, inner = r * 0.62, step = (2 * Math.PI) / hues.length;
  const at = (radius: number, angle: number) => `${r + radius * Math.cos(angle)} ${r + radius * Math.sin(angle)}`;
  return <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
    <Svg width={size} height={size} style={{ position: "absolute" }}>
      {hues.map((hue, i) => {
        const a = i * step - Math.PI / 2, b = a + step + 0.02;
        return <Path key={hue} fill={hue}
          d={`M${at(r, a)} A${r} ${r} 0 0 1 ${at(r, b)} L${at(inner, b)} A${inner} ${inner} 0 0 0 ${at(inner, a)} Z`} />;
      })}
    </Svg>
    <SurveyIcon name="plus" size={plusSize} color={colors.inkSoft} />
  </View>;
}

/**
 * The colour row: the presets and, in the last cell, the custom colour. When
 * the colour in force is none of the presets, the custom cell shows it
 * (filled, ringed, checked); a tap on it opens the colour picker either way.
 */
export function SwatchRow({ presets, value, label, onPick, onCustom }: {
  presets: readonly string[]; value: string | null; label: string;
  onPick: (color: string) => void; onCustom: () => void;
}) {
  const styles = useStyles();
  const preset = value ? presets.some(color => sameColour(color, value)) : false;
  const custom = Boolean(value) && !preset;
  return <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.swatches}>
    {presets.map(color => <Swatch key={color} color={color} chosen={!!value && sameColour(color, value)}
      label={`Set ${label.toLowerCase()} ${color}`} onPick={() => onPick(color)} />)}
    {custom ? <Swatch color={value!} chosen label={`Open ${label.toLowerCase()} picker`} onPick={onCustom} /> :
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${label.toLowerCase()} picker`} hitSlop={6} onPress={onCustom}>
        <RainbowRing />
      </Pressable>}
  </View>;
}

/**
 * A slider whose drag is its own (a sheet swipe never takes it). `onSlide`
 * on every step, `onRelease` once as the finger lifts: one write, one Undo.
 */
function SheetSlider({ label, valueText, fraction, onFraction, onRelease, step, children }: {
  label: string; valueText: string; fraction: number | null;
  onFraction: (fraction: number) => void; onRelease: (fraction: number) => void;
  /** Accessibility increments, as a fraction of the track. */
  step: number; children: (width: number) => ReactNode;
}) {
  const [width, setWidth] = useState(0);
  const host = useRef<ComponentRef<typeof View>>(null);
  const latest = useRef({ width, onFraction, onRelease });
  latest.current = { width, onFraction, onRelease };
  const responder = useMemo(() => {
    const drag = sliderGesture({
      measure: done => {
        const view = host.current;
        if (view?.measureInWindow) view.measureInWindow(x => done(x));
        else done(0);
      },
      width: () => latest.current.width,
      onFraction: fraction => latest.current.onFraction(fraction),
      onRelease: fraction => latest.current.onRelease(fraction),
    });
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: event => drag.grant(event.nativeEvent.pageX),
      onPanResponderMove: (_event, gesture) => drag.move(gesture.moveX),
      onPanResponderRelease: drag.end,
      onPanResponderTerminate: drag.end,
    });
  }, []);
  return <View ref={host} collapsable={false} accessible accessibilityRole="adjustable" accessibilityLabel={label}
    accessibilityValue={{ text: valueText }} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
    onAccessibilityAction={event => {
      const next = Math.min(1, Math.max(0, (fraction ?? 0) + (event.nativeEvent.actionName === "increment" ? step : -step)));
      onFraction(next);
      onRelease(next);
    }}
    onLayout={event => setWidth(event.nativeEvent.layout.width)}
    style={{ height: 44, justifyContent: "center", marginRight: 12 }} {...responder.panHandlers}>
    {children(width)}
  </View>;
}

const THUMB_INSET = 10;

/**
 * A slider drag in window points. The track's place on screen is measured as
 * the finger lands, which takes a moment: what the finger does before the
 * answer comes is held, and a tap that lifts first still writes its value
 * once the track is measured (review: a quick tap wrote nothing).
 */
export function sliderGesture({ measure, width, onFraction, onRelease }: {
  measure: (done: (left: number) => void) => void; width: () => number;
  onFraction: (fraction: number) => void; onRelease: (fraction: number) => void;
}) {
  let left: number | null = null;
  let pending: number | null = null;
  let last: number | null = null;
  let lifted = false;
  let touch = 0;
  const at = (pageX: number) => {
    if (left === null) { pending = pageX; return; }
    const usable = Math.max(1, width() - 2 * THUMB_INSET);
    last = Math.min(1, Math.max(0, (pageX - left - THUMB_INSET) / usable));
    onFraction(last);
  };
  const finish = () => {
    if (last !== null) onRelease(last);
    left = null; pending = null; last = null; lifted = false;
  };
  return {
    grant(pageX: number) {
      const mine = ++touch;
      left = null; last = null; lifted = false;
      pending = pageX;
      measure(x => {
        // A later touch has the slider now.
        if (mine !== touch) return;
        left = x;
        if (pending !== null) at(pending);
        pending = null;
        if (lifted) finish();
      });
    },
    move: at,
    end() {
      // Not measured yet: write the value when the measure comes back.
      if (left === null && pending !== null) { lifted = true; return; }
      finish();
    },
  };
}
const thumbLeft = (width: number, fraction: number) => THUMB_INSET + (width - 2 * THUMB_INSET) * Math.min(1, Math.max(0, fraction)) - 9;

/** Survey's opacity slider: a chequer under a ramp to the live colour, a thumb filled with that colour, the % beside it. */
export function OpacityRow({ color, value, min = 0, onChange }: {
  color: string; value: number; min?: number; onChange: (opacity: number) => void;
}) {
  const styles = useStyles();
  const [local, setLocal] = useState(value);
  const dragging = useRef(false);
  useEffect(() => { if (!dragging.current) setLocal(value); }, [value]);
  const clamp = (fraction: number) => Math.max(min, Math.round(fraction * 100) / 100);
  const shown = Math.round(local * 100);
  return <SheetRow label="Opacity" value={<SheetValue>{shown}%</SheetValue>}>
    <SheetSlider label="Opacity" valueText={shown + " percent"} fraction={local} step={0.05}
      onFraction={fraction => { dragging.current = true; setLocal(clamp(fraction)); }}
      onRelease={fraction => { dragging.current = false; setLocal(clamp(fraction)); onChange(clamp(fraction)); }}>
      {width => <View style={styles.track}>
        <AlphaTrack color={color} />
        <View pointerEvents="none" style={[styles.thumb, { left: thumbLeft(width, local), backgroundColor: color }]} />
      </View>}
    </SheetSlider>
  </SheetRow>;
}

/** A chequer under a ramp to `color`, the track every opacity control draws. */
export function AlphaTrack({ color, radius = 7 }: { color: string; radius?: number }) {
  return <Svg width="100%" height="100%" style={{ position: "absolute", borderRadius: radius }}>
    <Defs>
      <Pattern id="chequer" width={10} height={10} patternUnits="userSpaceOnUse">
        <Rect width={10} height={10} fill="#d1d5db" />
        <Rect width={5} height={5} fill="#6b7280" />
        <Rect x={5} y={5} width={5} height={5} fill="#6b7280" />
      </Pattern>
      <LinearGradient id="ramp" x1="0" y1="0" x2="1" y2="0">
        <Stop offset="0" stopColor={color} stopOpacity={0} />
        <Stop offset="1" stopColor={color} stopOpacity={1} />
      </LinearGradient>
    </Defs>
    <Rect width="100%" height="100%" rx={radius} fill="url(#chequer)" />
    <Rect width="100%" height="100%" rx={radius} fill="url(#ramp)" />
  </Svg>;
}

/**
 * Survey's size slider over the app's own preset list: a wedge that grows
 * left to right, a thumb that snaps to the presets. A value between two
 * presets (a typed 40) still places the thumb between them.
 */
export function ScaleSlider({ label, stops, value, unit = "", onSlide, onRelease }: {
  label: string; stops: readonly number[]; value: number | null; unit?: string;
  onSlide?: (value: number) => void; onRelease: (value: number) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [local, setLocal] = useState<number | null>(null);
  const shown = local ?? value;
  const fraction = shown === null ? null : fractionOfStops(stops, shown);
  return <SheetSlider label={label} valueText={shown === null ? "Mixed" : `${shown}${unit ? " " + unit : ""}`} fraction={fraction}
    step={1 / Math.max(1, stops.length - 1)}
    onFraction={next => { const v = stopAt(stops, next); setLocal(v); onSlide?.(v); }}
    onRelease={next => { const v = stopAt(stops, next); setLocal(null); onRelease(v); }}>
    {width => <View style={styles.track}>
      <Svg width="100%" height="100%" viewBox="0 0 100 14" preserveAspectRatio="none" style={{ position: "absolute" }}>
        <Defs>
          <ClipPath id="wedgeFill"><Rect x={0} y={0} height={14}
            width={fraction === null || width <= 0 ? 0 : (thumbLeft(width, fraction) + 9) / width * 100} /></ClipPath>
        </Defs>
        <Path d="M0 6.2 L100 0 L100 14 L0 7.8 Z" fill={colors.paperRaised2} />
        <G clipPath="url(#wedgeFill)"><Path d="M0 6.2 L100 0 L100 14 L0 7.8 Z" fill={colors.edge} /></G>
      </Svg>
      {fraction !== null ? <View pointerEvents="none" style={[styles.thumb, { left: thumbLeft(width, fraction) }]} /> : null}
    </View>}
  </SheetSlider>;
}

/** The typed value beside a size slider: Enter or leaving the field commits it, clamped. */
export function SizeField({ label, value, min, max, unit = "pt", decimals = 2, onCommit }: {
  label: string; value: number | null; min: number; max: number; unit?: string; decimals?: number;
  onCommit: (value: number) => void;
}) {
  const styles = useStyles();
  const { colors, theme } = useTheme();
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const next = Number((draft ?? "").replace(",", "."));
    if (draft !== null && draft.trim() !== "" && Number.isFinite(next)) {
      onCommit(Number(Math.min(max, Math.max(min, next)).toFixed(decimals)));
    }
    setDraft(null);
  };
  return <View style={styles.field}>
    <TextInput accessibilityLabel={label} keyboardType="decimal-pad" selectTextOnFocus keyboardAppearance={theme}
      value={draft ?? (value === null ? "" : String(value))} placeholder={value === null ? "Mixed" : undefined}
      onChangeText={setDraft} onEndEditing={commit} onSubmitEditing={commit}
      placeholderTextColor={colors.inkMuted} style={styles.fieldInput} maxLength={6} />
    {unit ? <Text style={styles.unit}>{unit}</Text> : null}
  </View>;
}

export type SegmentOption<T extends string> = {
  value: T; label: string; preview?: ReactNode; hideLabel?: boolean;
  /** The word's own look, such as a font name set in its font. */
  labelStyle?: TextStyle;
};

/** Survey's .mobile-tool-sheet__seg: one well, 32pt tall, the chosen segment raised in text-1. */
export function SheetSegmented<T extends string>({ label, value, options, onChange, compact = false, columns, toggles }: {
  label: string; value: T | null; options: readonly SegmentOption<T>[]; onChange: (value: T) => void;
  /** The Fill / Border pair beside a section label: 148pt wide, 28 tall. */
  compact?: boolean;
  /** Wrap into a grid of this many columns. */
  columns?: number;
  /** Each option turns on and off on its own (Survey's B I U S): the ones on. A press always reports its option. */
  toggles?: readonly T[];
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return <View accessibilityRole={toggles ? undefined : "radiogroup"} accessibilityLabel={label}
    style={[styles.seg, compact && styles.segCompact, columns ? styles.segGrid : null]}>
    {options.map(option => {
      const chosen = toggles ? toggles.includes(option.value) : option.value === value;
      return <Pressable key={option.value} accessibilityRole={toggles ? "togglebutton" : "radio"} accessibilityLabel={option.label}
        accessibilityState={toggles ? { selected: chosen } : { selected: chosen, checked: chosen }} hitSlop={{ top: 8, bottom: 8 }}
        onPress={() => { if (toggles || !chosen) onChange(option.value); }}
        style={({ pressed }) => [styles.segment, columns ? { width: `${100 / columns - 1}%`, height: 28 } : styles.segFlex,
          chosen && styles.segChosen, pressed && !chosen && styles.segPressed]}>
        {option.preview ? <View style={{ opacity: chosen ? 1 : 0.7 }}>{option.preview}</View> : null}
        {option.hideLabel ? null : <Text numberOfLines={1} style={[styles.segWord, option.labelStyle, chosen && { color: colors.ink }]}>{option.label}</Text>}
      </Pressable>;
    })}
  </View>;
}

/** A line style drawn, as Survey's lineStyleSample. */
export function LineSample({ style, width = 26, color }: { style: string; width?: number; color?: string }) {
  const { colors } = useTheme();
  const ink = color ?? colors.inkSoft;
  const dash = lineDashes(style as never, 2);
  return <Svg width={width} height={8}>
    {/* Keyed by style: react-native-svg keeps an old dash when strokeDasharray goes back to undefined. */}
    <Line key={style} x1={1} y1={4} x2={width - 1} y2={4} stroke={ink} strokeWidth={2} strokeLinecap={style === "dotted" ? "round" : "butt"}
      strokeDasharray={dash?.map(value => Math.max(value, 0.01))} />
  </Svg>;
}

/** A line's end drawn with its head, as Survey's arrowheadSample. */
export function HeadSample({ head, size = 20, reverse = false, color }: { head: Ending; size?: number; reverse?: boolean; color?: string }) {
  const { colors } = useTheme();
  const ink = color ?? colors.inkSoft;
  const w = size + 6, y = 7;
  const tip = w - 2;
  const shaftEnd = head === "solidTriangle" || head === "openCircle" || head === "square" ? tip - 7 : tip;
  const draw = () => {
    switch (head) {
      case "solidTriangle": return <Path d={`M${tip} ${y} L${tip - 8} ${y - 4.5} L${tip - 8} ${y + 4.5} Z`} fill={ink} />;
      case "vShape": return <Path d={`M${tip - 7} ${y - 5} L${tip} ${y} L${tip - 7} ${y + 5}`} stroke={ink} strokeWidth={1.6} fill="none" strokeLinejoin="round" strokeLinecap="round" />;
      case "openCircle": return <Circle cx={tip - 3.5} cy={y} r={3.5} stroke={ink} strokeWidth={1.5} fill="none" />;
      case "square": return <Rect x={tip - 7} y={y - 3.5} width={7} height={7} stroke={ink} strokeWidth={1.5} fill="none" />;
      case "horizontalLine": return <Line x1={tip} y1={y - 5} x2={tip} y2={y + 5} stroke={ink} strokeWidth={1.6} strokeLinecap="round" />;
      default: return null;
    }
  };
  return <Svg width={w} height={14} style={reverse ? { transform: [{ scaleX: -1 }] } : undefined}>
    <Line x1={2} y1={y} x2={shaftEnd} y2={y} stroke={ink} strokeWidth={1.6} strokeLinecap="round" />
    {draw()}
  </Svg>;
}

const useStyles = makeStyles(colors => ({
  section: { paddingVertical: 8 },
  sectionRule: { borderTopWidth: 1, borderTopColor: colors.rule },
  head: { height: 32, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  label: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 16, color: colors.inkSoft },
  row: { minHeight: 44, flexDirection: "row", alignItems: "center" },
  rowTall: { alignItems: "flex-start", paddingVertical: 6 },
  rowLabel: { width: SHEET_LABEL_W },
  rowControl: { flex: 1, minWidth: 0, justifyContent: "center" },
  rowValue: { width: SHEET_VALUE_W, alignItems: "flex-end", justifyContent: "center" },
  value: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 16, color: colors.inkMuted, fontVariant: ["tabular-nums"] },
  swatches: { height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  swatch: { borderWidth: 2, alignItems: "center", justifyContent: "center" },
  swatchFill: { alignItems: "center", justifyContent: "center" },
  track: { height: 14, borderRadius: 7 },
  thumb: { position: "absolute", top: -2, width: 18, height: 18, borderRadius: 9, backgroundColor: colors.ink,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.9)", shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 1.5,
    shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  field: { width: SHEET_VALUE_W, height: SHEET_CONTROL_H, paddingHorizontal: 8, flexDirection: "row", alignItems: "center",
    justifyContent: "flex-end", gap: 2, borderRadius: 4, backgroundColor: colors.paperRaised2 },
  fieldInput: { flex: 1, minWidth: 0, padding: 0, color: colors.ink, fontFamily: fonts.semibold, fontSize: 13,
    textAlign: "right", fontVariant: ["tabular-nums"] },
  unit: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkMuted },
  seg: { height: SHEET_CONTROL_H, padding: 2, gap: 2, flexDirection: "row", borderRadius: 8, backgroundColor: colors.paperDeep },
  segCompact: { width: 148, height: 28 },
  segGrid: { height: undefined, flexWrap: "wrap" },
  segFlex: { flex: 1 },
  segment: { minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 4, borderRadius: 6 },
  segChosen: { backgroundColor: colors.paperRaised2, shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segPressed: { backgroundColor: colors.pressed },
  segWord: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted },
}));
