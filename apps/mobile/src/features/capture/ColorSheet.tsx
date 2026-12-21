import { useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Pressable, Text, TextInput, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Sheet } from "@/components/ui";
import { makeStyles, useTheme } from "@/appearance";
import { fonts } from "@/theme";
import { PlanSlider } from "./PlanControls";
import { checkInk, clamp01, colorGrid, COLOR_PRESETS, hexToSend, hexToHsv, hsvToHex, needsHairline, normalizeHex, rememberColour, sameColour, type Hsv } from "./colorMath";
import { OpacityRow, SheetSegmented, SizeField, Swatch } from "./SheetControls";

const HUES = [0, 60, 120, 180, 240, 300, 360];

// Survey's phone colour sheet (MobileColorPickerSurface + CompactColorPicker),
// top to bottom: the Fill / Border tabs (a two-colour mark only), the eight
// presets edge to edge, EITHER the 12 x 6 grid OR the gradient (a saturation
// and brightness square and a hue strip), Opacity, ONE bottom row
// [Grid | Gradient] [# hex] [opacity %], and the recent colours. The chosen
// swatch wears a ring of its own colour and a check, never the accent.
export type ColorTabs = { active: "fill" | "stroke"; fillLabel?: string; strokeLabel: string; select: (tab: "fill" | "stroke") => void };
type PickerProps = {
  tabs?: ColorTabs;
  color: string | null; opacity?: number;
  presets?: readonly string[];
  onColor: (color: string | null) => void; onOpacity?: (opacity: number) => void;
  /** A fill can be None. */
  allowNone?: boolean;
  /** The lowest opacity: a fill can go to 0, a line or words stop at 5%. */
  opacityMin?: number;
};

export function ColorSheet({ visible, title = "Color", onClose, bottomInset, ...picker }: PickerProps & {
  visible: boolean; title?: string; onClose: () => void; bottomInset?: number;
}) {
  return <Sheet visible={visible} title={title} onClose={onClose} bottomInset={bottomInset}>
    {visible ? <ColorPicker key={picker.tabs?.active ?? "one"} {...picker} /> : null}
  </Sheet>;
}

const RECENT_KEY = "walkthru.recentColours";
let recentCache: string[] | null = null;
/** The last colours picked on this device (Survey's recent colours row). */
function useRecentColours(): [string[], (hex: string) => void] {
  const [recent, setRecent] = useState<string[]>(recentCache ?? []);
  useEffect(() => {
    if (recentCache) return;
    let live = true;
    AsyncStorage.getItem(RECENT_KEY).then(raw => {
      const rows = JSON.parse(raw ?? "[]");
      recentCache = Array.isArray(rows) ? rows.filter((row): row is string => typeof row === "string" && !!normalizeHex(row)) : [];
      if (live) setRecent(recentCache);
    }).catch(() => { recentCache = []; });
    return () => { live = false; };
  }, []);
  return [recent, hex => {
    const next = rememberColour(recentCache ?? recent, hex);
    recentCache = next;
    setRecent(next);
    void AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => undefined);
  }];
}

