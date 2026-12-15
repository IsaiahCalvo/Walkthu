import { Pressable, Text, TextInput, View } from "react-native";
import { makeStyles, useTheme } from "@/appearance";
import { radius } from "@/theme";
import { calloutFrame, lineDashes, type MarkStroke, type PlanMark } from "./marks";

// Use the web stroke palette and keep the saved value available, even for
// custom colors and fractional widths. Only changed properties are written.
const pen = [["Black", "#000000"], ["Red", "#ef4444"], ["Blue", "#3b82f6"], ["Green", "#22c55e"], ["Amber", "#f59e0b"]] as const;
const highlight = [["Yellow", "#fde047"], ["Green", "#86efac"], ["Blue", "#93c5fd"], ["Pink", "#f9a8d4"], ["Orange", "#fdba74"]] as const;

const patterns = [
  ["solid", "Solid"], ["dashed", "Dash"], ["dotted", "Dot"], ["longDash", "Long dash"], ["dashDot", "Dash-dot"],
] as const;

export function markFields(stroke: MarkStroke) {
  const frame = calloutFrame(stroke);
  const plain = stroke.text?.kind === "text";
  return {
    text: stroke.text?.value,
    color: stroke.color,
    lineStyle: plain ? undefined : frame ? (frame.border ? stroke.text?.format?.lineStyle ?? "solid" : undefined) : stroke.lineStyle ?? "solid",
    width: plain ? undefined : frame ? frame.border?.width : stroke.widthPx,
    opacity: plain ? undefined : frame ? frame.border?.opacity : stroke.opacity,
  };
}
type Fields = ReturnType<typeof markFields>;
const px = (width: number) => `${Number(Number(width).toFixed(3))} px`;
const percent = (opacity: number) => `${Math.round(opacity * 10000) / 100}%`;

export function styleSummary(stroke: MarkStroke) {
  if (stroke.text?.kind === "text") return px(stroke.text.fontSizePx) + " text";
  const { width, opacity, lineStyle } = markFields(stroke);
  const pattern = patterns.find(([key]) => key === lineStyle)?.[1];
  return width === undefined || opacity === undefined ? "No border" :
    `${px(width)}${stroke.text?.kind === "callout" ? " border" : ""} · ${percent(opacity)} opacity${pattern && lineStyle !== "solid" ? " · " + pattern : ""}`;
}

export function editedStroke(stroke: MarkStroke, fields: Fields): MarkStroke | null {
  const before = markFields(stroke);
  const color = fields.color !== before.color;
  const width = fields.width !== before.width;
  const opacity = fields.opacity !== before.opacity;
  const style = fields.lineStyle !== before.lineStyle;
  if (style && (!before.lineStyle || !patterns.some(([value]) => value === fields.lineStyle))) return null;
  const value = fields.text === before.text ? before.text : fields.text?.trim();
  if (stroke.text && (!value || value.length > 4000)) return null;
  if (!color && !width && !opacity && !style && value === before.text) return null;
  const next = { ...stroke, color: fields.color };
  if (stroke.text && value) {
    const text = { ...stroke.text, value };
    if (width || opacity || style) text.format = {
      ...text.format,
      ...(width && { borderWidth: fields.width }),
      ...(opacity && { borderOpacity: fields.opacity }),
    };
    if (style && text.format) {
      if (fields.lineStyle === "solid") delete text.format.lineStyle;
      else text.format.lineStyle = fields.lineStyle;
      if (!Object.keys(text.format).length) delete text.format;
    }
    next.text = text;
  } else {
    if (style) {
      if (fields.lineStyle === "solid") delete next.lineStyle;
      else next.lineStyle = fields.lineStyle;
    }
    if (width) next.widthPx = fields.width!;
    if (opacity) next.opacity = fields.opacity!;
  }
  return next;
}

// Preview the same relative dashes as PlanMarks, at a fixed sample width
// so a broad highlighter still shows the full pattern in a small button.
function Pattern({ value }: { value: typeof patterns[number][0] }) {
  const { colors } = useTheme();
  const dashes = lineDashes(value, 2) ?? [44, 0];
  const bars = [];
  for (let x = 0, i = 0; x < 44; i = (i + 2) % dashes.length) {
    const width = dashes[i]!;
    bars.push(<View key={i + ":" + x} style={{ position: "absolute", left: x, width: width + 2, height: 2,
      backgroundColor: colors.ink, borderRadius: 1 }} />);
    x += width + dashes[i + 1]!;
  }
  return <View style={{ width: 44, height: 2, overflow: "hidden" }}>{bars}</View>;
}

