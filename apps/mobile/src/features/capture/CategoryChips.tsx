import { Pressable, StyleSheet, Text, View } from "react-native";
import type { LocalNodeType } from "@/storage/localDatabase";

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
              style={[styles.chip, selected && styles.selectedChip]}
            >
              {choice.color ? (
                <View style={[styles.swatch, { backgroundColor: choice.color }]} />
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

export function nodeTypeColor(
  nodeTypes: readonly LocalNodeType[],
  nodeTypeId: string | null,
) {
  if (!nodeTypeId) return null;
  return nodeTypes.find((nodeType) => nodeType.id === nodeTypeId)?.color ?? null;
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { color: "#667085", fontWeight: "600" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#d0d5dd",
    backgroundColor: "#fff",
  },
  selectedChip: { borderColor: "#2563eb", backgroundColor: "#eff4ff" },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  chipText: { color: "#344054", fontWeight: "600" },
  selectedChipText: { color: "#1d4ed8" },
});