/** The sheet's body, also shown inside the tool settings sheet (one sheet, its content swapped). */
export function ColorPicker({ color, opacity, presets = COLOR_PRESETS, onColor, onOpacity, allowNone, tabs, opacityMin = 0.05 }: PickerProps) {
  const styles = useStyles();
  const { colors, theme } = useTheme();
  const current = color ? normalizeHex(color) : null;
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(current ?? "#ff0000"));
  const [hex, setHex] = useState(current ?? "");
  const [alpha, setAlpha] = useState(opacity ?? 1);
  const [mode, setMode] = useState<"grid" | "gradient">("grid");
  const [recent, remember] = useRecentColours();
  const grid = useMemo(() => colorGrid(12), []);
  // The colour last sent, so the hex field never sends the same one twice.
  const sent = useRef<string | null>(current);
  function pick(next: string | null) {
    sent.current = next;
    if (next) {
      setHsv(hexToHsv(next));
      setHex(next);
      remember(next);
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
    remember(hsvToHex(next));
    sent.current = hsvToHex(next);
    onColor(hsvToHex(next));
  }
  function setOpacity(value: number) {
    setAlpha(value);
    onOpacity?.(Number(value.toFixed(2)));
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
  const shownHex = (/^#[0-9a-f]{6}$/i.test(hex) ? hex : current) ?? "#ffffff";
  return <View style={styles.body}>
    {tabs ? <SheetSegmented label="Color target" value={tabs.active} onChange={tabs.select}
      options={[{ value: "fill", label: tabs.fillLabel ?? "Fill" }, { value: "stroke", label: tabs.strokeLabel }]} /> : null}
    <View style={styles.presets} accessibilityRole="radiogroup" accessibilityLabel="Preset colors">
      {allowNone ? <Pressable accessibilityRole="radio" accessibilityLabel="No fill" accessibilityState={{ selected: !current }}
        hitSlop={6} onPress={() => pick(null)} style={[styles.ring, !current && { borderColor: colors.inkSoft }]}>
        <View style={[styles.disc, styles.none]}><View style={styles.slash} /></View>
      </Pressable> : null}
      {presets.map(preset => <Swatch key={preset} size={32} color={preset} chosen={sameColour(current, preset)}
        label={preset} onPick={() => pick(preset)} />)}
    </View>
    {mode === "grid" ? <View accessibilityRole="radiogroup" accessibilityLabel="Color grid" style={styles.grid}>
      {grid.map((row, r) => <View key={r} style={styles.gridRow}>
        {row.map(cell => {
          const chosen = sameColour(current, cell);
          return <Pressable key={cell} accessibilityRole="radio" accessibilityLabel={cell} accessibilityState={{ selected: chosen }}
            onPress={() => pick(cell)} style={[styles.cell, { backgroundColor: cell },
              needsHairline(cell) && { borderWidth: 1, borderColor: colors.ruleStrong },
              chosen && { borderWidth: 2, borderColor: checkInk(cell) }]} />;
        })}
      </View>)}
    </View> : <>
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
    </>}
    {onOpacity ? <OpacityRow color={shownHex} value={alpha} min={opacityMin} onChange={setOpacity} /> : null}
    <View style={styles.bottom}>
      <SheetSegmented label="Picker view" compact value={mode} onChange={setMode} options={[
        { value: "grid", label: "Grid" }, { value: "gradient", label: "Gradient" }]} />
      <View style={styles.hexField}>
        <View style={[styles.hexSwatch, { backgroundColor: current ?? "transparent" }]} />
        <Text style={styles.hash}>#</Text>
        <TextInput accessibilityLabel="Hex color" value={hex.replace(/^#/, "")} autoCapitalize="none" autoCorrect={false} maxLength={7}
          keyboardAppearance={theme} placeholder="rrggbb" placeholderTextColor={colors.inkMuted} selectTextOnFocus
          onChangeText={text => {
            setHex(text);
            const value = text.replace("#", "").length === 6 ? hexToSend(text, sent.current) : null;
            if (value) pick(value);
          }}
          onEndEditing={() => {
            const value = hexToSend(hex, sent.current);
            if (value) pick(value);
            else if (!normalizeHex(hex)) setHex(current ?? "");
          }}
          style={styles.hexInput} />
      </View>
      {onOpacity ? <SizeField label="Opacity percent" value={Math.round(alpha * 100)} min={Math.round(opacityMin * 100)} max={100} unit="%" decimals={0}
        onCommit={percent => setOpacity(percent / 100)} /> : null}
    </View>
    {/* The row keeps its room while empty: the sheet stands on the bottom, so a row
        that appeared after the first pick pushed every colour above it up under the finger. */}
    {recent.length ? <View style={styles.recentRow} accessibilityRole="radiogroup" accessibilityLabel="Recent colors">
      <Text style={styles.recentLabel}>Recent</Text>
      {recent.map(entry => <Swatch key={entry} size={26} color={entry} chosen={sameColour(current, entry)}
        label={"Recent " + entry} onPick={() => pick(entry)} />)}
    </View> : <View style={styles.recentRow} />}
  </View>;
}

const useStyles = makeStyles(colors => ({
  body: { gap: 10 },
  presets: { height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  grid: { gap: 4 },
  gridRow: { flexDirection: "row", gap: 4 },
  cell: { flex: 1, aspectRatio: 1, borderRadius: 4 },
  bottom: { flexDirection: "row", alignItems: "center", gap: 8 },
  hexField: { flex: 1, height: 30, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6,
    borderRadius: 6, borderWidth: 1, borderColor: colors.edge, backgroundColor: colors.paper },
  hexSwatch: { width: 16, height: 16, borderRadius: 4, borderWidth: 1, borderColor: colors.ruleStrong },
  hash: { fontFamily: fonts.medium, fontSize: 13, color: colors.inkMuted },
  hexInput: { flex: 1, minWidth: 0, padding: 0, color: colors.ink, fontFamily: fonts.mono, fontSize: 13 },
  recentRow: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 32 },
  recentLabel: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted, marginRight: 4 },
  ring: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  disc: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: colors.ruleStrong, alignItems: "center", justifyContent: "center" },
  none: { backgroundColor: colors.pageWhite, overflow: "hidden" },
  slash: { width: 28, height: 2, backgroundColor: colors.danger, transform: [{ rotate: "-45deg" }] },
  square: { height: 140, borderRadius: 8, overflow: "hidden", borderWidth: 1, borderColor: colors.rule },
  puck: { position: "absolute", width: 18, height: 18, marginLeft: -9, marginTop: -9, borderRadius: 9, borderWidth: 2,
    borderColor: "#ffffff", shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 2, shadowOffset: { width: 0, height: 0 } },
}));
