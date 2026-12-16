import { Pressable, Text, View } from "react-native";
import type { LocalNodeType } from "@/storage/localDatabase";
import { fonts } from "@/theme";
import { makeStyles } from "@/appearance";
import type { NodeLook } from "@/lib/templateAppearance";
import { NodePin } from "../templates/NodePin";
import { useIconUrls } from "../templates/useIconUrls";

/**
 * A cached Category's whole Node look, as the web draws it (KAL-945): ring,
 * fill, text colour, glyph or icon. Pass the icon's signed address when there
 * is one (useIconUrls); without it the pin shows its glyph.
 */
export function nodeTypeLook(nodeType: LocalNodeType, iconUrl: string | null = null): NodeLook {
  return {
    name: nodeType.name,
    color: nodeType.color,
    fill: nodeType.fill_color,
    textColor: nodeType.text_color,
    glyph: nodeType.glyph,
    iconUrl,
    iconMode: nodeType.icon_mode ?? null,
    iconOffsetX: nodeType.icon_offset_x ?? null,
    iconOffsetY: nodeType.icon_offset_y ?? null,
    iconScale: nodeType.icon_scale ?? null,
  };
}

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
  const icons = useIconUrls(nodeTypes.map((nodeType) => nodeType.icon_storage_path));
  if (nodeTypes.length === 0) return null;
  const choices: Array<{ id: string | null; name: string; look: NodeLook | null }> = [
    { id: null, name: "None", look: null },
    ...nodeTypes.map((nodeType) => ({
      id: nodeType.id,
      name: nodeType.name,
      look: nodeTypeLook(nodeType, nodeType.icon_storage_path ? (icons[nodeType.icon_storage_path] ?? null) : null),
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
              hitSlop={6}
              onPress={() => onSelect(choice.id)}
              style={({ pressed }) => [styles.chip, selected && styles.selectedChip, pressed && styles.pressedChip]}
            >
              {choice.look ? <NodePin look={choice.look} size={16} /> : null}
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
    // Survey's sheet chips: 4px corners, 600 12; a chosen one sits on raised-2, never the accent.
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.rule,
  },
  selectedChip: { borderColor: colors.paperRaised2, backgroundColor: colors.paperRaised2 },
  pressedChip: { backgroundColor: colors.pressed },
  chipText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkSoft },
  selectedChipText: { color: colors.ink },
}));
