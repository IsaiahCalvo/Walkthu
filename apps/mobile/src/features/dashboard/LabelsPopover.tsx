// Home's labels on the phone (KAL-907 round 5): Survey's Add label popover
// (HomeLibraryBits TagPopover) at touch size. The documents' name, a field
// ("Separate labels with commas") with + beside it, then every label you
// have as a chip: press one to put it on every chosen document, press it
// again to take it off. It stays open after each change so you can add
// several; a press outside or Android's back closes it.
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Pressable, Text, TextInput, View, useWindowDimensions } from "react-native";
import { fonts, radii } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { HomeIcon } from "@/components/homeIcons";
import { Popover, type Anchor } from "@/components/popover";
import { LABEL_CHIP } from "@/phoneLayout";
import { allLabels, hasLabel, parseLabelInput, sortedLabels } from "./homeLibrary";

export function LabelsPopover({
  docs,
  anchor,
  labelsByDoc,
  onAdd,
  onRemove,
  onClose,
}: {
  /** The documents it acts on (one, or Select mode's choice); null closes it. */
  docs: ReadonlyArray<{ id: string; name: string }> | null;
  anchor: Anchor | null;
  labelsByDoc: ReadonlyMap<string, readonly string[]>;
  onAdd: (ids: readonly string[], labels: readonly string[]) => void;
  onRemove: (ids: readonly string[], label: string) => void;
  onClose: () => void;
}) {
  const { colors, theme } = useTheme();
  const styles = useStyles();
  const screen = useWindowDimensions();
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput> | null>(null);
  const held = useRef(docs);
  if (docs) held.current = docs;
  const shown = held.current ?? [];
  const ids = shown.map((doc) => doc.id);
  // A label taken off its last document stays until the popover closes, so a
  // mistaken press can be put right with a second one.
  const [kept, setKept] = useState<string[]>([]);
  const fresh = allLabels(labelsByDoc);
  const known = sortedLabels([...kept, ...fresh.filter((label) => !hasLabel(kept, label))]);
  const freshKey = fresh.join("\u0000");
  useEffect(() => {
    if (!docs) return;
    setKept((current) => (fresh.some((label) => !hasLabel(current, label)) ? sortedLabels([...current, ...fresh.filter((label) => !hasLabel(current, label))]) : current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freshKey, Boolean(docs)]);
  useEffect(() => {
    if (!docs) return;
    setText("");
    setKept(allLabels(labelsByDoc));
    const timer = setTimeout(() => input.current?.focus(), 120);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(docs)]);

  const onAll = (label: string) => ids.length > 0 && ids.every((id) => hasLabel(labelsByDoc.get(id), label));
  const submit = () => {
    const labels = parseLabelInput(text);
    if (!labels.length) return;
    onAdd(ids, labels);
    setText("");
  };
  const title = shown.length === 1 ? shown[0]!.name : `${shown.length} documents`;
  const canAdd = parseLabelInput(text).length > 0;
  return (
    <Popover
      visible={Boolean(docs)}
      anchor={anchor}
      align="left"
      width={Math.min(LABEL_CHIP.popoverWidth, screen.width - 16)}
      label={`Labels for ${title}`}
      cardStyle={styles.card}
      onClose={onClose}
    >
      <Text style={styles.title} numberOfLines={1} ellipsizeMode="middle">{title}</Text>
      <View style={[styles.field, focused && styles.fieldFocused]}>
        <TextInput
          ref={input}
          value={text}
          onChangeText={setText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={submit}
          submitBehavior="submit"
          placeholder="Separate labels with commas"
          placeholderTextColor={colors.inkMuted}
          accessibilityLabel="New labels"
          maxLength={400}
          returnKeyType="done"
          autoCorrect={false}
          keyboardAppearance={theme}
          style={styles.input}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="Add labels" disabled={!canAdd} onPress={submit}
          style={({ pressed }) => [styles.add, pressed && canAdd && styles.pressed]}>
          <HomeIcon name="plus" size={14} color={canAdd ? colors.ink : colors.inkQuiet} />
        </Pressable>
      </View>
      {known.length ? (
        <View style={styles.chips} accessibilityLabel="Your labels">
          {known.map((label) => {
            const on = onAll(label);
            return (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={label}
                onPress={() => (on ? onRemove(ids, label) : onAdd(ids, [label]))}
                style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && (on ? styles.chipOnPressed : styles.pressed)]}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Text style={styles.empty}>Labels you add show here, ready to reuse.</Text>
      )}
    </Popover>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { padding: LABEL_CHIP.popoverPad },
  title: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  field: {
    marginTop: 10,
    height: LABEL_CHIP.field,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingLeft: 9,
    paddingRight: 0,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radii.control,
    backgroundColor: colors.paperDeep,
  },
  fieldFocused: { borderColor: colors.accent },
  input: { flex: 1, minWidth: 0, alignSelf: "stretch", paddingVertical: 0, fontFamily: fonts.regular, fontSize: 16, color: colors.ink },
  add: { width: 44, height: 44, marginRight: -1, alignItems: "center", justifyContent: "center", borderRadius: radii.control },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10, maxHeight: 180, overflow: "hidden" },
  chip: {
    height: LABEL_CHIP.toggleHeight,
    paddingHorizontal: LABEL_CHIP.togglePadX,
    justifyContent: "center",
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paperRaised2,
    maxWidth: "100%",
  },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipOnPressed: { backgroundColor: colors.accentPressed, borderColor: colors.accentPressed },
  chipText: { fontFamily: fonts.medium, fontSize: LABEL_CHIP.toggleFont, color: colors.inkSoft },
  chipTextOn: { color: colors.onAccent },
  empty: { marginTop: 10, fontFamily: fonts.regular, fontSize: 12, color: colors.inkMuted },
  pressed: { backgroundColor: colors.pressed },
}));
