// A row's actions as Survey's phone shows its ⋯ menu: one sheet of rows with
// their icons, Delete forever last in red. A row that can't act stays in the
// list, dimmed, and a tap on it says why (the web's reasons).
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Copy, FolderInput, FolderOutput, PencilLine, Share2, Trash2, type LucideIcon } from "lucide-react-native";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { SheetModal } from "@/components/ui";
import { ICON_STROKE, SHEET } from "@/phoneLayout";
import { useLayoutGlide, useReduceMotion } from "@/lib/motion";
import type { MenuAction, MenuItem } from "./templatesModel";

export const ACTION_ICONS: Record<MenuAction, LucideIcon> = {
  rename: PencilLine,
  duplicate: Copy,
  move: FolderInput,
  copy: FolderOutput,
  share: Share2,
  delete: Trash2,
};

export function ActionMenu({
  title,
  items,
  visible,
  onPick,
  onClose,
  onExited,
}: {
  title: string;
  items: MenuItem[];
  visible: boolean;
  onPick: (action: MenuAction) => void;
  onClose: () => void;
  /** Runs once the sheet has slid away: open the next sheet or alert here. */
  onExited?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const [reason, setReason] = useState<string | null>(null);
  useLayoutGlide(reason ?? "", reduceMotion, title);
  return (
    <SheetModal visible={visible} title={title} onClose={onClose} hideDone onExited={() => { setReason(null); onExited?.(); }}>
      <View style={styles.list}>
        {items.map((item) => {
          const Icon = ACTION_ICONS[item.action];
          const off = Boolean(item.disabledReason);
          const tint = item.danger ? colors.dangerText : colors.inkSoft;
          return (
            <Pressable
              key={item.action}
              accessibilityRole="button"
              accessibilityLabel={item.label.replace("…", "")}
              accessibilityState={{ disabled: off }}
              accessibilityHint={item.disabledReason}
              onPress={() => (off ? setReason(item.disabledReason ?? null) : onPick(item.action))}
              style={({ pressed }) => [styles.row, pressed && !off && styles.pressed]}
            >
              <Icon size={16} color={off ? colors.inkQuiet : tint} strokeWidth={ICON_STROKE} />
              <Text style={[styles.label, item.danger && styles.danger, off && styles.off]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {reason ? <Text style={styles.reason} accessibilityLiveRegion="polite">{reason}</Text> : null}
    </SheetModal>
  );
}

const useStyles = makeStyles((colors) => ({
  list: { marginHorizontal: -SHEET.inset, marginTop: -SHEET.inset + 4 },
  row: { minHeight: SHEET.row, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: SHEET.inset },
  pressed: { backgroundColor: colors.pressed },
  label: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 16, color: colors.ink },
  danger: { color: colors.dangerText },
  off: { color: colors.inkQuiet },
  reason: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, color: colors.inkMuted },
}));