function Choices({ title, values, original, selected, label, disabled, choose }: {
  title: string; values: number[]; original: number; selected: number;
  label: (value: number) => string; disabled: boolean; choose: (value: number) => void;
}) {
  const styles = useStyles();
  const { type } = useTheme();
  const options = [...values.filter(value => label(value) !== label(original)), original].sort((a, b) => a - b);
  return <>
    <Text style={type.label}>{title}</Text>
    <View style={styles.row}>
      {options.map(value => (
        <Pressable key={value} accessibilityRole="button" accessibilityLabel={title + " " + label(value)}
          accessibilityState={{ selected: selected === value, disabled }} disabled={disabled} onPress={() => choose(value)}
          style={({ pressed }) => [styles.option, selected === value && styles.selected, pressed && styles.pressed]}>
          <Text style={[type.body, selected === value && styles.activeText]}>{label(value)}</Text>
        </Pressable>
      ))}
    </View>
  </>;
}

export function MarkEditFields({ mark, draft, change, busy }: {
  mark: PlanMark; draft: Fields; change: (draft: Fields) => void; busy: boolean;
}) {
  const { type, colors } = useTheme();
  const styles = useStyles();
  const original = markFields(mark.stroke);
  const highlighter = mark.kind === "highlighter";
  const palette: (readonly [string, string])[] = [...(highlighter ? highlight : pen)];
  if (!palette.some(([, hex]) => hex === original.color)) palette.unshift(["Original color", original.color]);
  const callout = mark.stroke.text;
  const plain = callout?.kind === "text";
  const textLabel = plain ? "Text" : "Callout text";
  const customBorder = callout?.format?.borderColor !== undefined || !original.width;
  return <>
    {callout ? <>
      <Text style={type.label}>{textLabel}</Text>
      <TextInput accessibilityLabel={textLabel} value={draft.text} onChangeText={text => change({ ...draft, text })}
        editable={!busy} multiline maxLength={4000} style={styles.input} placeholder={textLabel}
        placeholderTextColor={colors.inkMuted} />
      {!draft.text?.trim() ? <Text accessibilityRole="alert" style={styles.error}>{plain ? "Enter text." : "Enter callout text."}</Text> : null}
    </> : null}
    <Text style={type.label}>{callout ? customBorder ? "Text color" : "Text and border color" : "Color"}</Text>
    <View style={styles.row}>
      {palette.map(([name, hex]) => (
        <Pressable key={hex} accessibilityRole="button" accessibilityLabel={name} disabled={busy}
          accessibilityState={{ selected: draft.color === hex, disabled: busy }} onPress={() => change({ ...draft, color: hex })}
          style={({ pressed }) => [styles.option, draft.color === hex && styles.selected, pressed && styles.pressed]}>
          <View style={[styles.swatch, { backgroundColor: hex }]} />
        </Pressable>
      ))}
    </View>
    {draft.width !== undefined && original.width !== undefined ? (
      <Choices title={callout ? "Border width" : "Line width"} values={highlighter ? [8, 12, 20, 40] : [1, 2, 4, 8]}
        selected={draft.width} original={original.width} label={px} disabled={busy} choose={width => change({ ...draft, width })} />
    ) : null}
    {draft.lineStyle ? <>
      <Text style={type.label}>{callout ? "Border style" : "Line style"}</Text>
      <View style={styles.row}>
        {patterns.map(([value, label]) => (
          <Pressable key={value} accessibilityRole="button"
            accessibilityLabel={(callout ? "Border style " : "Line style ") + label}
            accessibilityState={{ selected: draft.lineStyle === value, disabled: busy }} disabled={busy}
            onPress={() => change({ ...draft, lineStyle: value })}
            style={({ pressed }) => [styles.option, styles.pattern, draft.lineStyle === value && styles.selected, pressed && styles.pressed]}>
            <Pattern value={value} />
            <Text style={[type.body, draft.lineStyle === value && styles.activeText]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </> : null}
    {draft.opacity !== undefined && original.opacity !== undefined ? (
      <Choices title={callout ? "Border opacity" : "Opacity"} values={[0.1, 0.25, 0.5, 0.75, 1]}
        selected={draft.opacity} original={original.opacity} label={percent} disabled={busy} choose={opacity => change({ ...draft, opacity })} />
    ) : null}
  </>;
}

const useStyles = makeStyles((colors, type) => ({
  input: { ...type.body, backgroundColor: colors.paperDeep, borderRadius: radius, borderWidth: 1, borderColor: colors.ruleStrong,
    minHeight: 76, maxHeight: 140, paddingHorizontal: 12, paddingVertical: 10, textAlignVertical: "top" },
  row: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  option: { minWidth: 44, minHeight: 44, paddingHorizontal: 6, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.paperRaised, borderWidth: 2, borderColor: colors.ruleStrong, borderRadius: radius },
  pattern: { gap: 5, paddingVertical: 6 },
  swatch: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: colors.edge },
  selected: { borderColor: colors.accent, backgroundColor: colors.accentTint },
  activeText: { color: colors.ink },
  pressed: { opacity: 0.7 },
  error: { ...type.body, color: colors.dangerText },
}));
