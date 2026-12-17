import { useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, Text, TextInput, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { Sheet, SectionLabel } from "@/components/ui";
import { SurveyIcon } from "@/components/SurveyIcon";
import { makeStyles, useTheme } from "@/appearance";
import { fonts } from "@/theme";
import { PlanSlider } from "./PlanControls";
import { clamp01, COLOR_PRESETS, hexToHsv, hsvToHex, normalizeHex, type Hsv } from "./colorMath";

const HUES = [0, 60, 120, 180, 240, 300, 360];

// Survey's phone colour sheet (MobileColorPickerSurface + CompactColorPicker):
// a content-height sheet with twelve presets edge to edge, then Custom (a
// saturation and brightness square, a hue strip and a hex field) and Opacity.
// The chosen preset wears a ring of its own colour and a check, never the accent.
type PickerProps = {
  color: string | null; opacity?: number;
  presets?: readonly string[];
  onColor: (color: string | null) => void; onOpacity?: (opacity: number) => void;
  /** A fill can be None. */
  allowNone?: boolean;
};

export function ColorSheet({ visible, title, onClose, ...picker }: PickerProps & {
  visible: boolean; title: string; onClose: () => void;
}) {
  return <Sheet visible={visible} title={title} onClose={onClose}>
    {visible ? <ColorPicker {...picker} /> : null}
  </Sheet>;
}

/** The sheet's body, also shown inside the tool settings sheet (one sheet, its content swapped). */
export function ColorPicker({ color, opacity, presets = COLOR_PRESETS, onColor, onOpacity, allowNone }: PickerProps) {
  const styles = useStyles();
  const { colors, theme } = useTheme();
  const current = color ? normalizeHex(color) : null;
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(current ?? "#ff0000"));
  const [hex, setHex] = useState(current ?? "");
  const [alpha, setAlpha] = useState(opacity ?? 1);
  function pick(next: string | null) {
    if (next) {
      setHsv(hexToHsv(next));
      setHex(next);
    } else setHex("");
    onColor(next);
  }
  // A drag on the square or the hue strip previews here only and writes the
  // colour once, on release: each write redraws the plan and its strip
  // (review 2, item 5).
  function previewHsv(next: Hsv) {
    setHsv(next);
    setHex(hsvToHex(next));
  }
  function fromHsv(next: Hsv) {
    previewHsv(next);
    onColor(hsvToHex(next));
  }
  const square = useRef({ width: 0, height: 0 });
  const latest = useRef({ hsv, fromHsv, previewHsv });
  latest.current = { hsv, fromHsv, previewHsv };
  const pad = useMemo(() => {
    let start = { x: 0, y: 0 };
    let last: Hsv | null = null;
    const at = (x: number, y: number) => {
      const { width, height } = square.current;
      last = { ...(last ?? latest.current.hsv), s: clamp01(x / width), v: 1 - clamp01(y / height) };
      latest.current.previewHsv(last);
    };
    const commit = () => {
      if (last) latest.current.fromHsv(last);
      last = null;
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: event => { last = null; start = { x: event.nativeEvent.locationX, y: event.nativeEvent.locationY }; at(start.x, start.y); },
      onPanResponderMove: (_event, gesture) => at(start.x + gesture.dx, start.y + gesture.dy),
      onPanResponderRelease: commit,
      onPanResponderTerminate: commit,
    });
  }, []);
  const hue = hsvToHex({ h: hsv.h, s: 1, v: 1 });
  return <>
    <View style={styles.presets} accessibilityRole="radiogroup" accessibilityLabel="Preset colours">
      {allowNone ? <Pressable accessibilityRole="radio" accessibilityLabel="No fill" accessibilityState={{ selected: !current }}
        hitSlop={8} onPress={() => pick(null)} style={[styles.ring, !current && { borderColor: colors.inkSoft }]}>
        <View style={[styles.disc, styles.none]}><View style={styles.slash} /></View>
      </Pressable> : null}
      {presets.slice(0, allowNone ? 11 : 12).map(preset => {
        const chosen = current === preset;
        return <Pressable key={preset} accessibilityRole="radio" accessibilityLabel={preset} accessibilityState={{ selected: chosen }}
          hitSlop={8} onPress={() => pick(preset)} style={[styles.ring, chosen && { borderColor: preset === "#000000" ? colors.inkSoft : preset }]}>
          <View style={[styles.disc, { backgroundColor: preset }]}>
            {chosen ? <SurveyIcon name="check" size={13} color={hexToHsv(preset).v > 0.75 && hexToHsv(preset).s < 0.5 ? "#131315" : "#ffffff"} /> : null}
          </View>
        </Pressable>;
      })}
    </View>
    <SectionLabel>Custom</SectionLabel>
    <View accessible accessibilityLabel="Saturation and brightness" style={styles.square}
      onLayout={event => { square.current = event.nativeEvent.layout; }} {...pad.panHandlers}>
      <Svg width="100%" height="100%" pointerEvents="none">
        <Defs>
          <LinearGradient id="white" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#ffffff" stopOpacity={1} />
            <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
          </LinearGradient>
          <LinearGradient id="black" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#000000" stopOpacity={0} />
            <Stop offset="1" stopColor="#000000" stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={hue} />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#white)" />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#black)" />
      </Svg>
      <View pointerEvents="none" style={[styles.puck, { left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }]} />
    </View>
    <PlanSlider label="Hue" value={hsv.h} min={0} max={360} step={1} valueText={Math.round(hsv.h) + " degrees"}
      onChange={h => previewHsv({ ...hsv, h })} onCommit={h => fromHsv({ ...latest.current.hsv, h })}
      track={<Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="hues" x1="0" y1="0" x2="1" y2="0">
            {HUES.map(h => <Stop key={h} offset={String(h / 360)} stopColor={hsvToHex({ h, s: 1, v: 1 })} />)}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#hues)" />
      </Svg>} />
    <View style={styles.hexRow}>
      <View style={[styles.swatch, { backgroundColor: (/^#[0-9a-f]{6}$/i.test(hex) ? hex : current) ?? "transparent" }]} />
      <Text style={styles.hexLabel}>Hex</Text>
      <TextInput accessibilityLabel="Hex colour" value={hex} autoCapitalize="none" autoCorrect={false} maxLength={7}
        keyboardAppearance={theme} placeholder="#rrggbb" placeholderTextColor={colors.inkMuted}
        onChangeText={text => {
          setHex(text);
          const value = normalizeHex(text);
          if (value && value.length === 7 && text.replace("#", "").length === 6) pick(value);
        }}
        onEndEditing={() => { const value = normalizeHex(hex); if (value) pick(value); else setHex(current ?? ""); }}
        style={styles.hexField} />
    </View>
    {onOpacity ? <>
      <SectionLabel>Opacity · {Math.round(alpha * 100)}%</SectionLabel>
      <PlanSlider label="Opacity" value={alpha} min={0.05} max={1} step={0.05} valueText={Math.round(alpha * 100) + "%"}
        onChange={setAlpha} onCommit={value => onOpacity(Number(value.toFixed(2)))} />
    </> : null}
  </>;
}

const useStyles = makeStyles(colors => ({
  presets: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 6 },
  ring: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  disc: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: colors.ruleStrong, alignItems: "center", justifyContent: "center" },
  none: { backgroundColor: colors.pageWhite, overflow: "hidden" },
  slash: { width: 28, height: 2, backgroundColor: colors.danger, transform: [{ rotate: "-45deg" }] },
  square: { height: 140, borderRadius: 8, overflow: "hidden", borderWidth: 1, borderColor: colors.rule },
  puck: { position: "absolute", width: 18, height: 18, marginLeft: -9, marginTop: -9, borderRadius: 9, borderWidth: 2,
    borderColor: "#ffffff", shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 2, shadowOffset: { width: 0, height: 0 } },
  hexRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  swatch: { width: 22, height: 22, borderRadius: 6, borderWidth: 1, borderColor: colors.ruleStrong },
  hexLabel: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted },
  hexField: { flex: 1, minHeight: 40, paddingHorizontal: 10, borderRadius: 6, borderWidth: 1, borderColor: colors.edge,
    backgroundColor: colors.paperDeep, color: colors.ink, fontFamily: fonts.mono, fontSize: 14 },
}));
