// One colour row of the Node look: the web's colour editor (color-editor.tsx)
// with Survey's phone swatch look. First the empty choice (no ring, no fill,
// or "match ring"), then the web's eleven named colours, then a custom cell
// that opens Survey's 12 x 6 colour grid, and a hex field under them. The
// chosen swatch wears Survey's mark: a ring in its own colour, a gap, a check.
// A swatch never gets a press fill over it (suite rule); a ring shows instead.
import { useState } from "react";
import { Pressable, Text, TextInput, View, type LayoutChangeEvent } from "react-native";
import { Check, Pipette } from "lucide-react-native";
import { fonts, radius } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { ICON_STROKE } from "@/phoneLayout";
import { useLayoutGlide, useReduceMotion } from "@/lib/motion";
import { PRESET_COLORS, chosenMark, colorGrid, colorName, hexFromDraft } from "@/lib/templateAppearance";
import { useSheetReveal } from "@/components/ui";

const SWATCH = 44;
const DISC = 34;
const GRID = colorGrid(12);

function Swatch({
  color,
  chosen,
  label,
  disabled,
  onPress,
  panel,
}: {
  color: string | null;
  chosen: boolean;
  label: string;
  disabled?: boolean;
  onPress: () => void;
  panel: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const mark = color ? chosenMark(color, panel) : { ring: colors.ink, check: colors.ink };
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected: chosen, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.swatch, { borderColor: chosen ? mark.ring : pressed ? colors.edge : "transparent" }]}
    >
      <View style={[styles.disc, color ? { backgroundColor: color } : styles.emptyDisc]}>
        {color ? null : <View style={[styles.slash, { backgroundColor: colors.accent }]} />}
        {chosen ? <Check size={13} color={mark.check} strokeWidth={2.4} /> : null}
      </View>
    </Pressable>
  );
}

export function ColorEditor({
  value,
  onChange,
  emptyLabel,
  disabled = false,
}: {
  value: string;
  onChange: (next: string) => void;
  emptyLabel: string;
  disabled?: boolean;
}) {
  const { colors, theme } = useTheme();
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const [gridOpen, setGridOpen] = useState(false);
  const [gridWidth, setGridWidth] = useState(0);
  // The hex field keeps what is typed; only a whole colour (or blank) is applied.
  const [draft, setDraft] = useState(value);
  const [applied, setApplied] = useState(value);
  if (value !== applied) {
    setApplied(value);
    setDraft(value);
  }
  const reveal = useSheetReveal();
  useLayoutGlide(gridOpen ? "grid" : "", reduceMotion);
  const current = value.trim().toLowerCase();
  const isPreset = (PRESET_COLORS as readonly string[]).includes(current);
  const cell = gridWidth > 0 ? Math.floor(gridWidth / 12) : 0;
  return (
    <View style={styles.wrap}>
      <View style={styles.row} accessibilityRole="radiogroup">
        <Swatch color={null} chosen={current === ""} label={emptyLabel} disabled={disabled} onPress={() => onChange("")} panel={colors.paper} />
        {PRESET_COLORS.map((color) => (
          <Swatch key={color} color={color} chosen={current === color} label={colorName(color)} disabled={disabled}
            onPress={() => onChange(color)} panel={colors.paper} />
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Custom color"
          accessibilityState={{ expanded: gridOpen, disabled }}
          disabled={disabled}
          onPress={() => setGridOpen((open) => !open)}
          style={({ pressed }) => [styles.swatch, { borderColor: gridOpen || (current && !isPreset) ? colors.ink : pressed ? colors.edge : "transparent" }]}
        >
          <View style={[styles.disc, styles.customDisc, current && !isPreset ? { backgroundColor: current } : null]}>
            {current && !isPreset
              ? <Check size={13} color={chosenMark(current, colors.paper).check} strokeWidth={2.4} />
              : <Pipette size={14} color={colors.inkMuted} strokeWidth={ICON_STROKE} />}
          </View>
        </Pressable>
      </View>
      {gridOpen ? (
        <View style={styles.grid} onLayout={(event: LayoutChangeEvent) => setGridWidth(event.nativeEvent.layout.width)}>
          {cell > 0 ? GRID.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.gridRow}>
              {row.map((color) => {
                const chosen = current === color;
                const mark = chosenMark(color, colors.paper);
                return (
                  <Pressable
                    key={color}
                    accessibilityRole="radio"
                    accessibilityLabel={color}
                    accessibilityState={{ selected: chosen }}
                    disabled={disabled}
                    onPress={() => onChange(color)}
                    style={{ width: cell, height: cell, backgroundColor: color, alignItems: "center", justifyContent: "center",
                      borderWidth: chosen ? 2 : 0, borderColor: mark.ring }}
                  >
                    {chosen ? <Check size={11} color={mark.check} strokeWidth={2.4} /> : null}
                  </Pressable>
                );
              })}
            </View>
          )) : null}
        </View>
      ) : null}
      <TextInput
        value={draft}
        onChangeText={(text) => {
          setDraft(text);
          const next = hexFromDraft(text);
          if (next !== null && next !== value) {
            setApplied(next);
            onChange(next);
          }
        }}
        onFocus={reveal}
        // A half-typed colour left behind goes back to the one in use.
        onBlur={() => { if (hexFromDraft(draft) === null) setDraft(value); }}
        editable={!disabled}
        placeholder="auto · paste hex"
        placeholderTextColor={colors.inkMuted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardAppearance={theme}
        accessibilityLabel="Hex color"
        style={[styles.hex, disabled && styles.hexDisabled]}
      />
    </View>
  );
}

/** The small swatch beside a section's name: its colour, or the "none" slash. */
export function ColorPreview({ value }: { value: string }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const color = value.trim();
  return (
    <View style={[styles.preview, color ? { backgroundColor: color } : styles.emptyDisc]}>
      {color ? null : <View style={[styles.previewSlash, { backgroundColor: colors.accent }]} />}
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  const styles = useStyles();
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

const useStyles = makeStyles((colors) => ({
  wrap: { gap: 10 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  swatch: {
    width: SWATCH,
    height: SWATCH,
    borderRadius: SWATCH / 2,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  disc: {
    width: DISC,
    height: DISC,
    borderRadius: DISC / 2,
    borderWidth: 1,
    borderColor: colors.rule,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  emptyDisc: { backgroundColor: colors.paper, borderColor: colors.ruleStrong },
  customDisc: { borderStyle: "dashed", borderColor: colors.ruleStrong },
  slash: { position: "absolute", width: 2, height: DISC * 1.2, transform: [{ rotate: "45deg" }] },
  grid: { borderRadius: radius, overflow: "hidden" },
  gridRow: { flexDirection: "row" },
  hex: {
    height: 44,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius,
    fontFamily: fonts.mono,
    fontSize: 16,
    color: colors.ink,
  },
  hexDisabled: { opacity: 0.45 },
  preview: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: colors.ruleStrong, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  previewSlash: { position: "absolute", width: 1.5, height: 22, transform: [{ rotate: "45deg" }] },
  sectionTitle: { fontFamily: fonts.semibold, fontSize: 11, color: colors.inkMuted },
}));
