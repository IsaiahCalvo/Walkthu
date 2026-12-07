import type { ComponentType } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FileText, Folder, LayoutTemplate } from "lucide-react-native";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { ICON_STROKE, TAB_BAR, homeTabs, type HomeTab } from "@/phoneLayout";

export type { HomeTab } from "@/phoneLayout";

const TAB_INFO: Record<HomeTab, { label: string; Icon: ComponentType<{ size?: number; color?: string; strokeWidth?: number }> }> = {
  // Called Documents, as Survey's first tab is (owner 2026-12-07).
  walkthroughs: { label: "Documents", Icon: FileText },
  projects: { label: "Projects", Icon: Folder },
  templates: { label: "Templates", Icon: LayoutTemplate },
};

/**
 * Survey's phone bottom bar (its native-shell `.mobile-home-tabs`): equal
 * 48px rounded buttons, a 16px icon over an 11px label, and the open tab on
 * the raised fill with an accent line along its top. Settings opens from the
 * avatar, as in Survey, so it is not a tab.
 */
export function TabBar({ tab, onChange, projectsEnabled = false }: {
  tab: HomeTab;
  onChange: (tab: HomeTab) => void;
  projectsEnabled?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { height: TAB_BAR.height + insets.bottom, paddingBottom: insets.bottom + TAB_BAR.padding }]} accessibilityRole="tablist">
      {homeTabs(projectsEnabled).map((id) => {
        const { label, Icon } = TAB_INFO[id];
        const active = id === tab;
        return (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={label}
            onPress={() => onChange(id)}
            style={({ pressed }) => [styles.tab, active && styles.tabActive, pressed && !active && styles.tabPressed]}
          >
            {active ? <View style={styles.activeLine} /> : null}
            <Icon size={TAB_BAR.icon} strokeWidth={ICON_STROKE} color={active ? colors.ink : colors.inkMuted} />
            <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  bar: {
    flexDirection: "row",
    padding: TAB_BAR.padding,
    backgroundColor: colors.paperDeep,
    borderTopWidth: 1,
    borderColor: colors.rule,
  },
  tab: {
    flex: 1,
    height: TAB_BAR.buttonHeight,
    alignItems: "center",
    justifyContent: "center",
    gap: TAB_BAR.gap,
    borderRadius: TAB_BAR.buttonRadius,
    overflow: "hidden",
  },
  tabActive: { backgroundColor: colors.paperRaised2 },
  tabPressed: { backgroundColor: colors.pressTint },
  // Survey draws this as `inset 0 2px var(--accent)`; the rounded corners clip it the same way.
  activeLine: { position: "absolute", top: 0, left: 0, right: 0, height: TAB_BAR.activeLine, backgroundColor: colors.accent },
  label: { fontFamily: fonts.medium, fontSize: TAB_BAR.label, color: colors.inkMuted },
  labelActive: { color: colors.ink },
}));
