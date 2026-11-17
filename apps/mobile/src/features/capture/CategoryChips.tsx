import { Pressable, Text, View } from "react-native";
import type { LocalNodeType } from "@/storage/localDatabase";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";

/** One row of Category choices; "None" leaves the node a default node. */
export function CategoryChips({
  label,
  nodeTypes,
  selectedId,
  onSelect,
}: {
  label: string;
  nodeTypes: readonly LocalNodeType[];
  selectedId: string | null;
  onSelect: (nodeTypeId: string | null) => void;
}) {
  const styles = useStyles();
  if (nodeTypes.length === 0) return null;
  const choices: Array<{ id: string | null; name: string; color: string | null }> = [
    { id: null, name: "None", color: null },
    ...nodeTypes.map((nodeType) => ({
      id: nodeType.id,
      name: nodeType.name,
      color: nodeType.color,
    })),
  ];
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        {choices.map((choice) => {
          const selected = choice.id === selectedId;
          return (
            <Pressable
              key={choice.id ?? "none"}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onSelect(choice.id)}
              style={({ pressed }) => [styles.chip, selected && styles.selectedChip, pressed && styles.pressedChip]}
            >
              {choice.color ? (
                <View style={[styles.swatch, { borderColor: choice.color }]} />
              ) : null}
              <Text style={[styles.chipText, selected && styles.selectedChipText]}>
                {choice.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * A node with no Category wears the web's default ring (template-node-appearance.ts).
 * Node colours are the user's ink, so they stay the same in light and dark.
 */
export const DEFAULT_NODE_RING = "#e07a5e";

export function nodeTypeColor(
  nodeTypes: readonly LocalNodeType[],
  nodeTypeId: string | null,
) {
  if (!nodeTypeId) return null;
  return nodeTypes.find((nodeType) => nodeType.id === nodeTypeId)?.color ?? null;
}

const useStyles = makeStyles((colors, type) => ({
  wrap: { gap: 8 },
  label: type.label,
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    backgroundColor: colors.paper,
  },
  selectedChip: { borderColor: colors.accent, backgroundColor: colors.accentTint },
  pressedChip: { backgroundColor: colors.pressed },
  swatch: { width: 12, height: 12, borderRadius: 6, borderWidth: 2.5, backgroundColor: "#ffffff" },
  chipText: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.inkSoft },
  selectedChipText: { color: colors.ink },
}));
