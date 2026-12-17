import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { makeStyles, useTheme } from "@/appearance";
import { radius } from "@/theme";
import { calloutFrame, lineDashes, type MarkStroke, type PlanMark } from "./marks";

import { fillable, patterns, fontSizes, highlightSwatches, opacitySteps, pixels, points, swatches, widthSteps } from "./toolPaint";

// Reverse heads can be drawn from a web import, but the local sync schema
// does not accept new reverse heads. Preserve them until explicitly changed.
const endings = [
  ["none", "None"], ["slash", "Slash"], ["square", "Square"], ["vShape", "Open arrow"],
  ["openCircle", "Circle"], ["solidTriangle", "Closed arrow"], ["diamond", "Diamond"],
  ["horizontalLine", "Butt"], ["openTriangle", "Open triangle"],
] as const;

export function markFields(stroke: MarkStroke) {
  const frame = calloutFrame(stroke);
  const plain = stroke.text?.kind === "text";
  const line = !stroke.measure && stroke.shape && !fillable(stroke.shape) ? stroke.shape : undefined;
  const shape = !stroke.measure && fillable(stroke.shape) ? stroke.shape : undefined;
  return {
    text: stroke.text?.value,
    fontSizePx: stroke.text?.fontSizePx,
    color: stroke.color,
    start: line ? line.startArrowheadStyle ?? "none" : undefined,
    end: line ? line.arrowheadStyle ?? "none" : undefined,
    fillColor: shape ? shape.fillColor ?? "none" : undefined,
    fillOpacity: shape ? shape.fillOpacity ?? 1 : undefined,
    lineStyle: plain ? undefined : frame ? (frame.border ? stroke.text?.format?.lineStyle ?? "solid" : undefined) : stroke.lineStyle ?? "solid",
    width: plain ? undefined : frame ? frame.border?.width : stroke.widthPx,
    opacity: plain ? undefined : frame ? frame.border?.opacity : stroke.opacity,
  };
}
type Fields = ReturnType<typeof markFields>;
const pt = (width: number) => `${points(width)} pt`;
const percent = (opacity: number) => `${Math.round(opacity * 10000) / 100}%`;

export function styleSummary(stroke: MarkStroke) {
  if (stroke.text?.kind === "text") return pt(stroke.text.fontSizePx) + " text";
  const { width, opacity, lineStyle } = markFields(stroke);
  const pattern = patterns.find(([key]) => key === lineStyle)?.[1];
  return width === undefined || opacity === undefined ? "No border" :
    `${pt(width)}${stroke.text?.kind === "callout" ? " border" : ""} · ${percent(opacity)} opacity${pattern && lineStyle !== "solid" ? " · " + pattern : ""}`;
}

