import type { ComponentType } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FileText, Folder, LayoutTemplate, Settings } from "lucide-react-native";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";

export type HomeTab = "walkthroughs" | "projects" | "templates" | "settings";

const TABS: Array<{ id: HomeTab; label: string; Icon: ComponentType<{ size?: number; color?: string; strokeWidth?: number }> }> = [
  { id: "walkthroughs", label: "Walkthroughs", Icon: FileText },
  { id: "projects", label: "Projects", Icon: Folder },
  { id: "templates", label: "Templates", Icon: LayoutTemplate },
  { id: "settings", label: "Settings", Icon: Settings },
];

/** The phone bottom bar uses the same destinations as the desktop sidebar. */
export function TabBar({ tab, onChange, projectsEnabled = false }: {
  tab: HomeTab;
  onChange: (tab: HomeTab) => void;
  projectsEnabled?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom - 8, 6) }]} accessibilityRole="tablist">
      {TABS.filter(({ id }) => id !== "projects" || projectsEnabled).map(({ id, label, Icon }) => {
        const active = id === tab;
        return (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={label}
            onPress={() => onChange(id)}
            style={({ pressed }) => [styles.tab, active && styles.tabActive, pressed && styles.tabPressed]}
          >
            <Icon size={19} strokeWidth={1.75} color={active ? colors.ink : colors.inkMuted} />
            <Text style={[styles.label, active && styles.labelActive]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  bar: {
    flexDirection: "row",
    gap: 4,
    paddingHorizontal: 6,
    paddingTop: 6,
    backgroundColor: colors.paperDeep,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ruleStrong,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    borderRadius: 2,
    borderTopWidth: 2,
    borderColor: "transparent",
  },
  tabActive: { backgroundColor: colors.paperRaised2, borderColor: colors.accent },
  tabPressed: { backgroundColor: colors.pressTint },
  label: { fontFamily: fonts.medium, fontSize: 11.5, color: colors.inkMuted },
  labelActive: { color: colors.ink },
}));