export function editedStroke(stroke: MarkStroke, fields: Fields): MarkStroke | null {
  const before = markFields(stroke);
  const resized = fields.fontSizePx !== before.fontSizePx;
  if (resized && (!stroke.text || !fields.fontSizePx || fields.fontSizePx < 6 || fields.fontSizePx > 200)) return null;
  const color = fields.color !== before.color;
  const ends = fields.start !== before.start || fields.end !== before.end;
  const fill = fields.fillColor !== before.fillColor || fields.fillOpacity !== before.fillOpacity;
  const width = fields.width !== before.width;
  const opacity = fields.opacity !== before.opacity;
  const style = fields.lineStyle !== before.lineStyle;
  if (style && (!before.lineStyle || !patterns.some(([value]) => value === fields.lineStyle))) return null;
  const value = fields.text === before.text ? before.text : fields.text?.trim();
  if (stroke.text && (!value || value.length > 4000)) return null;
  if (!ends && !resized && !color && !fill && !width && !opacity && !style && value === before.text) return null;
  const next = { ...stroke, color: fields.color };
  if (ends && stroke.shape && !fillable(stroke.shape) && !stroke.measure) {
    const line = { ...stroke.shape };
    if (fields.start !== before.start) {
      if (fields.start === "none") delete line.startArrowheadStyle;
      else line.startArrowheadStyle = fields.start;
    }
    if (fields.end !== before.end) {
      if (fields.end === "none" && line.kind !== "arrow") delete line.arrowheadStyle;
      else line.arrowheadStyle = fields.end;
    }
    next.shape = line;
  }
  if (fill && fillable(stroke.shape) && !stroke.measure) {
    const shape = { ...stroke.shape, fillColor: fields.fillColor, fillOpacity: fields.fillOpacity };
    if (fields.fillColor === "none") { delete shape.fillColor; delete shape.fillOpacity; }
    next.shape = shape;
  }
  if (stroke.text && value) {
    const text = { ...stroke.text, value, fontSizePx: fields.fontSizePx! };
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
  const [end, setEnd] = useState<"start" | "end" | null>(null);
  const highlighter = mark.kind === "highlighter";
  const palette = Object.entries(highlighter ? highlightSwatches : swatches)
    .filter(([, hex]) => hex !== original.color);
  palette.unshift(["Original color", original.color]);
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
      {draft.fontSizePx !== undefined && original.fontSizePx !== undefined && (
        <Choices title="Font size" values={fontSizes.map(pixels)} original={original.fontSizePx}
          selected={draft.fontSizePx} label={pt} disabled={busy} choose={fontSizePx => change({ ...draft, fontSizePx })} />
      )}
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
    {draft.start && draft.end && <>
      <Text style={type.label}>Line endings</Text>
      <View style={styles.row}>
        {(["start", "end"] as const).map(side => {
          const value = draft[side];
          const name = endings.find(([key]) => key === value)?.[1] ??
            (value === "rOpenArrow" ? "Reverse open arrow" : "Reverse closed arrow");
          const label = side === "start" ? "Start" : "End";
          return <Pressable key={side} accessibilityRole="button" disabled={busy}
            accessibilityState={{ expanded: side === end, disabled: busy }}
            accessibilityLabel={label + " " + name} onPress={() => setEnd(side === end ? null : side)}
            style={[styles.option, end === side && styles.selected]}>
            <Text style={type.body}>{label} · {name}</Text>
          </Pressable>;
        })}
      </View>
      {end && <View style={styles.row}>
        {endings.map(([key, name]) => <Pressable key={key} accessibilityRole="button" accessibilityLabel={name}
          accessibilityState={{ selected: draft[end] === key, disabled: busy }} disabled={busy}
          style={[styles.option, draft[end] === key && styles.selected]}
          onPress={() => { change({ ...draft, [end]: key }); setEnd(null); }}>
          <Text style={type.body}>{name}</Text>
        </Pressable>)}
      </View>}
    </>}
    {draft.fillColor !== undefined && <>
      <Text style={type.label}>Fill</Text>
      <View style={styles.row}>
        {Object.entries({ None: "none", ...swatches }).map(([name, hex]) =>
          <Pressable key={hex} accessibilityRole="button" accessibilityLabel={"Fill " + name}
            accessibilityState={{ selected: draft.fillColor === hex, disabled: busy }} disabled={busy}
            onPress={() => change({ ...draft, fillColor: hex, fillOpacity: draft.fillOpacity || 1 })}
            style={[styles.option, draft.fillColor === hex && styles.selected]}>
            {hex === "none" ? <Text style={type.label}>None</Text> :
              <View style={[styles.swatch, { backgroundColor: hex }]} />}
          </Pressable>)}
      </View>
      {draft.fillColor !== "none" && <Choices title="Fill opacity" values={[0, ...opacitySteps]}
        selected={draft.fillOpacity!} original={original.fillOpacity!} label={percent} disabled={busy}
        choose={fillOpacity => change({ ...draft, fillOpacity })} />}
    </>}
    {draft.width !== undefined && original.width !== undefined ? (
      <Choices title={callout ? "Border width" : "Line width"} values={widthSteps(highlighter ? "highlighter" : callout ? "callout" : "pen").map(pixels)}
        selected={draft.width} original={original.width} label={pt} disabled={busy} choose={width => change({ ...draft, width })} />
    ) : null}
    {draft.lineStyle && draft.lineStyle !== "cloud" ? <>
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
      <Choices title={callout ? "Border opacity" : "Opacity"} values={opacitySteps}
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
  // A chosen small control: the selected fill (raised-2), never an accent wash.
  selected: { borderColor: colors.edge, backgroundColor: colors.paperRaised2 },
  activeText: { color: colors.ink },
  pressed: { backgroundColor: colors.pressed },
  error: { ...type.body, color: colors.dangerText },
}));
